/** @file 验证单仓库检查能发现迁移后的断链、未交付依赖、非法 JSON 和运行数据误提交。 */
import { ok } from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { auditRepositoryFiles } from '../tools/repository-files';

/** directories 只记录本测试新建的独占目录，清理前核对真实父目录与前缀。 */
const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0)) {
    const actual = realpathSync(directory);
    ok(
      dirname(actual) === realpathSync(tmpdir()) &&
        basename(actual).startsWith('zaiji-repository-'),
    );
    rmSync(actual, { recursive: true, force: true });
  }
});

/** 创建独占的中文测试仓库。@returns 仅用于当前用例的真实目录。 */
function fixture(): string {
  const directory = mkdtempSync(join(tmpdir(), 'zaiji-repository-中文 '));
  directories.push(directory);
  mkdirSync(join(directory, 'docs'));
  mkdirSync(join(directory, 'src'));
  writeFileSync(join(directory, 'src/catalog.json'), '{}');
  return directory;
}

it('文档移动导致的相对断链会失败，保留原位置后同一正文恢复有效', () => {
  const root = fixture();
  writeFileSync(join(root, '规则.md'), '[资料](src/catalog.json)');
  expect(auditRepositoryFiles(root, ['规则.md', 'src/catalog.json']).errors).toEqual([]);
  renameSync(join(root, '规则.md'), join(root, 'docs/规则.md'));
  expect(auditRepositoryFiles(root, ['docs/规则.md', 'src/catalog.json']).errors).toEqual([
    '本地链接目标未随仓库交付：docs/规则.md -> src/catalog.json',
  ]);
  renameSync(join(root, 'docs/规则.md'), join(root, '规则.md'));
  expect(auditRepositoryFiles(root, ['规则.md', 'src/catalog.json']).errors).toEqual([]);
});

it('已有本地文件未随 Git 交付以及越界链接不能掩盖干净检出缺失', () => {
  const root = fixture();
  writeFileSync(join(root, 'README.md'), '[本地](src/catalog.json) [外部](../private.json)');
  const result = auditRepositoryFiles(root, ['README.md']);
  expect(result.errors).toHaveLength(2);
  expect(result.errors.every((error) => error.includes('本地链接目标未随仓库交付'))).toBe(true);
});

it('含反斜杠的相对 Markdown 链接在跨平台路径归一化后仍能准确核验', () => {
  const root = fixture();
  writeFileSync(join(root, 'docs/规则.md'), '[资料](..\\src\\catalog.json)');
  expect(auditRepositoryFiles(root, ['docs/规则.md', 'src/catalog.json']).errors).toEqual([]);
});

it('非法 JSON、Windows 同名路径和账号结果误提交分别给出失败原因', () => {
  const root = fixture();
  mkdirSync(join(root, 'crates/live-reader'), { recursive: true });
  writeFileSync(join(root, 'src/catalog.json'), '{invalid');
  writeFileSync(join(root, 'crates/live-reader/result-1.json'), '{}');
  writeFileSync(join(root, 'result-2.json'), '{}');
  const result = auditRepositoryFiles(root, [
    'src/catalog.json',
    'SRC/CATALOG.JSON',
    'crates/live-reader/result-1.json',
    'result-2.json',
  ]);
  expect(result.errors.some((error) => error.startsWith('JSON 格式无效'))).toBe(true);
  expect(result.errors.some((error) => error.startsWith('大小写或 Unicode 路径冲突'))).toBe(true);
  expect(
    result.errors.filter((error) => error.startsWith('运行数据、依赖或产物进入源码清单')),
  ).toHaveLength(2);
});
