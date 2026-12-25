/** @file 管理整队联合配装状态、跨成员关系、阵容配置导入、结果持久化缓存与 Web Worker 求解。 */
import { useCallback, useMemo, useState } from 'react';
import type { AccountReadState } from '../../account-read/overview';
import type { TeamRelation } from '../model/evaluation-types';
import type { LineupHandoffPayload } from '../model/lineup-handoff';
import { buildCachedTeamCalculation, type CachedTeamCalculation } from '../model/team-result-cache';
import type { TeamSearchOutcome } from '../model/team-search';
import {
  clearCachedTeamCalculation,
  readCachedTeamCalculation,
  writeCachedTeamCalculation,
} from '../services/team-result-cache-store';
import { handoffPayloadToTeamState } from './handoff-mapping';
import { buildSpeedOrderRelations, type TeamDraftMember } from './team-draft';
import {
  appendTeamDraftMember,
  appendTeamDraftRelation,
  buildTeamSearchRequest,
  createInitialTeamBundle,
  deleteTeamDraftMember,
  moveTeamMember,
  patchTeamBundleMember,
  type TeamDraftBundle,
} from './team-draft-ops';
import { useSoulSearch } from './useSoulSearch';

/** 管理整队联合配装工作台的完整交互、结果缓存与异步求解。@param account 当前账号快照状态。 */
export function useTeamCalculator(account: AccountReadState) {
  const [draft, setDraft] = useState<TeamDraftBundle>(createInitialTeamBundle);
  const [cachedTeam, setCachedTeam] = useState<CachedTeamCalculation | null>(
    readCachedTeamCalculation,
  );
  const [selectedResultId, setSelectedResultId] = useState(
    () => cachedTeam?.outcome.allocation.selected[0]?.profileId ?? '',
  );
  const [resultOpen, setResultOpen] = useState(false);
  const [error, setError] = useState('');
  const search = useSoulSearch();
  const outcome: TeamSearchOutcome | null = cachedTeam?.outcome ?? null;

  const activeMember = useMemo(
    () =>
      draft.members.find((item) => item.id === draft.activeMemberId) ?? draft.members[0] ?? null,
    [draft.members, draft.activeMemberId],
  );

  const setLineupTitle = useCallback(
    (lineupTitle: string) => setDraft((cur) => ({ ...cur, lineupTitle })),
    [],
  );
  const setActiveMemberId = useCallback(
    (activeMemberId: string) => setDraft((cur) => ({ ...cur, activeMemberId })),
    [],
  );
  const setExcludePresets = useCallback(
    (excludePresets: boolean) => setDraft((cur) => ({ ...cur, excludePresets })),
    [],
  );
  const updateMember = useCallback(
    (id: string, patch: Partial<TeamDraftMember>) =>
      setDraft((cur) => patchTeamBundleMember(cur, id, patch)),
    [],
  );
  const addMember = useCallback(() => setDraft(appendTeamDraftMember), []);
  const removeMember = useCallback(
    (id: string) => setDraft((cur) => deleteTeamDraftMember(cur, id)),
    [],
  );
  const moveMember = useCallback(
    (id: string, delta: -1 | 1) =>
      setDraft((cur) => ({ ...cur, members: moveTeamMember(cur.members, id, delta) })),
    [],
  );
  const generateSpeedChain = useCallback(
    () => setDraft((cur) => ({ ...cur, relations: buildSpeedOrderRelations(cur.members) })),
    [],
  );
  const addRelation = useCallback(() => setDraft(appendTeamDraftRelation), []);
  const updateRelation = useCallback(
    (index: number, next: TeamRelation) =>
      setDraft((cur) => ({
        ...cur,
        relations: cur.relations.map((item, idx) => (idx === index ? next : item)),
      })),
    [],
  );
  const removeRelation = useCallback(
    (index: number) =>
      setDraft((cur) => ({ ...cur, relations: cur.relations.filter((_, idx) => idx !== index) })),
    [],
  );

  const importFromHandoff = useCallback((payload: LineupHandoffPayload): void => {
    const next = handoffPayloadToTeamState(payload);
    setDraft({
      lineupTitle: next.title,
      members: next.members,
      activeMemberId: next.members[0]?.id ?? '',
      relations: next.relations,
      excludePresets: next.excludePresets,
      extraExcludedUids: next.excludedUids,
    });
    setCachedTeam(null);
    clearCachedTeamCalculation();
    setResultOpen(false);
    setError('');
  }, []);

  const resetTeam = useCallback((): void => {
    setDraft(createInitialTeamBundle());
    setCachedTeam(null);
    clearCachedTeamCalculation();
    setResultOpen(false);
    setError('');
  }, []);

  const calculateTeam = useCallback((): void => {
    if (search.teamBusy) return;
    const souls = account.data?.souls;
    if (!souls) {
      setError('当前快照未读取御魂，请先重新读取账号。');
      return;
    }
    const request = buildTeamSearchRequest(account.data, draft);
    setError('');
    let failed = false;
    const started = search.startTeam(
      souls,
      request,
      (nextOutcome) => {
        const snapshot = buildCachedTeamCalculation(draft.lineupTitle, draft.members, nextOutcome);
        setCachedTeam(snapshot);
        writeCachedTeamCalculation(snapshot);
        setSelectedResultId(
          nextOutcome.allocation.selected[0]?.profileId ?? draft.members[0]?.id ?? '',
        );
        setResultOpen(true);
      },
      () => {
        failed = true;
        setResultOpen(false);
      },
    );
    if (started && !failed) setResultOpen(true);
  }, [account.data, draft, search]);

  const cancelTeam = useCallback((): void => {
    search.cancelTeam();
    if (!outcome) setResultOpen(false);
  }, [search, outcome]);

  return {
    ...draft,
    setLineupTitle,
    activeMember,
    setActiveMemberId,
    updateMember,
    addMember,
    removeMember,
    moveMember,
    addRelation,
    updateRelation,
    removeRelation,
    generateSpeedChain,
    setExcludePresets,
    outcome,
    cachedMembers: cachedTeam?.members ?? [],
    cachedLineupTitle: cachedTeam?.lineupTitle ?? draft.lineupTitle,
    selectedResultId,
    setSelectedResultId,
    resultOpen,
    setResultOpen,
    busy: search.teamBusy,
    progress: search.teamProgress,
    error: error || search.teamError,
    calculateTeam,
    cancelTeam,
    importFromHandoff,
    resetTeam,
  };
}
