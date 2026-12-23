/** @file 编排单角色原地读取流程：打开自动检测、唯一命中即刻单读、多窗人工点选与重试。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AccountSnapshot, GameClient } from '../../../shared/types/account-types';
import type { SingleRoleReadStage } from '../model/single-role-progress';
import { buildSingleRoleProgress } from '../model/single-role-progress';
import type { ManagedRoleBinding, SingleRoleMatchReason } from '../model/single-role-target';
import { resolveSingleRoleTarget } from '../model/single-role-target';
import type { AccountReadState } from '../overview';

/** 单角色原地读取弹框消费的最小账号控制器切片。 */
export type SingleRoleReadAccount = Pick<
  AccountReadState,
  | 'data'
  | 'activePid'
  | 'snapshots'
  | 'clients'
  | 'status'
  | 'progress'
  | 'error'
  | 'task'
  | 'busy'
  | 'readMode'
  | 'scan'
  | 'read'
>;

/** useSingleRoleRead 的入参契约。 */
export interface UseSingleRoleReadOptions {
  /** 应用共享的账号读取状态与原生操作。 */
  readonly account: SingleRoleReadAccount;
  /** 可选的多开账号绑定列表，用于辅助匹配托管窗口。 */
  readonly managedBindings?: readonly ManagedRoleBinding[];
}

/** 内部异步收尾标记，用于在原生任务状态提交后安全决策下一步。 */
type PendingPhase = 'none' | 'resolve-scan' | 'resolve-read';

/**
 * 编排单角色原地读取流程：挂载自动检测，命中唯一进程即刻单读，不离开当前页面。
 * @param options 共享账号状态与可选多开绑定。
 * @returns 当前阶段、目标信息、候选窗口、进度摘要及重试/点选操作。
 */
export function useSingleRoleRead({ account, managedBindings = [] }: UseSingleRoleReadOptions) {
  /** initialTarget 固定打开弹框时顶部选中的角色，防止读取完成后重试错失原目标。 */
  const [initialTarget] = useState<{
    readonly snapshot: AccountSnapshot | null;
    readonly activePid: number | null;
  }>(() => ({ snapshot: account.data, activePid: account.activePid }));
  /** stage 记录当前弹框阶段；targetPid 与 matchReason 记录本轮选中的单个进程及命中依据。 */
  const [stage, setStage] = useState<SingleRoleReadStage>('scanning');
  const [targetPid, setTargetPid] = useState<number | null>(null);
  const [matchReason, setMatchReason] = useState<SingleRoleMatchReason | null>(null);
  const [pendingPhase, setPendingPhase] = useState<PendingPhase>('none');
  /** mountedRef 与 operationIdRef 防止卸载或新操作覆盖迟到异步结果。 */
  const mountedRef = useRef(true);
  const operationIdRef = useRef(0);
  /** scanRef 与 readRef 持有最新回调引用，确保挂载自动检测只执行一次。 */
  const scanRef = useRef(account.scan);
  const readRef = useRef(account.read);

  /** 在副作用阶段同步最新回调引用，保持渲染函数纯净。 */
  useEffect(() => {
    scanRef.current = account.scan;
    readRef.current = account.read;
  }, [account.scan, account.read]);

  /** 对单个进程发起原生读取，结束后交由状态同步阶段判断成功、部分成功或失败。 */
  const startRead = useCallback((pid: number, reason: SingleRoleMatchReason): void => {
    const runId = ++operationIdRef.current;
    setTargetPid(pid);
    setMatchReason(reason);
    setStage('reading');
    setPendingPhase('none');
    void readRef.current([pid]).finally(() => {
      if (mountedRef.current && operationIdRef.current === runId) {
        setPendingPhase('resolve-read');
      }
    });
  }, []);

  /** 刷新运行中的游戏窗口，结束后按规则尝试唯一定位目标角色。 */
  const startScan = useCallback((): void => {
    const runId = ++operationIdRef.current;
    setTargetPid(null);
    setMatchReason(null);
    setStage('scanning');
    setPendingPhase('none');
    void scanRef.current().finally(() => {
      if (mountedRef.current && operationIdRef.current === runId) {
        setPendingPhase('resolve-scan');
      }
    });
  }, []);

  /** 弹框挂载即自动检测运行中的游戏窗口，卸载时作废未完成回调。 */
  useEffect(() => {
    mountedRef.current = true;
    startScan();
    return () => {
      mountedRef.current = false;
      operationIdRef.current += 1;
    };
  }, [startScan]);

  /** 本轮检测落定后，根据最新进程清单决定空态、唯一自动单读或人工选择。 */
  useEffect(() => {
    if (pendingPhase !== 'resolve-scan' || account.busy) return;
    setPendingPhase('none');
    if (account.error) {
      setStage('scan-error');
      return;
    }
    const resolution = resolveSingleRoleTarget({
      clients: account.clients ?? [],
      targetSnapshot: initialTarget.snapshot,
      activePid: initialTarget.activePid,
      snapshots: account.snapshots,
      managedBindings,
    });
    if (resolution.kind === 'empty') {
      setStage('empty');
      return;
    }
    if (resolution.kind === 'ambiguous') {
      setStage('ambiguous');
      return;
    }
    startRead(resolution.client.pid, resolution.reason);
  }, [
    pendingPhase,
    account.busy,
    account.error,
    account.clients,
    account.snapshots,
    initialTarget,
    managedBindings,
    startRead,
  ]);

  /** 本轮单进程读取落定后，汇总成功、部分成功或失败状态。 */
  useEffect(() => {
    if (pendingPhase !== 'resolve-read' || account.busy) return;
    setPendingPhase('none');
    const pidStatus = targetPid != null ? account.status[targetPid] : undefined;
    if (pidStatus?.state === 'success') {
      setStage('success');
      return;
    }
    if (pidStatus?.state === 'partial') {
      setStage('partial');
      return;
    }
    setStage('failed');
  }, [pendingPhase, account.busy, account.status, targetPid]);

  /** 多窗口场景下用户点选指定窗口，立即只针对该 PID 启动单读。 */
  function selectClient(pid: number): void {
    if (account.busy) return;
    startRead(pid, 'manual');
  }

  /** 读取失败或完成后重新读取：已有目标 PID 直接重读该窗口，否则重新检测。 */
  function retry(): void {
    if (account.busy) return;
    if (targetPid != null) {
      startRead(targetPid, matchReason ?? 'manual');
      return;
    }
    startScan();
  }

  /** isBusy 锁定弹框关闭；candidates 与 targetClient 派生当前窗口展示信息。 */
  const isBusy = account.busy || stage === 'scanning' || stage === 'reading';
  const candidates: readonly GameClient[] = account.clients ?? [];
  const targetClient =
    targetPid != null ? (candidates.find((item) => item.pid === targetPid) ?? null) : null;
  /** displaySnapshot 成功读取后优先展示最新快照，否则保持打开时的目标快照。 */
  const displaySnapshot =
    (stage === 'success' || stage === 'partial') && targetPid != null
      ? (account.snapshots[targetPid] ?? account.data ?? initialTarget.snapshot)
      : initialTarget.snapshot;
  /** errorMessage 提取本轮最具体的失败原因；progressModel 生成进度条摘要。 */
  const pidError = targetPid != null ? account.status[targetPid]?.error : undefined;
  const errorMessage = pidError || account.error || '未能完成该角色的数据读取，请重试。';
  const progressModel = buildSingleRoleProgress(stage, targetPid, account.progress?.currentPid);

  return {
    stage,
    isBusy,
    targetPid,
    targetClient,
    matchReason,
    candidates,
    displaySnapshot,
    errorMessage,
    progressModel,
    rescan: startScan,
    selectClient,
    retry,
  };
}
