/** @file 治疗与护盾吃暴击/暴击伤害回归测试：复现实机 4 号生命蜃气楼与生/防/攻三系治盾正反用例。 */
import { describe, expect, it } from 'vitest';
import { createBuiltinRulePresets } from '../src/features/soul-discard/model/rule-preset-builtins';
import { analyzeWithRulePreset } from '../src/features/soul-discard/model/rule-preset-engine';
import { KEYS, makeTestSnapshot, makeTestSoul, roll } from './soul-rule-fixture';

const { CRIT, CDMG, ATK_R, HP_R, DEF_R, SPD, RES, DEF_F, HP_F, ATK_F } = KEYS;

describe('治疗与护盾双暴判定回归（蜃气楼 / 蚌精 / 珍珠 / 树妖 / 钓瓶火 / 遗念火 / 胧车）', () => {
  const builtins = createBuiltinRulePresets();
  const medium = builtins.find((preset) => preset.id === 'medium-balanced')!;
  const low = builtins.find((preset) => preset.id === 'low-novice')!;

  it('原样复现实机 4 号位生命蜃气楼（固有生命 +8%、暴伤 +3次、速度初始）：暴伤有效且不再判强烈弃置', () => {
    const shenqilou = makeTestSoul(
      'real-shenqilou-4hp',
      300054,
      4,
      { [HP_R]: 0.55 },
      [roll(CDMG, 4, 0.03665), roll(DEF_F, 2, 4.505), roll(HP_F, 1, 98.65), roll(SPD, 1, 2.79)],
      { singleAttr: 2, lock: true },
    );
    const snapshot = makeTestSnapshot([shenqilou]);

    const medRow = analyzeWithRulePreset(snapshot, medium).rows[0]!;
    expect(medRow.bestArchetype).toBe('A4');
    expect([medRow.initialLegs, medRow.effectiveUpgrades, medRow.wastedUpgrades]).toEqual([
      3, 3, 1,
    ]);
    expect(medRow.substats.find((item) => item.attrKey === CDMG)).toMatchObject({
      isEffective: true,
      isCore: true,
      upgradeCount: 3,
    });
    expect(medRow.substats.find((item) => item.attrKey === SPD)).toMatchObject({
      isEffective: true,
      upgradeCount: 0,
    });
    expect(medRow.substats.find((item) => item.attrKey === DEF_F)?.isEffective).toBe(false);
    expect(medRow.substats.find((item) => item.attrKey === HP_F)?.isEffective).toBe(false);
    expect(medRow.discardCategory).not.toBe('strong');
    expect(medRow.discardCategory).toBe('moderate');

    const lowRow = analyzeWithRulePreset(snapshot, low).rows[0]!;
    expect([lowRow.bestArchetype, lowRow.status, lowRow.effectiveUpgrades]).toEqual([
      'A4',
      'keep',
      3,
    ]);
  });

  it('覆盖生暴/防暴/攻暴三系治疗与护盾套装，以及首领固有（生/暴/防）与 2 号速生暴路径', () => {
    const snapshot = makeTestSnapshot([
      makeTestSoul(
        'sql-4hp-full',
        300054,
        4,
        { [HP_R]: 0.55 },
        [roll(CDMG, 3, 0.036), roll(CRIT, 3, 0.028), roll(SPD, 1, 2.8), roll(HP_F, 1, 100)],
        { singleAttr: 4 },
      ),
      makeTestSoul(
        'sql-2spd-heal',
        300054,
        2,
        { [SPD]: 57 },
        [roll(CDMG, 3, 0.036), roll(HP_R, 3, 0.028), roll(CRIT, 1, 0.028), roll(DEF_F, 2, 4.5)],
        { singleAttr: 2 },
      ),
      makeTestSoul('bangjing-4hp', 300034, 4, { [HP_R]: 0.55 }, [
        roll(CDMG, 3, 0.036),
        roll(CRIT, 2, 0.028),
        roll(SPD, 2, 2.8),
        roll(DEF_F, 2, 4.5),
      ]),
      makeTestSoul('zhenzhu-4atk-yingcao', 300032, 4, { [ATK_R]: 0.55 }, [
        roll(CDMG, 3, 0.036),
        roll(CRIT, 2, 0.028),
        roll(SPD, 2, 2.8),
        roll(HP_F, 2, 100),
      ]),
      makeTestSoul('shuyao-4atk-yingcao', 300024, 4, { [ATK_R]: 0.55 }, [
        roll(CDMG, 3, 0.036),
        roll(CRIT, 3, 0.028),
        roll(ATK_F, 2, 27),
        roll(DEF_F, 1, 4.5),
      ]),
      makeTestSoul('diaopinghuo-2spd', 300090, 2, { [SPD]: 57 }, [
        roll(CDMG, 3, 0.036),
        roll(HP_R, 2, 0.028),
        roll(CRIT, 2, 0.028),
        roll(ATK_F, 2, 27),
      ]),
      makeTestSoul('yinianhuo-4hp', 300079, 4, { [HP_R]: 0.55 }, [
        roll(CDMG, 3, 0.036),
        roll(CRIT, 2, 0.028),
        roll(HP_R, 2, 0.028),
        roll(DEF_F, 2, 4.5),
      ]),
      makeTestSoul(
        'longche-4hp',
        300051,
        4,
        { [HP_R]: 0.55 },
        [roll(CDMG, 3, 0.036), roll(CRIT, 2, 0.028), roll(SPD, 2, 2.8), roll(HP_F, 2, 100)],
        { singleAttr: 2 },
      ),
      makeTestSoul('bangjing-4def-shield', 300034, 4, { [DEF_R]: 0.55 }, [
        roll(CDMG, 3, 0.036),
        roll(CRIT, 2, 0.028),
        roll(DEF_R, 2, 0.028),
        roll(HP_F, 2, 100),
      ]),
    ]);

    const byId = new Map(analyzeWithRulePreset(snapshot, medium).rows.map((row) => [row.uid, row]));
    expect([byId.get('sql-4hp-full')?.bestArchetype, byId.get('sql-4hp-full')?.status]).toEqual([
      'A4',
      'keep',
    ]);
    expect([byId.get('sql-2spd-heal')?.bestArchetype, byId.get('sql-2spd-heal')?.status]).toEqual([
      'A4',
      'keep',
    ]);
    expect([byId.get('bangjing-4hp')?.bestArchetype, byId.get('bangjing-4hp')?.status]).toEqual([
      'A4',
      'keep',
    ]);
    expect([
      byId.get('zhenzhu-4atk-yingcao')?.bestArchetype,
      byId.get('zhenzhu-4atk-yingcao')?.status,
    ]).toEqual(['A1', 'keep']);
    expect([
      byId.get('shuyao-4atk-yingcao')?.bestArchetype,
      byId.get('shuyao-4atk-yingcao')?.status,
    ]).toEqual(['A1', 'keep']);
    expect([
      byId.get('diaopinghuo-2spd')?.bestArchetype,
      byId.get('diaopinghuo-2spd')?.status,
    ]).toEqual(['A4', 'keep']);
    expect([byId.get('yinianhuo-4hp')?.bestArchetype, byId.get('yinianhuo-4hp')?.status]).toEqual([
      'A4',
      'keep',
    ]);
    expect([byId.get('longche-4hp')?.bestArchetype, byId.get('longche-4hp')?.status]).toEqual([
      'A4',
      'keep',
    ]);
    expect([
      byId.get('bangjing-4def-shield')?.bestArchetype,
      byId.get('bangjing-4def-shield')?.status,
    ]).toEqual(['A5', 'keep']);
  });

  it('对照验证：纯生存仍归 A11，纯歪魂与抵抗/暴伤混歪魂不漏清', () => {
    const snapshot = makeTestSnapshot([
      makeTestSoul(
        'sql-pure-tank',
        300054,
        4,
        { [HP_R]: 0.55 },
        [roll(HP_R, 3, 0.028), roll(SPD, 3, 2.8), roll(DEF_F, 2, 4.5), roll(HP_F, 1, 100)],
        { singleAttr: 2 },
      ),
      makeTestSoul(
        'sql-pure-trash',
        300054,
        4,
        { [HP_R]: 0.55 },
        [roll(DEF_F, 4, 4.5), roll(HP_F, 2, 100), roll(ATK_F, 1, 27), roll(SPD, 1, 2.79)],
        { singleAttr: 2 },
      ),
      makeTestSoul(
        'sql-mixed-res-cdmg',
        300054,
        4,
        { [HP_R]: 0.55 },
        [roll(RES, 3, 0.036), roll(CDMG, 2, 0.036), roll(DEF_F, 3, 4.5), roll(HP_F, 1, 100)],
        { singleAttr: 2 },
      ),
    ]);

    const byId = new Map(analyzeWithRulePreset(snapshot, medium).rows.map((row) => [row.uid, row]));
    expect([byId.get('sql-pure-tank')?.bestArchetype, byId.get('sql-pure-tank')?.status]).toEqual([
      'A11',
      'keep',
    ]);
    expect([
      byId.get('sql-pure-trash')?.status,
      byId.get('sql-pure-trash')?.discardCategory,
      byId.get('sql-pure-trash')?.effectiveUpgrades,
    ]).toEqual(['candidate', 'strong', 0]);
    expect([
      byId.get('sql-mixed-res-cdmg')?.status,
      byId.get('sql-mixed-res-cdmg')?.effectiveUpgrades,
    ]).toEqual(['candidate', 2]);
  });
});
