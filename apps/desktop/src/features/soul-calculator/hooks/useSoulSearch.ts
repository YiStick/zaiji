/** @file 后台搜索生命周期；同时支持单式神精算与整队联合配装，失败或取消保留旧结果。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  forwardWorkerLogEnvelope,
  getClientCategoryLogger,
} from '../../../shared/logging/client-logger';
import type { SoulRecord } from '../../../shared/types/account-types';
import type { SearchOptions, SearchOutcome } from '../model/search-types';
import type {
  TeamSearchOutcome,
  TeamSearchProgress,
  TeamSearchRequest,
} from '../model/team-search';
import type { SearchWorkerRequest, SearchWorkerResponse } from '../model/worker-protocol';

/** 管理单人与整队计算线程。@returns 进度、状态及启动停止操作。 */
export function useSoulSearch() {
  /** 单人线程与整队线程相互独立，避免旧事件覆盖新任务。 */
  const worker = useRef<Worker | null>(null);
  const teamWorker = useRef<Worker | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ visited: number; checked: number } | null>(null);
  const [error, setError] = useState('');
  const [teamBusy, setTeamBusy] = useState(false);
  const [teamProgress, setTeamProgress] = useState<TeamSearchProgress | null>(null);
  const [teamError, setTeamError] = useState('');

  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
      teamWorker.current?.terminate();
      teamWorker.current = null;
    },
    [],
  );

  /** 停止单人搜索线程。@returns 无返回值。 */
  const cancel = useCallback((): void => {
    worker.current?.terminate();
    worker.current = null;
    setBusy(false);
    setProgress(null);
  }, []);

  /** 停止整队搜索线程。@returns 无返回值。 */
  const cancelTeam = useCallback((): void => {
    teamWorker.current?.terminate();
    teamWorker.current = null;
    setTeamBusy(false);
    setTeamProgress(null);
  }, []);

  /**
   * 启动单人搜索任务。
   * @param souls 账号御魂库存。
   * @param options 单人条件快照。
   * @param complete 完成回调。
   * @param onError 线程报错回调。
   * @returns 线程是否成功启动并派发任务。
   */
  const start = useCallback(
    (
      souls: SoulRecord[],
      options: SearchOptions,
      complete: (outcome: SearchOutcome) => void,
      onError?: () => void,
    ): boolean => {
      cancel();
      setError('');
      setBusy(true);
      try {
        const next = new Worker(new URL('../workers/search.worker.ts', import.meta.url), {
          type: 'module',
        });
        worker.current = next;
        next.onmessage = (event: MessageEvent<unknown>) => {
          if (forwardWorkerLogEnvelope(event.data)) return;
          if (worker.current !== next) return;
          const msg = event.data as SearchWorkerResponse;
          if (msg.type === 'progress') {
            setProgress(msg);
            return;
          }
          if (msg.type === 'result') {
            try {
              complete(msg.outcome);
            } finally {
              cancel();
            }
          }
        };
        next.onerror = (event) => {
          if (worker.current !== next) return;
          getClientCategoryLogger('calc').error('单人御魂搜索线程发生错误', {
            context: { reason: event?.message || 'worker_error' },
          });
          setError('计算线程发生错误，请重试；上次结果仍保留。');
          onError?.();
          cancel();
        };
        const payload: SearchWorkerRequest = { souls, options };
        next.postMessage(payload);
        return true;
      } catch (cause) {
        getClientCategoryLogger('calc').captureError(cause, '启动单人御魂搜索线程失败');
        cancel();
        setError('无法启动计算线程，请重试；上次结果仍保留。');
        onError?.();
        return false;
      }
    },
    [cancel],
  );

  /**
   * 启动整队联合配装任务。
   * @param souls 账号御魂库存。
   * @param request 整队成员与跨成员关系请求。
   * @param complete 完成回调。
   * @param onError 线程报错回调。
   * @returns 线程是否成功启动并派发任务。
   */
  const startTeam = useCallback(
    (
      souls: SoulRecord[],
      request: TeamSearchRequest,
      complete: (outcome: TeamSearchOutcome) => void,
      onError?: () => void,
    ): boolean => {
      cancelTeam();
      setTeamError('');
      setTeamBusy(true);
      try {
        const next = new Worker(new URL('../workers/search.worker.ts', import.meta.url), {
          type: 'module',
        });
        teamWorker.current = next;
        next.onmessage = (event: MessageEvent<unknown>) => {
          if (forwardWorkerLogEnvelope(event.data)) return;
          if (teamWorker.current !== next) return;
          const msg = event.data as SearchWorkerResponse;
          if (msg.type === 'team-progress') {
            setTeamProgress(msg.progress);
            return;
          }
          if (msg.type === 'team-result') {
            try {
              complete(msg.outcome);
            } finally {
              cancelTeam();
            }
          }
        };
        next.onerror = (event) => {
          if (teamWorker.current !== next) return;
          getClientCategoryLogger('calc').error('整队御魂搜索线程发生错误', {
            context: { reason: event?.message || 'worker_error' },
          });
          setTeamError('整队计算线程发生错误，请重试。');
          onError?.();
          cancelTeam();
        };
        const payload: SearchWorkerRequest = { type: 'team-search', souls, request };
        next.postMessage(payload);
        return true;
      } catch (cause) {
        getClientCategoryLogger('calc').captureError(cause, '启动整队御魂搜索线程失败');
        cancelTeam();
        setTeamError('无法启动整队计算线程，请重试。');
        onError?.();
        return false;
      }
    },
    [cancelTeam],
  );

  return {
    busy,
    progress,
    error,
    setError,
    start,
    cancel,
    teamBusy,
    teamProgress,
    teamError,
    setTeamError,
    startTeam,
    cancelTeam,
  };
}
