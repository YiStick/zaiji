/** @file 核对不同游戏编号共用内容、发布清单、模型依赖与生成目录边界。 */
import { existsSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  profileDuelRank,
  profileDuelScoreIcon,
} from '../src/features/account-read/model/profile-duel-rank';
import { ALL_CREATORS } from '../src/features/creator-recommendations/model/creator-catalog';
import { createImageResolver } from '../src/shared/images/image-resolver';
import { prepareImagePublication } from '../tools/image-publication';
import { imageFixture, imageProject, modelFixture } from './image-asset-fixtures';

it('重复图片保留不同逻辑编号，只发布一份更小内容并保持原图完整', async () => {
  /** project、png 为独立目录与同内容的两个游戏类型。 */
  const project = imageProject();
  const png = await imageFixture();
  try {
    project.put('public/assets/cosmetics/skin-1.png', png);
    project.put('public/assets/cosmetics/skin-2.png', png);
    /** report 记录两个逻辑条目，但实际文件只有一份。 */
    const report = await prepareImagePublication(project);
    expect(report.records).toHaveLength(2);
    expect(report.stats.uniqueImages).toBe(1);
    expect(report.aliases.cosmetics['skin-1.png']).toBe(report.aliases.cosmetics['skin-2.png']);
    expect(existsSync(join(project.output, 'assets/cosmetics/skin-1.png'))).toBe(false);
    expect(existsSync(join(project.output, report.records[0].published))).toBe(true);
    expect(readFileSync(join(project.source, 'assets/cosmetics/skin-1.png')).equals(png)).toBe(
      true,
    );
    expect(report.stats.imageBytes).toBeLessThan(report.stats.beforeBytes / 2);
  } finally {
    project.cleanup();
  }
});

it('斗技通用积分和各段位图标均可解析至实际发布文件', async () => {
  /** project 只含图片，发布不能依赖业务源码中的字面路径。 */
  const project = imageProject();
  /** scores 覆盖 1,000 分通用图标、一至九段和名士星级。 */
  const scores = [1000, 1001, 1200, 1400, 1600, 1800, 2000, 2200, 2400, 2700, 3000];
  const icons = scores.map((score) => profileDuelRank(score)?.icon ?? profileDuelScoreIcon);
  try {
    for (const icon of icons) project.put(`public${icon}`, readFileSync(`public${icon}`));
    /** report 生成发布副本，resolver 模拟客户端按需加载该家族的索引。 */
    const report = await prepareImagePublication({ ...project, thumbnails: true });
    const resolver = createImageResolver({
      'duel-ranks': async () => ({ default: report.aliases['duel-ranks'] ?? {} }),
    });
    expect(report.records).toHaveLength(icons.length);
    for (const icon of icons) {
      /** published 是卡片最终请求的离线地址，该文件必须实际写入发布目录。 */
      const published = await resolver.resolve(icon);
      expect(published).toMatch(/^\/assets\/images\/[a-f0-9]{24}\.(png|webp)$/);
      expect(existsSync(join(project.output, published.slice(1)))).toBe(true);
    }
  } finally {
    project.cleanup();
  }
});

it('博主头像家族纳入内容寻址发布且不会被 excluded 剔除', async () => {
  /** project、avatars 验证真实博主头像目录文件均存在并正确纳入发布。 */
  const project = imageProject();
  const avatars = ALL_CREATORS.map((item) => item.avatar).filter(
    (path): path is string => typeof path === 'string',
  );
  expect(avatars.length).toBeGreaterThanOrEqual(40);
  try {
    for (const avatar of avatars) {
      expect(avatar).toMatch(/^\/assets\/creators\/[a-z0-9-]+\.png$/);
      expect(existsSync(`public${avatar}`)).toBe(true);
    }
    project.put(`public${avatars[0]}`, readFileSync(`public${avatars[0]}`));
    const report = await prepareImagePublication({ ...project, thumbnails: true });
    const resolver = createImageResolver({
      creators: async () => ({ default: report.aliases.creators ?? {} }),
    });
    expect(report.excluded).toEqual([]);
    expect(report.records).toHaveLength(1);
    expect(report.records[0].resized).toBe(false);
    const published = await resolver.resolve(avatars[0]);
    expect(published).toMatch(/^\/assets\/images\/[a-f0-9]{24}\.(png|webp)$/);
    expect(existsSync(join(project.output, published.slice(1)))).toBe(true);
  } finally {
    project.cleanup();
  }
});

it('动态动画、HTML 图标、模型实际外部贴图和许可保留，原稿及无引用导出不发布', async () => {
  /** project、png、model 为运行引用、静态贴图和声明外部依赖的模型。 */
  const project = imageProject();
  const png = await imageFixture();
  const model = modelFixture({ asset: { version: '2.0' }, images: [{ uri: 'actual.png' }] });
  try {
    project.put('index.html', '<link rel="icon" href="/assets/branding/icon.png?v=9">');
    project.put('src/main.ts', 'const model="/assets/pets/model/unit.glb";');
    project.put('public/assets/branding/icon.png', png);
    project.put('public/assets/branding/source.png', png);
    project.put('public/assets/pets/model/unit.glb', model);
    project.put('public/assets/pets/model/actual.png', png);
    project.put('public/assets/pets/model/exported.png', png);
    project.put('public/assets/hunlings/1-shiny-transparent.webp', 'animation fixture');
    project.put('public/third-party/fengmo/LICENSE.txt', 'license fixture');
    project.put('public/third-party/fonts/inter/LICENSE.txt', 'ofl font license fixture');
    project.put('public/assets/pets/model/source.json', '{}');
    /** report 的必要文件与未发布项互不混淆。 */
    const report = await prepareImagePublication(project);
    for (const file of [
      'assets/branding/icon.png',
      'assets/pets/model/unit.glb',
      'assets/pets/model/actual.png',
      'assets/hunlings/1-shiny-transparent.webp',
      'third-party/fengmo/LICENSE.txt',
      'third-party/fonts/inter/LICENSE.txt',
    ])
      expect(existsSync(join(project.output, file))).toBe(true);
    expect(readFileSync(join(project.output, 'assets/pets/model/actual.png')).equals(png)).toBe(
      true,
    );
    expect(report.excluded).toContain('assets/branding/source.png');
    expect(report.excluded).toContain('assets/pets/model/exported.png');
    expect(report.excluded).toContain('assets/pets/model/source.json');
  } finally {
    project.cleanup();
  }
});

it('源内容变化会更新映射，只清理生成目录中的过期文件', async () => {
  /** project、sourceFile 是唯一测试根与会变化的图片路径。 */
  const project = imageProject();
  try {
    const sourceFile = project.put('public/assets/skills/1.png', await imageFixture());
    const first = await prepareImagePublication(project);
    writeFileSync(sourceFile, await imageFixture(30, 30));
    project.put('published/stale.txt', 'stale');
    project.put('keep.txt', 'outside output');
    const second = await prepareImagePublication(project);
    expect(second.records[0].published).not.toBe(first.records[0].published);
    expect(existsSync(join(project.output, first.records[0].published))).toBe(false);
    expect(existsSync(join(project.output, 'stale.txt'))).toBe(false);
    expect(readFileSync(join(project.root, 'keep.txt'), 'utf8')).toBe('outside output');
    expect(second.records[0].width).toBe(30);
  } finally {
    project.cleanup();
  }
});

it('重叠目录、目录联接和越界模型依赖会在写发布内容前被拒绝', async () => {
  /** project 是边界测试根，linked 指向同根内另一目录，仅用于拒绝联接。 */
  const project = imageProject();
  try {
    await expect(prepareImagePublication({ ...project, output: project.source })).rejects.toThrow(
      '不能重叠',
    );
    const linked = join(project.root, 'linked');
    symlinkSync(project.source, linked, 'junction');
    await expect(prepareImagePublication({ ...project, output: linked })).rejects.toThrow(
      '符号链接',
    );
    project.put('src/main.ts', 'const model="/assets/pets/model/unit.glb";');
    project.put(
      'public/assets/pets/model/unit.glb',
      modelFixture({ images: [{ uri: '../../../../outside.png' }] }),
    );
    await expect(prepareImagePublication(project)).rejects.toThrow('依赖缺失');
    expect(existsSync(join(project.source, 'assets/images'))).toBe(false);
  } finally {
    project.cleanup();
  }
});
