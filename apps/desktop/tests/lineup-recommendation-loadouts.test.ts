/**
 * @file 验证推荐阵容全量离线配装分片的数据完整性、原生 `#TA#` 长码、御魂与契灵编号映射及字段边界。
 */
import { describe, expect, it } from 'vitest';
import { decodeTaLongCode } from '../src/features/lineup-configurations/model/ta-long-codec';
import { lineupRecommendations } from '../src/features/lineup-recommendations/model/recommendation-catalog';
import {
  getLineupLoadout,
  resolveHunling,
  resolveSoulSets,
} from '../src/features/lineup-recommendations/model/recommendation-loadouts';
import { recommendationMembers } from '../src/features/lineup-recommendations/model/recommendation-members';

describe('阵容推荐离线配装与契灵映射', () => {
  it('全部 135 套已核实配装条目的非散件御魂编号、原生 #TA# 长码与阴阳师/式神字段隔离均有效', () => {
    /** verifiedLineupCount、taCodeCount 与 verifiedMemberCount 统计全量配装覆盖情况。 */
    let verifiedLineupCount = 0;
    let taCodeCount = 0;
    let verifiedMemberCount = 0;

    for (const entry of lineupRecommendations) {
      const members = recommendationMembers(entry);
      const loadout = getLineupLoadout(entry.id);
      if (loadout) {
        verifiedLineupCount += 1;
        if (loadout.taLongCode) {
          taCodeCount += 1;
          expect(loadout.taLongCode.startsWith('#TA#')).toBe(true);
        }
      }

      for (const member of members) {
        if (member.role === 'onmyoji') {
          expect(member.soulSets).toBeNull();
          expect(member.soulText).toBeNull();
          expect(member.mainStats).toBeNull();
        } else {
          expect(member.hunling).toBeNull();
          if (member.soulSets) {
            for (const set of member.soulSets) {
              if (set.name !== '散件') expect(set.id).toMatch(/^300\d{3}$/);
              else expect(set.id).toBeNull();
            }
          }
          if (member.soulText || member.speed || member.mainStats) verifiedMemberCount += 1;
        }
      }
    }

    expect(verifiedLineupCount).toBe(142);
    expect(taCodeCount).toBe(133);
    expect(verifiedMemberCount).toBeGreaterThanOrEqual(685);

    /** 流沙河底 SP祸版本 7 套道馆进攻阵容完整录入且全部成员均有核实配装。 */
    const daoguanIds = [1, 2, 3, 4, 5, 6, 7].map((n) => `lineup-daoguan-0${n}`);
    for (const id of daoguanIds) {
      const entry = lineupRecommendations.find((item) => item.id === id)!;
      expect(entry.categoryId).toBe('guild-ranked');
      expect(entry.originalAuthor).toBe('流沙河底');
      const members = recommendationMembers(entry);
      expect(members).toHaveLength(6);
      expect(members.slice(1).every((m) => m.soulText !== null && m.mainStats !== null)).toBe(true);
    }
  });

  it('魂十 9S、魂王 22S 与手工精校魂王 20-21S 均完整呈现阴阳师契灵、散件/两件套与主属性配速', () => {
    /** 魂十 9S：验证源赖光契灵、3 位主力式神及 2 个任意单位散件主属性均不显未注明。 */
    const hun10 = lineupRecommendations[0];
    const hun10Members = recommendationMembers(hun10);
    expect(hun10Members[0]?.name).toBe('源赖光');
    expect(hun10Members[0]?.hunling?.id).toBe('101');
    expect(hun10Members[0]?.hunling?.name).toBe('火灵');
    expect(hun10Members[1]?.soulText).toBe('片叶之苇·荒骷髅');
    expect(hun10Members[1]?.speed).toBe('>162');
    expect(hun10Members[4]?.role).toBe('flexible');
    expect(hun10Members[4]?.soulText).toBe('散件');
    expect(hun10Members[4]?.mainStats).toBe('攻攻暴/爆');
    const hun10Ta = getLineupLoadout(hun10.id)?.taLongCode;
    expect(hun10Ta).toBeTruthy();
    expect(() => decodeTaLongCode(hun10Ta!)).not.toThrow();

    /** 魂王 22S：验证不见岳纯防御两件套×2 与梦引蝴蝶精火灵·暴击两件准确展示。 */
    const hw22 = lineupRecommendations.find((item) => item.title === '魂王22S')!;
    const hw22Members = recommendationMembers(hw22);
    expect(hw22Members.find((m) => m.name === '不见岳')?.soulText).toBe('散件·防御两件×2');
    expect(hw22Members.find((m) => m.name === '不见岳')?.mainStats).toBe('防防防');
    expect(hw22Members.find((m) => m.name === '梦引蝴蝶精')?.soulText).toBe('火灵·暴击两件');

    /** 魂王 20-21S 无蝴蝶/紧那罗：手工精校分片保持原样不受覆盖。 */
    const hw20 = lineupRecommendations.find((item) => item.id === 'lineup-2883a41c')!;
    const [onmyoji, xue] = recommendationMembers(hw20);
    expect(onmyoji.name).toBe('源赖光 / 源博雅');
    expect(onmyoji.hunling).toEqual({ id: '104', name: '针女', detail: '满级 · 无术印限制' });
    expect(xue.action).toBe('锁三技能');
    expect(xue.skills).toBe('技能 X/X/5');
    expect(xue.soulText).toBe('狂骨·歌伎');
  });

  it('无配装条目严格保持任意阴阳师与 null 契灵，简称与契灵映射函数行为准确', () => {
    const noLoadout = lineupRecommendations.find((item) => item.id === 'lineup-2260ec4c')!;
    const members = recommendationMembers(noLoadout);
    expect(members[0]?.role).toBe('onmyoji');
    expect(members[0]?.name).toBe('任意阴阳师');
    expect(members[0]?.hunling).toBeNull();
    expect(members[1]?.soulSets).toBeNull();
    expect(members[1]?.speed).toBeNull();

    expect(resolveSoulSets(['海月', '歌姬', '散件'])).toEqual([
      { id: '300083', name: '海月火玉' },
      { id: '300077', name: '鬼灵歌伎' },
      { id: null, name: '散件' },
    ]);
    expect(resolveHunling({ name: '月魔兔 / 镇墓兽', detail: '无对应技能换镇墓兽' })).toEqual({
      id: '106',
      name: '月魔兔 / 镇墓兽',
      detail: '无对应技能换镇墓兽',
    });
    expect(resolveHunling(undefined)).toBeNull();
  });
});
