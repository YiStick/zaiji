/** @file 校验原生启动收尾结果，只保存可信最终几何及分阶段数值，不保留未知外部字段。 */
import { parseMovementTiming, type MovementTiming } from './startup-diagnostics';
import type { Geometry } from './layout-types';
import { isWindowGeometry } from './window-frames';

/** 以同一原生命令为起点的耗时与实际处理数量，单位毫秒。 */
export interface StartupLayoutTiming {
  /** 工作线程排队、批量找窗、完整引擎及原生总耗时。 */ worker_queue_ms: number;
  resolve_ms: number;
  operation_ms: number;
  total_ms: number;
  /** 准备测量、纯布局、位置处理、最终复核时间。 */ measure_ms: number;
  plan_ms: number;
  move_ms: number;
  verify_ms: number;
  /** 需要位置处理、已在目标而跳过的窗口数量。 */ moved: number;
  unchanged: number;
  /** 移窗内部诊断与物理完成事实分开。 */ position?: MovementTiming;
  positionStatus?: 'valid' | 'missing' | 'invalid';
  /** 前端单次往返毫秒，独立时钟内测量，不能与原生绝对时刻相减。 */ roundtrip_ms?: number;
}

/** 校验有限非负毫秒。@param item 未信任字段容器。@param key 当前阶段。@returns 原始数值。 */
function milliseconds(item: Record<string, unknown>, key: string): number {
  /** value保留原始类型，禁止字符串或未知字段自动转换成有效耗时。 */
  const value = item[key];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    throw new Error('启动排列计时无效。');
  return value;
}

/** 校验整次原生收尾；未知和部分结果不能成为成功。
 * @param value 未知IPC返回值。
 * @param ids 当前完整配置标识，只接受这些窗口的最终几何。
 * @returns 经过校验的完成数量、几何和有界数值诊断。
 */
export function parseStartupLayout(value: unknown, ids: string[]) {
  if (typeof value !== 'object' || value === null) throw new Error('启动排列结果无效。');
  /** item和engine在验证前均保持未知字段，不接受泛型断言替代校验。 */
  const item = value as Record<string, unknown>;
  if (typeof item.engine !== 'object' || item.engine === null)
    throw new Error('启动排列协议无效。');
  const engine = item.engine as Record<string, unknown>;
  if (
    !Number.isInteger(engine.count) ||
    Number(engine.count) < 1 ||
    Number(engine.count) > Math.min(50, ids.length) ||
    !Array.isArray(engine.geometries) ||
    engine.geometries.length !== engine.count ||
    !engine.geometries.every(isWindowGeometry) ||
    typeof engine.timing !== 'object' ||
    engine.timing === null
  )
    throw new Error('启动排列数量或几何无效。');
  /** geometries已逐条验证，再检查所属配置、唯一性和新版必需的显示器标识。 */
  const geometries = engine.geometries as Geometry[];
  if (
    new Set(geometries.map((geometry) => geometry.id)).size !== geometries.length ||
    geometries.some(
      (geometry) =>
        !ids.includes(geometry.id) ||
        typeof geometry.monitor_id !== 'string' ||
        !geometry.monitor_id,
    )
  )
    throw new Error('启动排列窗口不一致。');
  /** raw是阶段与操作数，timing仅提取允许字段，不携带其他外部内容。 */
  const raw = engine.timing as Record<string, unknown>;
  if (
    !Number.isInteger(raw.moved) ||
    Number(raw.moved) < 0 ||
    !Number.isInteger(raw.unchanged) ||
    Number(raw.unchanged) < 0 ||
    Number(raw.moved) + Number(raw.unchanged) !== engine.count
  )
    throw new Error('启动排列操作计数无效。');
  const timing: StartupLayoutTiming = {
    worker_queue_ms: milliseconds(item, 'worker_queue_ms'),
    resolve_ms: milliseconds(item, 'resolve_ms'),
    operation_ms: milliseconds(item, 'operation_ms'),
    total_ms: milliseconds(item, 'total_ms'),
    measure_ms: milliseconds(raw, 'measure_ms'),
    plan_ms: milliseconds(raw, 'plan_ms'),
    move_ms: milliseconds(raw, 'move_ms'),
    verify_ms: milliseconds(raw, 'verify_ms'),
    position: parseMovementTiming(raw.position),
    positionStatus:
      raw.position === undefined
        ? 'missing'
        : parseMovementTiming(raw.position)
          ? 'valid'
          : 'invalid',
    moved: Number(raw.moved),
    unchanged: Number(raw.unchanged),
  };
  if (
    timing.worker_queue_ms + timing.resolve_ms + timing.operation_ms > timing.total_ms + 1 ||
    timing.measure_ms + timing.plan_ms + timing.move_ms + timing.verify_ms > timing.operation_ms + 1
  )
    throw new Error('启动排列阶段计时矛盾。');
  return { count: Number(engine.count), geometries, timing };
}
