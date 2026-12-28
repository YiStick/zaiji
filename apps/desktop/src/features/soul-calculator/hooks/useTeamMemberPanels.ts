/** @file 整队成员形态/觉醒归一化、非 6★ Lv40 默认觉醒形态的真实裸面板异步水合与提交前库存/参数预检。 */
import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import type { SoulRecord } from '../../../shared/types/account-types';
import { clampHeroLevel, isHeroStar } from '../model/hero-levels';
import { heroReferences, loadHeroPanel } from '../model/hero-reference';
import { countMissingSoulData } from '../model/soul-data-check';
import type { TeamSearchRequest } from '../model/team-search';
import { validateOptions } from '../model/validate-options';
import type { TeamDraftMember } from './team-draft';
import type { TeamDraftBundle } from './team-draft-ops';

type HeroReference = (typeof heroReferences)[number];

/** 优先按稳定 `heroId`、其次按 `heroName` 查找离线裸面板基准条目。 */
export function findTeamHeroReference(
  heroId: string | undefined,
  heroName: string,
): HeroReference | undefined {
  return (
    (heroId ? heroReferences.find((item) => item.id === heroId) : undefined) ??
    heroReferences.find((item) => item.name === heroName)
  );
}

/** 按式神 `canAwaken` 属性归一化整队成员觉醒态：SP/UR/N 强制 `'none'`，可觉醒式神缺省 `'awake'`。 */
export function normalizeTeamHeroAwake(
  ref: Pick<HeroReference, 'canAwaken'> | undefined,
  requested: 'awake' | 'unawakened' | 'none' | undefined,
): 'awake' | 'unawakened' | 'none' {
  if (!ref) return requested ?? 'none';
  if (!ref.canAwaken) return 'none';
  return requested === 'unawakened' ? 'unawakened' : 'awake';
}

/** 统一钳制整队成员的星级、等级与觉醒态，杜绝 5★ Lv40 或 SP `'awake'` 非法组合触发加载报错。 */
export function normalizeTeamMemberForm(
  ref: Pick<HeroReference, 'canAwaken'> | undefined,
  rawStar: number,
  rawLevel: number,
  rawAwake: 'awake' | 'unawakened' | 'none' | undefined,
): {
  readonly star: number;
  readonly level: number;
  readonly awake: 'awake' | 'unawakened' | 'none';
} {
  const star = isHeroStar(rawStar) ? rawStar : 6;
  return {
    star,
    level: clampHeroLevel(star, rawLevel),
    awake: normalizeTeamHeroAwake(ref, rawAwake),
  };
}

/** 生成整队成员形态唯一标识键。 */
export function memberPanelFormKey(
  member: Pick<TeamDraftMember, 'heroId' | 'heroName' | 'star' | 'level' | 'awake'>,
): string {
  return `${member.heroId ?? member.heroName}:${member.star}:${member.level}:${member.awake}`;
}

/** 判断整队成员是否处于需要异步加载离线星级/等级/觉醒裸面板表的待就绪态。 */
export function isMemberPanelPending(member: TeamDraftMember): boolean {
  if (member.customBase) return false;
  const ref = findTeamHeroReference(member.heroId, member.heroName);
  if (!ref) return false;
  const effectiveAwake = ref.canAwaken && member.awake === 'awake';
  const isImmediateDefault =
    member.star === 6 && member.level === 40 && effectiveAwake === ref.canAwaken;
  return !isImmediateDefault && member.resolvedFormKey !== memberPanelFormKey(member);
}

/** 标记已处于即时默认态或自定义态的成员形态键，否则保持待水合态。 */
export function stampResolvedMemberForm(member: TeamDraftMember): TeamDraftMember {
  return isMemberPanelPending(member)
    ? member
    : { ...member, resolvedFormKey: memberPanelFormKey(member), panelLoadError: undefined };
}

/** 启动整队求解前逐成员校验表单参数与首领御魂固有属性完整性。 */
export function precheckTeamMembers(
  souls: SoulRecord[],
  draft: TeamDraftBundle,
  request: TeamSearchRequest,
): { readonly error: string; readonly needsRead: boolean } | null {
  for (let idx = 0; idx < draft.members.length; idx++) {
    const draftMember = draft.members[idx];
    if (!draftMember.customBase && draftMember.panelLoadError) {
      return {
        error: `成员「${draftMember.heroName}」当前星级/等级裸面板加载失败（${draftMember.panelLoadError}），请切换形态重试或改用自定义面板。`,
        needsRead: false,
      };
    }
    const reqMember = request.members[idx];
    const problem = validateOptions(reqMember.options, draftMember.sets);
    if (problem) {
      return { error: `成员「${draftMember.heroName}」配置无效：${problem}`, needsRead: false };
    }
    const missing = countMissingSoulData(souls, reqMember.options);
    if (missing > 0) {
      return {
        error: `成员「${draftMember.heroName}」配方有 ${missing} 件御魂缺少固有属性，请先重新读取当前账号。`,
        needsRead: true,
      };
    }
  }
  return null;
}

/** 监听并异步加载整队成员非满星/未觉醒真实裸面板（按成员形态去重在途请求防多成员自取消瀑布），加载完成前返回 `true`。 */
export function useTeamMemberPanels(
  members: readonly TeamDraftMember[],
  setDraft: Dispatch<SetStateAction<TeamDraftBundle>>,
): boolean {
  const inFlightRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const pending = members.filter(isMemberPanelPending);
  const pendingSignature = pending.map((m) => `${m.id}@${memberPanelFormKey(m)}`).join('|');

  useEffect(() => {
    if (!pendingSignature) return;
    for (const member of members.filter(isMemberPanelPending)) {
      const ref = findTeamHeroReference(member.heroId, member.heroName);
      if (!ref) continue;
      const targetKey = memberPanelFormKey(member);
      const flightToken = `${member.id}@${targetKey}`;
      if (inFlightRef.current.has(flightToken)) continue;
      inFlightRef.current.add(flightToken);
      const effectiveAwake = ref.canAwaken && member.awake === 'awake';
      void loadHeroPanel(ref.id, member.star, member.level, effectiveAwake)
        .then((panel) => {
          if (!mountedRef.current) return;
          setDraft((cur) => ({
            ...cur,
            members: cur.members.map((item) =>
              item.id === member.id && !item.customBase && memberPanelFormKey(item) === targetKey
                ? { ...item, base: panel, resolvedFormKey: targetKey, panelLoadError: undefined }
                : item,
            ),
          }));
        })
        .catch((reason: unknown) => {
          if (!mountedRef.current) return;
          const errText =
            reason instanceof Error && reason.message
              ? reason.message
              : String(reason || '离线裸面板读取失败');
          setDraft((cur) => ({
            ...cur,
            members: cur.members.map((item) =>
              item.id === member.id && !item.customBase && memberPanelFormKey(item) === targetKey
                ? { ...item, resolvedFormKey: targetKey, panelLoadError: errText }
                : item,
            ),
          }));
        })
        .finally(() => {
          inFlightRef.current.delete(flightToken);
        });
    }
  }, [members, pendingSignature, setDraft]);

  return pending.length > 0;
}
