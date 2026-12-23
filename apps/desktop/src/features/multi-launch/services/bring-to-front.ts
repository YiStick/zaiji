/** @file 统一执行游戏窗口一键前置原生调用、结果校验与提示文案格式化。 */
import { invoke } from '@tauri-apps/api/core';
import { getClientCategoryLogger } from '../../../shared/logging/client-logger';
import type { MultiPreset } from '../model/preset-types';
import type { PresetActionContext } from './preset-actions';

/** 原生 `bring_instances_to_front` 命令返回的前置统计结果。 */
export interface BringToFrontResult {
  /** 本次成功前置的运行窗口数量。 */
  readonly brought: number;
  /** 本次从最小化状态恢复的窗口数量。 */
  readonly restored: number;
  /** 未找到存活可见原生窗口的标识数量。 */
  readonly missing: number;
}

/** 批量前置窗口标识所需的反馈与忙碌状态回调。 */
export interface BatchBringToFrontCallbacks {
  /** 更新页面忙碌状态标记。 */
  readonly setBusy: (busy: string) => void;
  /** 更新页面内联错误文案。 */
  readonly setError: (error: string) => void;
  /** 更新右上角短时操作提示文案。 */
  readonly setMessage: (message: string, persistent?: boolean) => void;
}

/** 空前置结果常量，供无运行窗口提前返回时复用。 */
const EMPTY_RESULT: BringToFrontResult = { brought: 0, restored: 0, missing: 0 };

/** 校验非负安全整数计数。
 * @param value 未知字段值。
 * @returns 合法返回整数，否则返回空值。
 */
function readNonNegativeInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/** 运行时校验原生窗口前置返回值，阻止异常结构继续透传。
 * @param value 原生 IPC 返回的未知载荷。
 * @returns 经过类型收窄的前置统计结果。
 */
function parseBringToFrontResult(value: unknown): BringToFrontResult {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('原生前置结果格式无效。');
  }
  /** record 将校验后的对象按键值读取，避免不安全类型断言。 */
  const record = value as Record<string, unknown>;
  /** brought、restored、missing 分别为成功前置、恢复最小化与缺失窗口数量。 */
  const brought = readNonNegativeInt(record.brought);
  const restored = readNonNegativeInt(record.restored);
  const missing = readNonNegativeInt(record.missing);
  if (brought === null || restored === null || missing === null) {
    throw new Error('原生前置结果缺少有效计数字段。');
  }
  return { brought, restored, missing };
}

/** 对输入窗口标识去重并过滤空白，保持原有顺序。
 * @param ids 待前置窗口标识列表。
 * @returns 去重后的有效窗口标识数组。
 */
function normalizeInstanceIds(ids: readonly string[]): string[] {
  /** seen 记录已收录标识；normalized 保存有序结果。 */
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const rawId of ids) {
    /** trimmed 去除首尾空白，避免无效空标识进入原生调用。 */
    const trimmed = rawId.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    normalized.push(trimmed);
  }
  return normalized;
}

/** 调用原生命令将指定游戏窗口组提到前台并按需恢复最小化窗口。
 * @param ids 待前置的窗口标识列表，按期望从前到后的顺序排列。
 * @returns 前置、恢复与缺失窗口统计。
 */
export async function bringInstancesToFront(ids: readonly string[]): Promise<BringToFrontResult> {
  /** normalized 为去重后的有效窗口标识；为空时直接跳过 IPC。 */
  const normalized = normalizeInstanceIds(ids);
  if (normalized.length === 0) return EMPTY_RESULT;
  /** raw 为原生层返回的未校验结果。 */
  const raw: unknown = await invoke('bring_instances_to_front', { ids: normalized });
  return parseBringToFrontResult(raw);
}

/** 将窗口前置统计格式化为面向用户的统一中文提示文案。
 * @param result 原生返回的前置统计结果。
 * @param label 可选方案名称，传入时展示「方案名」上下文。
 * @returns 可直接用于右上角提示或桌宠气泡的中文文案。
 */
export function formatBringToFrontMessage(result: BringToFrontResult, label?: string): string {
  /** prefix 在传入方案名时附带中文引号标识。 */
  const quoted = label ? `「${label}」` : '';
  if (result.brought === 0) {
    return quoted ? `${quoted}当前没有可前置的运行窗口。` : '当前没有可前置的运行窗口。';
  }
  if (result.restored > 0) {
    return quoted
      ? `已前置${quoted}的 ${result.brought} 个窗口（含恢复 ${result.restored} 个最小化窗口）。`
      : `已前置 ${result.brought} 个窗口（含恢复 ${result.restored} 个最小化窗口）。`;
  }
  return quoted
    ? `已前置${quoted}的 ${result.brought} 个窗口。`
    : `已前置 ${result.brought} 个窗口。`;
}

/** 按指定方案前置其中已勾选且正在运行的窗口，并将结果写入反馈通道。
 * @param preset 目标多开方案。
 * @param ctx 共享运行态与提示回调上下文。
 * @returns 前置执行任务。
 */
export async function executePresetBringToFront(
  preset: MultiPreset,
  ctx: PresetActionContext,
): Promise<void> {
  /** runningIds 收集当前方案内勾选且已知运行中的窗口标识。 */
  const runningIds = preset.profiles
    .filter((profile) => profile.selected && ctx.states[profile.id]?.running)
    .map((profile) => profile.id);
  if (runningIds.length === 0) {
    ctx.setMessage(formatBringToFrontMessage(EMPTY_RESULT, preset.name));
    return;
  }
  try {
    /** result 记录本次原生前置与最小化恢复数量。 */
    const result = await bringInstancesToFront(runningIds);
    ctx.setMessage(formatBringToFrontMessage(result, preset.name));
  } catch (reason) {
    getClientCategoryLogger('multi').captureError(reason, '按方案前置多开窗口失败', {
      count: runningIds.length,
    });
    ctx.setError(`前置窗口失败：${String(reason)}`);
  }
}

/** 在多开窗口页按勾选运行窗口标识执行一键前置，统一维护忙碌态与右上角提示。
 * @param ids 已勾选且运行中的窗口标识列表。
 * @param callbacks 页面忙碌态、错误与操作提示回调。
 * @returns 批量前置任务。
 */
export async function executeIdsBringToFront(
  ids: readonly string[],
  callbacks: BatchBringToFrontCallbacks,
): Promise<void> {
  /** normalized 为有效待前置窗口标识；为空时直接给出提示。 */
  const normalized = normalizeInstanceIds(ids);
  if (normalized.length === 0) {
    callbacks.setMessage(formatBringToFrontMessage(EMPTY_RESULT));
    return;
  }
  callbacks.setBusy('front');
  callbacks.setError('');
  callbacks.setMessage('');
  try {
    /** result 记录本次原生前置统计。 */
    const result = await bringInstancesToFront(normalized);
    callbacks.setMessage(formatBringToFrontMessage(result));
  } catch (reason) {
    getClientCategoryLogger('multi').captureError(reason, '批量前置多开窗口失败', {
      count: normalized.length,
    });
    callbacks.setError(`前置窗口失败：${String(reason)}`);
  } finally {
    callbacks.setBusy('');
  }
}
