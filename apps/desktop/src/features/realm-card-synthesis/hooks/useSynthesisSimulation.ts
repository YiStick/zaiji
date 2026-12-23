/** @file 管理模拟线程的生命周期，将结果绑定到提交时的角色库存与偏好。 */
import { useEffect, useState } from 'react';
import type { SynthesisSimulation, SynthesisSimulationRequest } from '../model/simulation-types';
import { estimateSynthesis } from '../model/synthesis-simulation';

/** 已完成的推算与产生结果的输入。 */
interface CompletedSimulation {
  /** 输入变化后，旧范围不再显示。 */
  readonly request: SynthesisSimulationRequest;
  /** 可达范围或已明确标识的保守估算。 */
  readonly result: SynthesisSimulation;
}

/** 异步推算当前范围。@param request 当前模拟输入；为空时不运行。@returns 本轮结果，未完成时为空。 */
export function useSynthesisSimulation(
  request: SynthesisSimulationRequest | null,
): SynthesisSimulation | null {
  /** completed 仅用来展示与当前请求相符的已完成结果。 */
  const [completed, setCompleted] = useState<CompletedSimulation | null>(null);

  useEffect(() => {
    if (!request || completed?.request === request) return undefined;
    /** 停止后不得写入状态，切换角色或偏好时也会终止旧线程。 */
    let active = true;
    let worker: Worker | undefined;

    /** 提交一次结果。@param result 精确模拟或保守估算。@returns 无返回值。 */
    function finish(result: SynthesisSimulation): void {
      if (active && request) setCompleted({ request, result });
      worker?.terminate();
      worker = undefined;
    }

    /** 线程启动或加载失败时也能继续查首手及外界。@returns 无返回值。 */
    function settleEstimate(): void {
      if (active && request) finish(estimateSynthesis(request));
    }

    try {
      worker = new Worker(new URL('../workers/synthesis.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (event: MessageEvent<SynthesisSimulation>) => finish(event.data);
      worker.onerror = settleEstimate;
      worker.postMessage(request);
    } catch {
      settleEstimate();
    }

    return () => {
      active = false;
      worker?.terminate();
    };
  }, [request, completed]);

  return completed?.request === request ? completed.result : null;
}
