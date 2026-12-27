/** @file 管理整队联合配装状态、跨成员关系、阵容配置导入、按账号/签名隔离的结果缓存与 Web Worker 求解。 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AccountReadState } from '../../account-read/overview';
import type { LineupHandoffPayload } from '../model/lineup-handoff';
import {
  buildCachedTeamCalculation,
  resolveTeamAccountIdentity,
  teamCalculationSignature,
  type CachedTeamCalculation,
} from '../model/team-result-cache';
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

/** 管理整队联合配装工作台的完整交互、按账号隔离的结果缓存与异步求解。@param account 当前账号快照状态。 */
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

  const accountIdentity = useMemo(() => resolveTeamAccountIdentity(account.data), [account.data]);
  const currentRequest = useMemo(
    () => buildTeamSearchRequest(account.data, draft),
    [account.data, draft],
  );
  const currentSignature = useMemo(
    () => teamCalculationSignature(account.data, currentRequest, draft.lineupTitle),
    [account.data, currentRequest, draft.lineupTitle],
  );

  /** 仅当已选定账号且缓存归属当前激活账号时才暴露历史结果，杜绝切号串号或空账号态误露旧缓存。 */
  const accountScopedCache = useMemo(() => {
    if (!cachedTeam || !account.data) return null;
    return cachedTeam.accountKey != null && cachedTeam.accountKey === accountIdentity.accountKey
      ? cachedTeam
      : null;
  }, [account.data, accountIdentity.accountKey, cachedTeam]);

  const outcome: TeamSearchOutcome | null = accountScopedCache?.outcome ?? null;
  const changed = Boolean(
    accountScopedCache &&
    (!accountScopedCache.signature || accountScopedCache.signature !== currentSignature),
  );
  const liveOutcome: TeamSearchOutcome | null = accountScopedCache && !changed ? outcome : null;

  const prevAccountKeyRef = useRef<string | null>(accountIdentity.accountKey);
  useEffect(() => {
    runSeqRef.current += 1;
    cancelTeamWorker();
    setError('');
    setTeamError('');
    setNeedsRead(false);
    if (prevAccountKeyRef.current !== accountIdentity.accountKey) {
      prevAccountKeyRef.current = accountIdentity.accountKey;
      setResultOpen(false);
    }
  }, [account.data, accountIdentity.accountKey, cancelTeamWorker, setTeamError]);

  const activeMember = useMemo(
    () =>
      draft.members.find((item) => item.id === draft.activeMemberId) ?? draft.members[0] ?? null,
    [draft.members, draft.activeMemberId],
  );
  const actions = useTeamDraftActions(setDraft);
  const clearTeamState = useCallback(
    (nextDraft: TeamDraftBundle): void => {
      runSeqRef.current += 1;
      cancelTeamWorker();
      setTeamError('');
      setNeedsRead(false);
      setDraft(nextDraft);
      setCachedTeam(null);
      clearCachedTeamCalculation();
      setResultOpen(false);
      setError('');
    },
    [cancelTeamWorker, setTeamError],
  );

  const importFromHandoff = useCallback(
    (payload: LineupHandoffPayload): void => {
      const next = handoffPayloadToTeamState(payload);
      clearTeamState({
        lineupTitle: next.title,
        members: next.members,
        activeMemberId: next.members[0]?.id ?? '',
        relations: next.relations,
        excludePresets: next.excludePresets,
        extraExcludedUids: next.excludedUids,
      });
    },
    [clearTeamState],
  );

  const resetTeam = useCallback(() => clearTeamState(createInitialTeamBundle()), [clearTeamState]);

  const calculateTeam = useCallback((): void => {
    if (search.teamBusy || panelLoading) return;
    setNeedsRead(false);
    setTeamError('');
    const fail = (msg: string, needRead = true): void => {
      setNeedsRead(needRead);
      setError(msg);
    };
    const soulsError = account.data?.errors?.souls?.trim();
    if (soulsError) return fail(`当前快照御魂读取失败（${soulsError}），请先重新读取账号。`);
    const souls = account.data?.souls;
    if (!souls) return fail('当前快照未读取御魂，请先重新读取账号。');
    const check = precheckTeamMembers(souls, draft, currentRequest);
    if (check) return fail(check.error, check.needsRead);
    const seq = ++runSeqRef.current;
    const { lineupTitle: titleSnap, members: membersSnap } = draft;
    const meta = { ...accountIdentity, signature: currentSignature };
    setError('');
    let failed = false;
    const started = search.startTeam(
      souls,
      currentRequest,
      (nextOutcome) => {
        if (seq !== runSeqRef.current) return;
        const snap = buildCachedTeamCalculation(titleSnap, membersSnap, nextOutcome, meta);
        setCachedTeam(snap);
        writeCachedTeamCalculation(snap);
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
  }, [
    account.data,
    accountIdentity,
    currentRequest,
    currentSignature,
    draft,
    panelLoading,
    search,
    setTeamError,
  ]);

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
    liveOutcome,
    changed,
    cachedMembers: accountScopedCache?.members ?? [],
    cachedLineupTitle: accountScopedCache?.lineupTitle ?? draft.lineupTitle,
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
