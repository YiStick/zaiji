/** @file PR-04B 式神全稀有度正交交接矩阵测试：遍历 {SSR,SP,UR,SR,R,N} × {canAwaken} × {6★Lv40,5★Lv35} 全链路。 */
import { describe, expect, it } from 'vitest';
import { buildSoulCalculatorHandoff } from '../src/features/lineup-configurations/model/lineup-bridge-calculator';
import {
  DEFAULT_KYOKOTSU_ORBS,
  createDefaultOnmyojiSlot,
  createDefaultSoulRequirement,
  createEmptyShikigamiSlot,
} from '../src/features/lineup-configurations/model/lineup-constants';
import type { LineupDocument } from '../src/features/lineup-configurations/model/lineup-types';
import { handoffPayloadToTeamState } from '../src/features/soul-calculator/hooks/handoff-mapping';
import {
  createTeamMemberDraft,
  patchTeamDraftMember,
} from '../src/features/soul-calculator/hooks/team-draft';
import { buildTeamSearchRequest } from '../src/features/soul-calculator/hooks/team-draft-ops';
import {
  isMemberPanelPending,
  memberPanelFormKey,
  precheckTeamMembers,
} from '../src/features/soul-calculator/hooks/useTeamMemberPanels';
import {
  heroReferences,
  loadHeroPanel,
} from '../src/features/soul-calculator/model/hero-reference';
import { shikigamiCatalog } from '../src/shared/catalog/shikigami-catalog';

describe('PR-04B — 全稀有度 {SSR, SP, UR, SR, R, N} × 觉醒能力 × 星级等级正交交接矩阵', () => {
  it('[H-03 正交矩阵] 遍历全部 6 种稀有度与 6★Lv40 / 5★Lv35 形态，零面板加载报错并通过整队 precheck', async () => {
    const rarities = ['SSR', 'SP', 'UR', 'SR', 'R', 'N'] as const;
    const pickedByRarity = rarities.map((rarity) => {
      const hit = heroReferences.find((ref) => shikigamiCatalog[ref.id]?.rarity === rarity);
      expect(hit, `离线裸面板索引应包含稀有度 ${rarity}`).toBeDefined();
      return { rarity, ref: hit! };
    });

    for (const { rarity, ref } of pickedByRarity) {
      for (const slotAwake of [true, false]) {
        for (const [star, level] of [
          [6, 40],
          [5, 35],
        ] as const) {
          const slot1 = {
            ...createEmptyShikigamiSlot(1),
            heroId: Number(ref.id),
            star,
            level,
            awake: slotAwake,
            soul: {
              ...createDefaultSoulRequirement(),
              enabled: true,
              pattern: '4+2' as const,
              mainSetId: '300048',
              subSetId: null,
              damageBonusMode: 'with-set-bonus' as const,
            },
          };
          const doc: LineupDocument = {
            id: `matrix-${rarity}-${star}`,
            title: `矩阵-${rarity}`,
            category: 'souls',
            difficulty: 6,
            author: 'test',
            summary: '',
            starred: false,
            createdAt: '',
            updatedAt: '',
            activeVariantId: 'v1',
            variants: [
              {
                id: 'v1',
                name: '默认',
                tag: '',
                officialLongCode: '',
                officialShortCode: '',
                preferredCopyTrack: 'long',
                onmyoji: createDefaultOnmyojiSlot(),
                slots: [
                  slot1,
                  createEmptyShikigamiSlot(2),
                  createEmptyShikigamiSlot(3),
                  createEmptyShikigamiSlot(4),
                  createEmptyShikigamiSlot(5),
                ],
                relations: [],
                flowSteps: [],
                taPreservedMeta: null,
              },
            ],
          };

          const payload = buildSoulCalculatorHandoff(doc);
          expect(payload.members[0].damageBonusOptions?.kyokotsuOrbs).toBe(DEFAULT_KYOKOTSU_ORBS);
          if (!ref.canAwaken) {
            expect(payload.members[0].awake).toBe('none');
          }

          const teamState = handoffPayloadToTeamState(payload);
          let member = teamState.members[0];
          if (!ref.canAwaken) {
            expect(member.awake).toBe('none');
          }

          if (star === 6 && level === 40 && (!ref.canAwaken || slotAwake)) {
            expect(isMemberPanelPending(member)).toBe(false);
          } else {
            expect(isMemberPanelPending(member)).toBe(true);
            const loaded = await loadHeroPanel(
              ref.id,
              member.star,
              member.level,
              ref.canAwaken && member.awake === 'awake',
            );
            expect(loaded.attack).toBeGreaterThan(0);
            member = {
              ...member,
              base: loaded,
              resolvedFormKey: memberPanelFormKey(member),
              panelLoadError: undefined,
            };
          }

          const bundle = {
            lineupTitle: teamState.title,
            members: [member],
            activeMemberId: member.id,
            relations: [],
            excludePresets: false,
            extraExcludedUids: [],
          };
          const req = buildTeamSearchRequest(null, bundle);
          expect(precheckTeamMembers([], bundle, req)).toBeNull();
        }
      }
    }
  });

  it('[H-03 状态流转] patchTeamDraftMember 在 SP 与 SSR 互切及降星时自动归一觉醒态并钳制等级上限', () => {
    const spHero = heroReferences.find((ref) => !ref.canAwaken)!;
    const ssrHero = heroReferences.find((ref) => ref.canAwaken)!;

    const initialSsr = createTeamMemberDraft('slot-1', ssrHero.name, 'damage');
    expect(initialSsr.awake).toBe('awake');

    /** 切换为 SP 式神（即便显式传入 awake: 'awake'）必须强制归一为 'none' 且处于即时就绪态。 */
    const switchedToSp = patchTeamDraftMember(initialSsr, {
      heroName: spHero.name,
      awake: 'awake',
    });
    expect(switchedToSp.awake).toBe('none');
    expect(isMemberPanelPending(switchedToSp)).toBe(false);

    /** SP 降为 5 星但未传 level 时，自动将 level 从 40 钳制至 35，杜绝 5★Lv40 越界读取失败。 */
    const fiveStarSp = patchTeamDraftMember(switchedToSp, { star: 5, awake: 'awake' });
    expect([fiveStarSp.star, fiveStarSp.level, fiveStarSp.awake]).toEqual([5, 35, 'none']);

    /** 从 SP（awake === 'none'）切回可觉醒 SSR 且未传 awake 时，自动恢复为 'awake'。 */
    const backToSsr = patchTeamDraftMember(switchedToSp, { heroName: ssrHero.name });
    expect(backToSsr.awake).toBe('awake');
    expect(isMemberPanelPending(backToSsr)).toBe(false);

    /** 同时传入自定义面板与式神/星级/觉醒变更时，仍执行 SP 觉醒归一化与 5★35 级钳制。 */
    const customSp = patchTeamDraftMember(initialSsr, {
      heroName: spHero.name,
      star: 5,
      awake: 'awake',
      base: { ...initialSsr.base, attack: 3888 },
    });
    expect([
      customSp.heroId,
      customSp.star,
      customSp.level,
      customSp.awake,
      customSp.customBase,
      customSp.base.attack,
    ]).toEqual([spHero.id, 5, 35, 'none', true, 3888]);
  });
});
