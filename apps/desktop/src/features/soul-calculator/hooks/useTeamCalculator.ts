/** @file 管理整队联合配装状态、跨成员关系、阵容配置导入、结果持久化缓存与 Web Worker 求解。 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AccountReadState } from '../../account-read/overview';
import type { LineupHandoffPayload } from '../model/lineup-handoff';
import { buildCachedTeamCalculation, type CachedTeamCalculation } from '../model/team-result-cache';
import type { TeamSearchOutcome } from '../model/team-search';
import {
  clearCachedTeamCalculation,
  readCachedTeamCalculation,
  writeCachedTeamCalculation,
} from '../services/team-result-cache-store';
import { handoffPayloadToTeamState } from './handoff-mapping';
import {
  buildTeamSearchRequest,
  createInitialTeamBundle,
  useTeamDraftActions,
  type TeamDraftBundle,
} from './team-draft-ops';
import { useSoulSearch } from './useSoulSearch';
import { precheckTeamMembers, useTeamMemberPanels } from './useTeamMemberPanels';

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
  const [needsRead, setNeedsRead] = useState(false);
  const runSeqRef = useRef(0);
  const search = useSoulSearch();
  const { cancelTeam: cancelTeamWorker, setTeamError } = search;
  const panelLoading = useTeamMemberPanels(draft.members, setDraft);
  const outcome: TeamSearchOutcome | null = cachedTeam?.outcome ?? null;

  useEffect(() => {
    runSeqRef.current += 1;
    cancelTeamWorker();
    setError('');
    setTeamError('');
    setNeedsRead(false);
  }, [account.data, cancelTeamWorker, setTeamError]);

  const activeMember = useMemo(
    () =>
      draft.members.find((item) => item.id === draft.activeMemberId) ?? draft.members[0] ?? null,
    [draft.members, draft.activeMemberId],
  );
  const actions = useTeamDraftActions(setDraft);
  const abortActiveTeam = useCallback((): void => {
    runSeqRef.current += 1;
    cancelTeamWorker();
    setTeamError('');
    setNeedsRead(false);
  }, [cancelTeamWorker, setTeamError]);

  const importFromHandoff = useCallback(
    (payload: LineupHandoffPayload): void => {
      abortActiveTeam();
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
    },
    [abortActiveTeam],
  );

  const resetTeam = useCallback((): void => {
    abortActiveTeam();
    setDraft(createInitialTeamBundle());
    setCachedTeam(null);
    clearCachedTeamCalculation();
    setResultOpen(false);
    setError('');
  }, [abortActiveTeam]);

  const calculateTeam = useCallback((): void => {
    if (search.teamBusy || panelLoading) return;
    setNeedsRead(false);
    setTeamError('');
    const souls = account.data?.souls;
    if (!souls) {
      setError('当前快照未读取御魂，请先重新读取账号。');
      return;
    }
    const request = buildTeamSearchRequest(account.data, draft);
    const check = precheckTeamMembers(souls, draft, request);
    if (check) {
      setNeedsRead(check.needsRead);
      setError(check.error);
      return;
    }
    const seq = ++runSeqRef.current;
    const titleSnap = draft.lineupTitle;
    const membersSnap = draft.members;
    setError('');
    let failed = false;
    const started = search.startTeam(
      souls,
      request,
      (nextOutcome) => {
        if (seq !== runSeqRef.current) return;
        const snapshot = buildCachedTeamCalculation(titleSnap, membersSnap, nextOutcome);
        setCachedTeam(snapshot);
        writeCachedTeamCalculation(snapshot);
        setSelectedResultId(
          nextOutcome.allocation.selected[0]?.profileId ?? membersSnap[0]?.id ?? '',
        );
        setResultOpen(true);
      },
      () => {
        if (seq !== runSeqRef.current) return;
        failed = true;
        setResultOpen(false);
      },
    );
    if (started && !failed) setResultOpen(true);
  }, [account.data, draft, panelLoading, search, setTeamError]);

  const cancelTeam = useCallback((): void => {
    runSeqRef.current += 1;
    cancelTeamWorker();
    if (!outcome) setResultOpen(false);
  }, [cancelTeamWorker, outcome]);

  return {
    ...draft,
    ...actions,
    activeMember,
    outcome,
    cachedMembers: cachedTeam?.members ?? [],
    cachedLineupTitle: cachedTeam?.lineupTitle ?? draft.lineupTitle,
    selectedResultId,
    setSelectedResultId,
    resultOpen,
    setResultOpen,
    busy: search.teamBusy,
    panelLoading,
    needsRead,
    progress: search.teamProgress,
    error: error || search.teamError,
    calculateTeam,
    cancelTeam,
    importFromHandoff,
    resetTeam,
  };
}
