/** @file 管理整队联合配装状态、跨成员关系、阵容配置导入与 Web Worker 异步防抢占求解。 */
import { useCallback, useMemo, useState } from 'react';
import type { AccountReadState } from '../../account-read/overview';
import type { TeamRelation } from '../model/evaluation-types';
import type { LineupHandoffPayload } from '../model/lineup-handoff';
import { collectSnapshotOccupiedUids } from '../model/soul-filters';
import type { TeamSearchOutcome, TeamSearchRequest } from '../model/team-search';
import { handoffPayloadToTeamState } from './handoff-mapping';
import {
  buildSpeedOrderRelations,
  createInitialTeamDraft,
  createTeamMemberDraft,
  draftToTeamSearchMember,
  resolveDefaultHeroData,
} from './team-draft';
import type { TeamDraftMember } from './team-draft';
import { useSoulSearch } from './useSoulSearch';

/** 最大支持的整队成员数量（阴阳师 5 式神编队）。 */
const MAX_TEAM_MEMBERS = 5;

/** 管理整队联合配装工作台的完整交互与异步求解。@param account 当前账号快照状态。 */
export function useTeamCalculator(account: AccountReadState) {
  const [lineupTitle, setLineupTitle] = useState('自定义整队配装');
  const [members, setMembers] = useState<TeamDraftMember[]>(createInitialTeamDraft);
  const [activeMemberId, setActiveMemberId] = useState<string>('slot-1');
  const [relations, setRelations] = useState<TeamRelation[]>(() =>
    buildSpeedOrderRelations(createInitialTeamDraft()),
  );
  const [excludePresets, setExcludePresets] = useState(false);
  const [extraExcludedUids, setExtraExcludedUids] = useState<string[]>([]);
  const [outcome, setOutcome] = useState<TeamSearchOutcome | null>(null);
  const [selectedResultId, setSelectedResultId] = useState<string>('');
  const [error, setError] = useState('');
  const search = useSoulSearch();

  const activeMember = useMemo(
    () => members.find((item) => item.id === activeMemberId) ?? members[0] ?? null,
    [members, activeMemberId],
  );

  /** 更新单个成员字段；修改式神名时自动同步官网默认裸面板。 */
  const updateMember = useCallback((id: string, patch: Partial<TeamDraftMember>): void => {
    setMembers((current) =>
      current.map((item) => {
        if (item.id !== id) return item;
        if (patch.heroName && patch.heroName !== item.heroName && !patch.base) {
          const info = resolveDefaultHeroData(patch.heroName);
          return { ...item, ...patch, heroId: info.heroId, awake: info.awake, base: info.base };
        }
        return { ...item, ...patch };
      }),
    );
  }, []);

  /** 新增一名成员（最多 5 人）。 */
  const addMember = useCallback((): void => {
    setMembers((current) => {
      if (current.length >= MAX_TEAM_MEMBERS) return current;
      const id = `slot-${Date.now()}-${current.length + 1}`;
      setActiveMemberId(id);
      return [...current, createTeamMemberDraft(id, '阿修罗', 'damage')];
    });
  }, []);

  /** 删除指定成员并清理引用该成员的跨成员关系。 */
  const removeMember = useCallback((id: string): void => {
    setMembers((current) => {
      if (current.length <= 1) return current;
      const next = current.filter((item) => item.id !== id);
      setActiveMemberId((prev) => (prev === id ? (next[0]?.id ?? '') : prev));
      return next;
    });
    setRelations((current) => current.filter((rel) => rel.left !== id && rel.right !== id));
  }, []);

  /** 上下调整成员优化优先级/配速顺序。 */
  const moveMember = useCallback((id: string, delta: -1 | 1): void => {
    setMembers((current) => {
      const idx = current.findIndex((item) => item.id === id);
      const target = idx + delta;
      if (idx < 0 || target < 0 || target >= current.length) return current;
      const copy = [...current];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  }, []);

  const generateSpeedChain = useCallback((): void => {
    setRelations(buildSpeedOrderRelations(members));
  }, [members]);

  const addRelation = useCallback((): void => {
    if (members.length < 2) return;
    setRelations((current) => [
      ...current,
      {
        left: members[0].id,
        leftStat: 'speed',
        right: members[1].id,
        rightStat: 'speed',
        operator: 'gt',
        scale: 1,
        offset: 0,
      },
    ]);
  }, [members]);

  const updateRelation = useCallback((index: number, next: TeamRelation): void => {
    setRelations((current) => current.map((item, idx) => (idx === index ? next : item)));
  }, []);

  const removeRelation = useCallback((index: number): void => {
    setRelations((current) => current.filter((_, idx) => idx !== index));
  }, []);

  const importFromHandoff = useCallback((payload: LineupHandoffPayload): void => {
    const next = handoffPayloadToTeamState(payload);
    setLineupTitle(next.title);
    setMembers(next.members);
    setActiveMemberId(next.members[0]?.id ?? '');
    setRelations(next.relations);
    setExcludePresets(next.excludePresets);
    setExtraExcludedUids(next.excludedUids);
    setOutcome(null);
    setError('');
  }, []);

  const resetTeam = useCallback((): void => {
    const fresh = createInitialTeamDraft();
    setLineupTitle('自定义整队配装');
    setMembers(fresh);
    setActiveMemberId(fresh[0].id);
    setRelations(buildSpeedOrderRelations(fresh));
    setExcludePresets(false);
    setExtraExcludedUids([]);
    setOutcome(null);
    setError('');
  }, []);

  const calculateTeam = useCallback((): void => {
    if (search.teamBusy) return;
    const souls = account.data?.souls;
    if (!souls) {
      setError('当前快照未读取御魂，请先重新读取账号。');
      return;
    }
    const presetUids = excludePresets ? collectSnapshotOccupiedUids(account.data) : [];
    const excludedUids = [...new Set([...presetUids, ...extraExcludedUids])];
    const request: TeamSearchRequest = {
      snapshotId: account.data?.captured_at ?? account.data?.name ?? 'current',
      members: members.map((member) => draftToTeamSearchMember(member, excludePresets)),
      relations,
      excludedUids: excludedUids.length > 0 ? excludedUids : undefined,
      candidateLimit: 15,
    };
    setError('');
    search.startTeam(souls, request, (nextOutcome) => {
      setOutcome(nextOutcome);
      setSelectedResultId(nextOutcome.allocation.selected[0]?.profileId ?? members[0]?.id ?? '');
    });
  }, [account.data, excludePresets, extraExcludedUids, members, relations, search]);

  return {
    lineupTitle,
    setLineupTitle,
    members,
    activeMember,
    activeMemberId,
    setActiveMemberId,
    updateMember,
    addMember,
    removeMember,
    moveMember,
    relations,
    addRelation,
    updateRelation,
    removeRelation,
    generateSpeedChain,
    excludePresets,
    setExcludePresets,
    outcome,
    selectedResultId,
    setSelectedResultId,
    busy: search.teamBusy,
    progress: search.teamProgress,
    error: error || search.teamError,
    calculateTeam,
    cancelTeam: search.cancelTeam,
    importFromHandoff,
    resetTeam,
  };
}
