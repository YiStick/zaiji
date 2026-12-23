/**
 * @file 防止联动技能图标在修正后再次与游戏内技能或觉醒状态错配。
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';

/**
 * detailDir 存放按式神与觉醒状态划分的技能参考资料。
 */
const detailDir = 'src/shared/catalog/data/skill-details';
/**
 * details 汇总技能分片，供回归校验按角色和技能查找。
 */
const details = readdirSync(detailDir)
  .filter((name) => name.startsWith('skills-'))
  .flatMap((name) => JSON.parse(readFileSync(join(detailDir, name), 'utf8')));

test('祢豆子爆血与鬼化对应游戏内图标', () => {
  /**
   * expected 根据用户提供的游戏截图确定技能与图片对应关系。
   */
  const expected = {
    '3602': 'game-b0d0d292798666de627661bbbcfc5c31755d9d08882404a995fcfa18d99e9c64.png',
    '3603': 'game-8c311e5d2e5fe87533653394401a60401982e7c1f51c7dbcb60fee2463a1058a.png',
  };
  for (const [id, filename] of Object.entries(expected)) {
    /**
     * versions 包含资料中记录的该技能所有觉醒版本。
     */
    const versions = details.filter((item) => item.heroId === '360' && item.id === id);
    assert.ok(versions.length > 0);
    assert.ok(versions.every((item) => item.icon?.endsWith(filename)));
  }
});

test('杀生丸第三技能按觉醒状态展示已确认的图标', () => {
  /**
   * versions 分别代表未觉醒和觉醒后的同一技能。
   */
  const versions = details.filter((item) => item.heroId === '314' && item.id === '3143');
  assert.ok(versions.find((item) => !item.awakened)?.icon?.includes('e8a53299'));
  assert.equal(versions.find((item) => item.awakened)?.icon, null);
});
