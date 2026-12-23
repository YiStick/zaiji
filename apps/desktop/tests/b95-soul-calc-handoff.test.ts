/** @file 覆盖计算器基线配装提取、阵容交接草稿映射、默认式神回退与 Node 环境交接通道。 */
import { describe, expect, it } from 'vitest';
import { extractBaselineLoadouts } from '../src/features/soul-calculator/hooks/baseline-loadout';
import {
  handoffMemberToDraft,
  handoffMemberToSetRules,
  handoffPayloadToTeamState,
} from '../src/features/soul-calculator/hooks/handoff-mapping';
import { handoffMemberToSingleForm } from '../src/features/soul-calculator/hooks/single-form-defaults';
import {
  createTeamMemberDraft,
  draftToTeamSearchMember,
  resolveDefaultHeroData,
} from '../src/features/soul-calculator/hooks/team-draft';
import type { LineupHandoffMember } from '../src/features/soul-calculator/model/lineup-handoff-types';
import {
  publishLineupHandoff,
  readLineupHandoff,
  subscribeLineupHandoff,
} from '../src/features/soul-calculator/services/lineup-handoff';
import type { AccountSnapshot, SoulRecord } from '../src/shared/types/account-types';

/** 构造六星满级御魂样本。 */
function makeSoul(uid: string, pos: number): SoulRecord {
  const mainKey =
    pos === 1
      ? 'attackAdditionVal'
      : pos === 3
        ? 'defenseAdditionVal'
        : pos === 5
          ? 'maxHpAdditionVal'
          : 'attackAdditionRate';
  return {
    uid,
    equipId: (10 + pos) * 10000 + 6,
    suitId: 300030,
    strongLevel: 15,
    baseAttrs: { [mainKey]: pos === 1 ? 486 : 0.55 },
    randomAttrs: { speedAdditionVal: 3 },
  } as SoulRecord;
}

describe('soul-calculator 基线配装、交接映射与 Node 交接通道边界', () => {
  it('baseline-loadout、handoff-mapping、single-form-defaults、team-draft 与 lineup-handoff', () => {
    const six = [1, 2, 3, 4, 5, 6].map((pos) => makeSoul(`x${pos}`, pos));
    const snap = {
      souls: six,
      heroes: [{ heroId: 300, heroUid: 'h-1' }],
      team_presets: {
        teams: [
          {
            id: 't1',
            name: '魂王',
            loadouts: {
              'h-2': { source: 'preset', uids: null },
              'h-3': { source: 'preset', uids: [null, ...six.map((s) => String(s.uid))] },
            },
          },
        ],
      },
      soul_plans: [{ index: 1, name: '', uids: six.map((s) => String(s.uid)), bindings: [] }],
    } as unknown as AccountSnapshot;
    expect(extractBaselineLoadouts(snap, '300')[0].label).toBe('预设「魂王」');

    const member: LineupHandoffMember = {
      id: 'm1',
      heroName: '未知式神名XYZ',
      star: 6,
      level: 40,
      awake: 'none',
      metric: 'damage',
      sets: [{ id: '300030', count: 4 }],
      setGroups: [{ direction: '攻击套', count: 2 }],
      mainAttrs: {},
      constraints: [],
    };
    expect(handoffMemberToSetRules(member)).toHaveLength(2);
    expect(handoffMemberToSetRules({ ...member, sets: [], setGroups: undefined })).toHaveLength(2);
    expect(handoffMemberToDraft(member).maxLevel).toBe(true);
    expect(handoffMemberToSingleForm(member).excludePresets).toBe(false);
    expect(resolveDefaultHeroData('未知式神名XYZ').awake).toBe('none');
    const draft = {
      ...createTeamMemberDraft('s1', 'SP大蛇', 'damage'),
      sets: [{ id: '', count: 4, direction: '暴击套', anyInDirection: true }],
      damageBonusMode: 'with-set-bonus' as const,
      kyokotsuOrbs: 5,
    };
    expect(draftToTeamSearchMember(draft, false).options.damageBonusOptions?.kyokotsuOrbs).toBe(5);
    expect(
      handoffPayloadToTeamState({
        version: 1,
        createdAt: '2026-01-01',
        source: 'manual',
        mode: 'team',
        lineupTitle: '测试',
        members: [member],
        relations: [],
      }).title,
    ).toBe('测试');
    expect(
      publishLineupHandoff({
        version: 1,
        createdAt: '2026-01-01',
        source: 'manual',
        mode: 'single',
        lineupTitle: '无存储',
        members: [member],
        relations: [],
      }),
    ).toBe(false);
    expect(readLineupHandoff()).toBeNull();
    expect(() => subscribeLineupHandoff(() => {})()).not.toThrow();
  });
});
