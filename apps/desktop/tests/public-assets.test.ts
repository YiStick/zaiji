/** @file 验证资源副本完整性、缓存更新、源文件保留及过期副本清理。 */
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { preparePublicAssets } from '../tools/public-assets';
import { pngFixture, xmpFixture } from './png-metadata-fixtures';

/** 缓存必须校验当前内容，避免修改时间不变或缓存损坏时继续分发旧资源。 */
test('生成完整副本，重复构建不重写，源文件变化与缓存损坏均能修复', () => {
  /** root、source、cache 是本测试专属目录，不触及工程资源。 */
  const root = mkdtempSync(join(tmpdir(), 'yys-assets-test-'));
  const source = join(root, 'public');
  const cache = join(root, 'cache');
  mkdirSync(join(source, 'assets'), { recursive: true });
  /** original 是含 XMP 的图片；png 和 text 是本次源路径。 */
  const original = pngFixture([xmpFixture()]);
  const png = join(source, 'assets/a.png');
  const text = join(source, '来源.md');
  try {
    writeFileSync(png, original);
    writeFileSync(text, '来源一');
    assert.deepEqual(preparePublicAssets(source, cache), {
      files: 2,
      optimizedFiles: 1,
      removedBytes: xmpFixture().length,
      writtenFiles: 2,
    });
    assert.deepEqual(readFileSync(png), original);
    assert.deepEqual(readFileSync(join(cache, 'assets/a.png')), pngFixture());
    /** cachedTime 是可复用图片副本的时间戳，重复运行后应保持原值。 */
    const cachedTime = statSync(join(cache, 'assets/a.png')).mtimeMs;
    assert.equal(preparePublicAssets(source, cache).writtenFiles, 0);
    assert.equal(statSync(join(cache, 'assets/a.png')).mtimeMs, cachedTime);
    /** sourceTime 用于模拟文件内容已变更而修改时间保持不变的情形。 */
    const sourceTime = statSync(text);
    writeFileSync(text, '来源二');
    utimesSync(text, sourceTime.atime, sourceTime.mtime);
    writeFileSync(join(cache, 'assets/a.png'), '损坏缓存');
    assert.equal(preparePublicAssets(source, cache).writtenFiles, 2);
    assert.equal(readFileSync(join(cache, '来源.md'), 'utf8'), '来源二');
    assert.deepEqual(readFileSync(join(cache, 'assets/a.png')), pngFixture());
    unlinkSync(text);
    preparePublicAssets(source, cache);
    assert.equal(existsSync(join(cache, '来源.md')), false);
    assert.deepEqual(readFileSync(png), original);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/** 错误的缓存配置必须在触碰源文件前失败。 */
test('拒绝源目录与缓存重叠，避免覆盖原图或递归生成', () => {
  assert.throws(() => preparePublicAssets('/source', '/source'), /不能重叠/);
  assert.throws(() => preparePublicAssets('/source', '/source/cache'), /不能重叠/);
  assert.throws(() => preparePublicAssets('/source/public', '/source'), /不能重叠/);
});
