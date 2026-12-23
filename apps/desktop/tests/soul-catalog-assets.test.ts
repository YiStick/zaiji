/** @file 确保御魂套装映射对应的图片存在，且关键套装不会再次遗漏。 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'vitest';
import catalog from '../src/shared/catalog/data/soul-catalog.json' with { type: 'json' };

test('每个御魂套装名称都有有效的本地图标', () => {
  /** PNG 文件头用于排除缺失素材及错误下载的文本内容。 */
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  for (const [id, name] of Object.entries(catalog)) {
    assert.ok(name, `${id} 缺少名称`);
    /** bytes 是与当前套装编号对应的图片内容。 */
    const bytes = readFileSync(`public/assets/souls/${id}.png`);
    assert.deepEqual(bytes.subarray(0, 8), signature, `${name} 的图片不是 PNG`);
  }
});

test('游戏中读取的应声虫和遗念火使用正确套装编号', () => {
  assert.equal(catalog['300088'], '应声虫');
  assert.equal(catalog['300079'], '遗念火');
});
