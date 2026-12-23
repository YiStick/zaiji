/**
 * @file 校验已按阴阳师本作资料复核的联动式神技能次序。
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import type { SkillHeroCatalog } from '../src/shared/catalog/skill-model.ts';

/**
 * directory 保存式神图鉴技能分片；heroes 是按角色编号索引的图鉴数据。
 */
const directory = 'src/shared/catalog/data/skill-details';
const heroes = new Map(
  readdirSync(directory)
    .filter((name) => name.startsWith('heroes-'))
    .flatMap(
      (name) =>
        JSON.parse(readFileSync(join(directory, name), 'utf8')) as (SkillHeroCatalog & {
          heroId: string;
        })[],
    )
    .map((hero) => [hero.heroId, hero]),
);

test('联动式神技能顺序符合已查阅的本作资料', () => {
  /**
   * expected 保存资料中按位置列出的技能名称，来源详见联动技能顺序核对文档。
   */
  const expected = {
    294: ['弥弥切丸', '镜花水月', '百鬼夜行'],
    305: ['释物之形', '道物之真理', '退魔'],
    308: ['锤击', '掌控', '地狱之鬼'],
    309: ['蛇卒·毒牙', '蛇之影', '蛇卒·狂暴'],
    310: ['兔狱卒·叱责', '兔狱卒·坚毅', '蜜桃·地狱偶像'],
    313: ['风之伤', '爆流破', '铁碎牙'],
    314: ['毒华爪', '天生牙结界', '冥道残月破'],
    319: ['灵力迸发', '灵魂结界', '破魔之箭'],
    336: ['袖白雪', '三舞·白刀', '初舞·月白'],
    337: ['斩月', '虚化', '月牙天冲'],
    359: ['壹之型·水面斩击', '叁之型·流流舞', '拾之型·生生流转'],
    360: ['腿踢', '血鬼术·爆血', '鬼化'],
    373: ['赤子', '夜之邀约', '七夜秘仪'],
    386: ['壹之型·霹雳一闪', '善逸沉睡', '壹之型·霹雳一闪·六连'],
    387: ['壹之牙·穿透刺射', '柒之型·空间感知', '伍之牙·狂乱撕扯'],
    397: ['洞爷湖斩击', '糖分', '银白之魂'],
    500: ['上吧，定春！', '守护必达', '全力以赴'],
    553: ['火拳', '火浣重重', '焰力千钧'],
    563: ['音弦动', '音律起', '音之舞曲'],
    564: ['音符纷飞', '羁绊二重奏', '守护定格'],
    567: ['寒冰乍破', '渊冰三尺', '画水镂冰'],
    576: ['疗愈', '猫老师的守护', '疗愈的药草'],
    582: ['管弦奏', '和音回响', '律动巡游'],
    587: ['疾风', '幻影', '火焰'],
    588: ['火神招来', '魔力追踪', '雷帝招来'],
    605: ['扬音', '我心共鸣', '天依万象'],
    606: ['和音', '与风言', '听我一律'],
  };
  for (const [id, names] of Object.entries(expected)) {
    assert.deepEqual(
      heroes.get(id)?.skills?.map((skill) => skill.name),
      names,
      `式神 ${id} 的技能顺序不一致`,
    );
  }
});
