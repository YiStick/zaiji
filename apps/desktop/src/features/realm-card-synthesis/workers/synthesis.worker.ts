/** @file 在后台计算结界卡模拟，避免在切换偏好或较大库存时阻塞界面。 */
import type { SynthesisSimulationRequest } from '../model/simulation-types';
import { simulateSynthesis } from '../model/synthesis-simulation';

/** 一个线程只处理一次输入，关闭和过期响应由页面管理。@param event 当前角色的汇总库存和偏好。@returns 无返回值。 */
self.onmessage = (event: MessageEvent<SynthesisSimulationRequest>) => {
  self.postMessage(simulateSynthesis(event.data));
};
