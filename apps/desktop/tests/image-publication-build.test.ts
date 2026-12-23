/** @file 用真实 Vite 构建核对图片内容、离线类别分片和 public 地址发布规则。 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'vite';
import { expect, it } from 'vitest';
import { optimizedPublicAssets } from '../tools/optimized-public-plugin';
import { imageFixture, imageProject } from './image-asset-fixtures';

it('真实构建发布可访问的新格式及独立类别模块，原始 PNG 不被双份打包', async () => {
  /** project、png 是独立构建根与两个逻辑编号共用的真实图片。 */
  const project = imageProject();
  const png = await imageFixture();
  try {
    project.put('public/assets/cosmetics/skin-1.png', png);
    project.put('public/assets/cosmetics/skin-2.png', png);
    project.put(
      'index.html',
      '<div id="root"></div><script type="module" src="/src/main.ts"></script>',
    );
    project.put(
      'src/main.ts',
      'import images from "virtual:published-images"; window.loadImages=()=>images.cosmetics();',
    );
    /** dist 是本夹具的唯一构建输出，不触碰项目实际 dist。 */
    const dist = join(project.root, 'dist');
    await build({
      root: project.root,
      configFile: false,
      logLevel: 'silent',
      plugins: [optimizedPublicAssets()],
      build: { outDir: dist, manifest: true, emptyOutDir: false },
    });
    /** report、manifest 按实际生成结果核对，不依据预期哈希文件名猜测。 */
    const report = JSON.parse(
      readFileSync(join(project.root, '.asset-cache/image-publication.json'), 'utf8'),
    ) as {
      records: { published: string }[];
    };
    const manifest = JSON.parse(readFileSync(join(dist, '.vite/manifest.json'), 'utf8')) as Record<
      string,
      { file: string; dynamicImports?: string[] }
    >;
    expect(report.records).toHaveLength(2);
    expect(report.records[0].published).toBe(report.records[1].published);
    expect(readFileSync(join(dist, report.records[0].published)).subarray(8, 12).toString()).toBe(
      'WEBP',
    );
    expect(readdirSync(join(dist, 'assets/images'))).toHaveLength(1);
    expect(manifest['index.html'].dynamicImports?.length).toBe(1);
    /** category 是实际被分割的类别模块，只包含完整逻辑编号与发布文件名。 */
    const category = manifest[manifest['index.html'].dynamicImports![0]];
    expect(readFileSync(join(dist, category.file), 'utf8')).toContain('skin-1.png');
    expect(readFileSync(join(dist, category.file), 'utf8')).toContain('skin-2.png');
  } finally {
    project.cleanup();
  }
}, 20000);
