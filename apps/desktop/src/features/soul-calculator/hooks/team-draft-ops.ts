/** @file 整队草稿聚合态、成员增删排序、默认初始化与求解请求组装纯函数。 */
import { useMemo, type Dispatch, type SetStateAction } from 'react';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import type { TeamRelation } from '../model/evaluation-types';
import { collectSnapshotOccupiedUids } from '../model/soul-filters';
import type { TeamSearchRequest } from '../model/team-search';
import {
  buildSpeedOrderRelations,
  createDefaultTeamRelation,
  createInitialTeamDraft,
  createTeamMemberDraft,
  draftToTeamSearchMember,
  patchTeamDraftMember,
  type TeamDraftMember,
} from './team-draft';

/** 最大支持的整队成员数量（阴阳师 5 式神编队）。 */
const MAX_TEAM_MEMBERS = 5;

/** 整队编辑器的聚合表单草稿状态（支持原子重置与交接导入）。 */
export interface TeamDraftBundle {
  readonly lineupTitle: string;
  readonly members: TeamDraftMember[];
  readonly activeMemberId: string;
  readonly relations: TeamRelation[];
  readonly excludePresets: boolean;
  readonly extraExcludedUids: string[];
}

/** 创建整队默认双人起步聚合草稿。 */
export function createInitialTeamBundle(): TeamDraftBundle {
  const members = createInitialTeamDraft();
  return {
    lineupTitle: '自定义整队配装',
    members,
    activeMemberId: members[0].id,
    relations: buildSpeedOrderRelations(members),
    excludePresets: false,
    extraExcludedUids: [],
  };
}

/** 在成员数组中将指定成员向上或向下移动一位，越界时原样返回。 */
export function moveTeamMember(
  members: readonly TeamDraftMember[],
  id: string,
  delta: -1 | 1,
): TeamDraftMember[] {
  const idx = members.findIndex((item) => item.id === id);
  const target = idx + delta;
  if (idx < 0 || target < 0 || target >= members.length) return [...members];
  const copy = [...members];
  const [moved] = copy.splice(idx, 1);
  copy.splice(target, 0, moved);
  return copy;
}

/** 新增整队成员（上限 5 人）并自动切为当前编辑槽位。 */
export function appendTeamDraftMember(cur: TeamDraftBundle): TeamDraftBundle {
  if (cur.members.length >= MAX_TEAM_MEMBERS) return cur;
  const id = `slot-${Date.now()}-${cur.members.length + 1}`;
  return {
    ...cur,
    activeMemberId: id,
    members: [...cur.members, createTeamMemberDraft(id, '阿修罗', 'damage')],
  };
}

/** 删除指定整队成员（保留至少 1 人）并同步清理失效跨成员关系。 */
export function deleteTeamDraftMember(cur: TeamDraftBundle, id: string): TeamDraftBundle {
  if (cur.members.length <= 1) return cur;
  const members = cur.members.filter((item) => item.id !== id);
  return {
    ...cur,
    members,
    activeMemberId: cur.activeMemberId === id ? (members[0]?.id ?? '') : cur.activeMemberId,
    relations: cur.relations.filter((rel) => rel.left !== id && rel.right !== id),
  };
}

/** 更新单个成员配置或跨成员关系集合。 */
export function patchTeamBundleMember(
  cur: TeamDraftBundle,
  id: string,
  patch: Partial<TeamDraftMember>,
): TeamDraftBundle {
  return {
    ...cur,
    members: cur.members.map((item) => (item.id === id ? patchTeamDraftMember(item, patch) : item)),
  };
}

/** 追加一条默认速度关系（至少 2 名成员时生效）。 */
export function appendTeamDraftRelation(cur: TeamDraftBundle): TeamDraftBundle {
  if (cur.members.length < 2) return cur;
  return {
    ...cur,
    relations: [...cur.relations, createDefaultTeamRelation(cur.members[0].id, cur.members[1].id)],
  };
}

/** 根据当前账号快照与整队聚合草稿构造引擎求解请求。 */
export function buildTeamSearchRequest(
  snapshot: AccountSnapshot | null | undefined,
  draft: TeamDraftBundle,
): TeamSearchRequest {
  const presetUids = draft.excludePresets ? collectSnapshotOccupiedUids(snapshot) : [];
  const excludedUids = [...new Set([...presetUids, ...draft.extraExcludedUids])];
  return {
    snapshotId: snapshot?.captured_at ?? snapshot?.name ?? 'current',
    members: draft.members.map((member) => draftToTeamSearchMember(member, draft.excludePresets)),
    relations: [...draft.relations],
    excludedUids: excludedUids.length > 0 ? excludedUids : undefined,
    candidateLimit: 15,
  };
}

/** 生成稳定引用的整队草稿基础字段与成员/配速关系编辑动作集合。 */
export function useTeamDraftActions(setDraft: Dispatch<SetStateAction<TeamDraftBundle>>) {
  return useMemo(
    () => ({
      setLineupTitle: (lineupTitle: string) => setDraft((cur) => ({ ...cur, lineupTitle })),
      setActiveMemberId: (activeMemberId: string) =>
        setDraft((cur) => ({ ...cur, activeMemberId })),
      setExcludePresets: (excludePresets: boolean) =>
        setDraft((cur) => ({ ...cur, excludePresets })),
      updateMember: (id: string, patch: Partial<TeamDraftMember>) =>
        setDraft((cur) => patchTeamBundleMember(cur, id, patch)),
      addMember: () => setDraft(appendTeamDraftMember),
      removeMember: (id: string) => setDraft((cur) => deleteTeamDraftMember(cur, id)),
      moveMember: (id: string, delta: -1 | 1) =>
        setDraft((cur) => ({ ...cur, members: moveTeamMember(cur.members, id, delta) })),
      generateSpeedChain: () =>
        setDraft((cur) => ({ ...cur, relations: buildSpeedOrderRelations(cur.members) })),
      addRelation: () => setDraft(appendTeamDraftRelation),
      updateRelation: (index: number, next: TeamRelation) =>
        setDraft((cur) => ({
          ...cur,
          relations: cur.relations.map((item, idx) => (idx === index ? next : item)),
        })),
      removeRelation: (index: number) =>
        setDraft((cur) => ({ ...cur, relations: cur.relations.filter((_, idx) => idx !== index) })),
    }),
    [setDraft],
  );
}
