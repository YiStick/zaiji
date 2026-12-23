/**
 * @file 核验区服映射快照包含已核对的编号，且名称不为空。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'vitest';

/**
 * 映射文件由游戏区服配置生成；路径相对于项目根目录。
 */
const serverFile = 'src/shared/catalog/data/servers/servers.json';

test('区服编号映射保持可用', () => {
  /**
   * servers 是区服编号与名称的快照。
   */
  const servers = JSON.parse(readFileSync(serverFile, 'utf8'));
  assert.equal(servers['10017'], '相伴长情');
  assert.equal(Object.keys(servers).length, 159);
  assert.ok(Object.values(servers).every((name) => typeof name === 'string' && name.length > 0));
});
