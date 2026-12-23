/** @file 核对外观紧凑资料的全量还原、生产构建及格式错误反馈。 */
import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { build } from 'vite';
import { expect, it } from 'vitest';
import { appearanceCatalog } from '../src/features/appearance/catalog';
import { unpackAppearanceCatalog } from '../src/features/appearance/packed-catalog';
import { packAppearanceCatalog } from '../tools/appearance-catalog';
import { appearanceCatalogPlugin } from '../tools/appearance-catalog-plugin';

/** directory 为实际资料目录；source 为按原分片顺序读取的全部原始字段。 */
const directory = resolve('src/shared/catalog/data/cosmetics');
const source: unknown[] = readdirSync(directory)
  .filter((file) => file.endsWith('.json'))
  .sort()
  .flatMap((file) => JSON.parse(readFileSync(join(directory, file), 'utf8')) as unknown[]);

it('全部外观记录保持顺序、来源地址、标签与空值，传输数据实际缩小', () => {
  /** packed 是构建时数据；bytes 按 UTF-8 测量，包含原始中文文本。 */
  const packed = packAppearanceCatalog(directory);
  const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
  expect(appearanceCatalog).toEqual(source);
  expect(unpackAppearanceCatalog(packed)).toEqual(source);
  expect(bytes(packed)).toBeLessThan(bytes(source) * 0.6);
});

it('真实生产编译后的外观模块仍与全部原始记录一致', async () => {
  /** result 只在内存构建资料模块，不覆盖实际 dist 或复制图片。 */
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [appearanceCatalogPlugin()],
    build: {
      write: false,
      copyPublicDir: false,
      lib: { entry: resolve('src/features/appearance/catalog.ts'), formats: ['es'] },
      minify: true,
    },
  });
  /** outputs 统一单个或多个构建结果；chunks 排除非 JS 产物。 */
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((item) => {
    if (!('output' in item)) throw new Error('测试需要一次性构建产物，不接受监听模式');
    return item.output;
  });
  const chunks = outputs.filter((item) => item.type === 'chunk');
  expect(chunks).toHaveLength(1);
  /** url 为本测试编译出的完整本地代码，不访问网络或执行用户提供的源码。 */
  const url = `data:text/javascript;base64,${Buffer.from(chunks[0].code).toString('base64')}`;
  const module: unknown = await import(/* @vite-ignore */ url);
  assert.ok(module && typeof module === 'object' && 'appearanceCatalog' in module);
  expect(module.appearanceCatalog).toEqual(source);
});

it('格式变化明确失败，相对地址、空地址和查询参数仍逐字保留', () => {
  /** root 为本测试独占的临时目录；file 为唯一模拟资料。 */
  const root = mkdtempSync(join(tmpdir(), 'zaiji-appearance-pack-'));
  const file = join(root, '01.json');
  /** entry 是完整资料模板，扩展字段或错误类型不得被转换时静默丢弃。 */
  const entry = {
    id: '1',
    kind: 'skin',
    name: '测试',
    ownerName: null,
    category: null,
    tags: [],
    imageSource: null,
    collectible: false,
  };
  try {
    for (const invalid of [
      { ...entry, extra: true },
      { ...entry, tags: [1] },
      { ...entry, collectible: null },
      [entry],
      null,
    ]) {
      writeFileSync(file, JSON.stringify([invalid]));
      expect(() => packAppearanceCatalog(root)).toThrow();
    }
    /** records 覆盖无需 URL 规范化的原文边界。 */
    const records = [null, '', 'relative.png', 'https://example.test/path/a%20b.png?q=/x#y'].map(
      (imageSource) => ({ ...entry, imageSource }),
    );
    writeFileSync(file, JSON.stringify(records));
    expect(unpackAppearanceCatalog(packAppearanceCatalog(root))).toEqual(records);
  } finally {
    // 清理前确认绝对路径属于系统临时目录，且目录确由本测试创建。
    assert.equal(dirname(resolve(root)), resolve(tmpdir()));
    assert.ok(basename(root).startsWith('zaiji-appearance-pack-'));
    rmSync(root, { recursive: true, force: true });
  }
});
