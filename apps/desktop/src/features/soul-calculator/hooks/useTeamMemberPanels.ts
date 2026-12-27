/** @file 整队成员非 6★ Lv40 默认觉醒形态的真实裸面板异步水合与提交前库存/参数预检。 */
import { useEffect, type Dispatch, type SetStateAction } from 'react';
import type { SoulRecord } from '../../../shared/types/account-types';
import { heroReferences, loadHeroPanel } from '../model/hero-reference';
import { countMissingSoulData } from '../model/soul-data-check';
import type { TeamSearchRequest } from '../model/team-search';
import { validateOptions } from '../model/validate-options';
import type { TeamDraftMember } from './team-draft';
import type { TeamDraftBundle } from './team-draft-ops';

/** 生成整队成员形态唯一标识键。 */
export function memberPanelFormKey(
  member: Pick<TeamDraftMember, 'heroId' | 'heroName' | 'star' | 'level' | 'awake'>,
): string {
  return `${member.heroId ?? member.heroName}:${member.star}:${member.level}:${member.awake}`;
}

/** 判断整队成员是否处于需要异步加载离线星级/等级/觉醒裸面板表的待就绪态。 */
export function isMemberPanelPending(member: TeamDraftMember): boolean {
  if (member.customBase) return false;
  const ref = heroReferences.find(
    (item) => (member.heroId && item.id === member.heroId) || item.name === member.heroName,
  );
  if (!ref) return false;
  const isImmediateDefault =
    member.star === 6 && member.level === 40 && (member.awake === 'awake') === ref.canAwaken;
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

/** 监听并异步加载整队成员非满星/未觉醒真实裸面板，加载完成前返回 `true` 锁定计算按钮。 */
export function useTeamMemberPanels(
  members: readonly TeamDraftMember[],
  setDraft: Dispatch<SetStateAction<TeamDraftBundle>>,
): boolean {
  const pending = members.filter(isMemberPanelPending);
  const pendingSignature = pending.map((m) => `${m.id}@${memberPanelFormKey(m)}`).join('|');

  useEffect(() => {
    if (!pendingSignature) return undefined;
    let active = true;
    for (const member of members.filter(isMemberPanelPending)) {
      const ref = heroReferences.find(
        (item) => (member.heroId && item.id === member.heroId) || item.name === member.heroName,
      );
      const targetKey = memberPanelFormKey(member);
      if (!ref) continue;
      void loadHeroPanel(ref.id, member.star, member.level, member.awake === 'awake')
        .then((panel) => {
          if (!active) return;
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
          if (!active) return;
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
        });
    }
    return () => {
      active = false;
    };
  }, [members, pendingSignature, setDraft]);

  return pending.length > 0;
}
