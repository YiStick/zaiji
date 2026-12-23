/** @file 从设置向透明桌宠发送一次动作请求，并严格校验角色及片段编号。 */
import { emitTo, listen } from '@tauri-apps/api/event';
import type { PetCharacterId } from '../model/pet-catalog';
import { isPetPerformance, type PetPerformanceId } from '../model/pet-performances';
import { isPetDesktop } from './pet-bridge';

/** 原生窗口与网页预览共用的动作事件。 */
const performanceEvent = 'desktop-pet-performance';

/** 发送一次动作请求，不改变桌宠形象或开关。@param character 目标角色。@param action 已提供的动作。@returns 发送任务。 */
export async function requestPetPerformance(
  character: PetCharacterId,
  action: PetPerformanceId,
): Promise<void> {
  if (!isPetPerformance(character, action)) throw new Error('当前形象不支持此动作');
  /** payload 不包含路径、脚本或账号资料。 */
  const payload = { character, action };
  if (isPetDesktop()) await emitTo('desktop-pet', performanceEvent, payload);
  else window.dispatchEvent(new CustomEvent(performanceEvent, { detail: payload }));
}

/** 订阅属于当前角色的已验证动作请求。@param character 当前角色。@param play 播放回调。@returns 取消订阅方法。 */
export async function watchPetPerformance(
  character: PetCharacterId,
  play: (action: PetPerformanceId) => void,
): Promise<() => void> {
  /** 校验跨窗口数据，避免过期角色事件触发新形象。@param value 未知事件负载。@returns 无返回值。 */
  function receive(value: unknown): void {
    if (!value || typeof value !== 'object' || !('character' in value) || !('action' in value))
      return;
    if (value.character === character && isPetPerformance(character, value.action))
      play(value.action);
  }
  if (isPetDesktop()) return listen<unknown>(performanceEvent, (event) => receive(event.payload));
  /** 接收页面内预览请求。@param event 浏览器事件。@returns 无返回值。 */
  function onEvent(event: Event): void {
    if (event instanceof CustomEvent) receive(event.detail);
  }
  window.addEventListener(performanceEvent, onEvent);
  return () => window.removeEventListener(performanceEvent, onEvent);
}
