/** @file 校验位置与尺寸各自的确认结果和失败快照，只保留固定原因码、尺寸与相对误差。 */

/** 单个移动对象最后一次真实采样，系统错误未知时为空。 */
interface PositionSample {
  /** 客户区、可见尺寸及相对目标的位置/尺寸误差。 */ client: [number, number];
  visible_size: [number, number];
  visible_delta: [number, number];
  outer_delta: [number, number];
  size_delta: [number, number];
  /** 仅由失败的Windows API产生，不读取无关LastError。 */ os_error: number | null;
}
/** 原生初始化阶段的独立物理判定，不能代替最终排列结果。 */
export interface StartupVerification {
  /** 已完成或失败的固定阶段，以及最后客户区。 */ stage: string;
  sizeConfirmed: boolean;
  positionConfirmed: boolean;
  lastClient: [number, number] | null;
  /** 实验确认预算与回退原因；未通过时used_ms为空。 */ confirmation: {
    requested_ms: number;
    used_ms: number | null;
    fallback: string | null;
  } | null;
  /** 失败按阶段归属，不保存原始错误文字或身份信息。 */ positionFailure: {
    code: string;
    samples: PositionSample[];
  } | null;
}
/** 已知原生阶段和回退原因，未知字符串禁止落入计时历史。 */
const stages = [
  'initial',
  'placement-prepare',
  'size-confirmation',
  'position-confirmation',
  'final-geometry',
  'position-fallback',
  'complete',
];
const fallbacks = [
  'ineligible',
  'initial-size-mismatch',
  'size-changed',
  'resize-requested',
  'position-unconfirmed',
  'non-adaptive',
];
const failures = ['position-prepare', 'position-submit', 'position-observe', 'position-timeout'];

/** 校验普通对象。@param value 桥接未知值。@returns 字段容器，失败抛错。 */
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('确认诊断无效');
  return value as Record<string, unknown>;
}
/** 校验数值对。@param value 原生像素。@param signed 是否允许负误差。@returns 独立数值对。 */
function pair(value: unknown, signed = false): [number, number] {
  if (
    !Array.isArray(value) ||
    value.length !== 2 ||
    !value.every(
      (x: unknown) =>
        Number.isSafeInteger(x) && Number(x) >= (signed ? -100000 : 0) && Number(x) <= 100000,
    )
  )
    throw new Error('确认像素无效');
  return [Number(value[0]), Number(value[1])];
}
/** 校验固定名称。@param value 未知文字。@param allowed 白名单。@returns 白名单名称。 */
function name(value: unknown, allowed: string[]): string {
  if (typeof value !== 'string' || !allowed.includes(value)) throw new Error('确认阶段无效');
  return value;
}
/** 校验位置样本。@param value 原生快照。@returns 剔除未知字段的样本。 */
function sample(value: unknown): PositionSample {
  /** item仅从数值白名单提取，不能复制原生对象。 */
  const item = object(value);
  if (
    item.os_error !== null &&
    (!Number.isSafeInteger(item.os_error) ||
      Number(item.os_error) < 0 ||
      Number(item.os_error) > 0xffffffff)
  )
    throw new Error('系统错误码无效');
  return {
    client: pair(item.client),
    visible_size: pair(item.visible_size),
    visible_delta: pair(item.visible_delta, true),
    outer_delta: pair(item.outer_delta, true),
    size_delta: pair(item.size_delta, true),
    os_error: item.os_error === null ? null : Number(item.os_error),
  };
}
/** 提取新增确认诊断；旧记录没有stage时保留缺失。@param value 原生位置轨迹。@returns 安全诊断或空值。 */
export function parseStartupVerification(value: unknown): StartupVerification | undefined {
  if (!value || typeof value !== 'object' || !('stage' in value)) return undefined;
  /** item/confirmation/failure独立校验，字段缺失不伪造为成功。 */
  const item = object(value);
  if (typeof item.size_confirmed !== 'boolean' || typeof item.position_confirmed !== 'boolean')
    throw new Error('确认状态无效');
  const confirmation = item.confirmation === null ? null : object(item.confirmation);
  if (
    confirmation &&
    (![600, 750].includes(Number(confirmation.requested_ms)) ||
      typeof confirmation.requested_ms !== 'number' ||
      (confirmation.used_ms !== null &&
        (![600, 750].includes(Number(confirmation.used_ms)) ||
          typeof confirmation.used_ms !== 'number')))
  )
    throw new Error('确认预算无效');
  if (
    confirmation &&
    confirmation.used_ms === 600 &&
    (confirmation.requested_ms !== 600 || confirmation.fallback !== null)
  )
    throw new Error('快速确认状态矛盾');
  const failure = item.position_failure === null ? null : object(item.position_failure);
  if (failure && (!Array.isArray(failure.samples) || failure.samples.length > 50))
    throw new Error('位置失败样本无效');
  return {
    stage: name(item.stage, stages),
    sizeConfirmed: item.size_confirmed,
    positionConfirmed: item.position_confirmed,
    lastClient: item.last_client === null ? null : pair(item.last_client),
    confirmation: confirmation
      ? {
          requested_ms: Number(confirmation.requested_ms),
          used_ms: confirmation.used_ms === null ? null : Number(confirmation.used_ms),
          fallback: confirmation.fallback === null ? null : name(confirmation.fallback, fallbacks),
        }
      : null,
    positionFailure: failure
      ? { code: name(failure.code, failures), samples: (failure.samples as unknown[]).map(sample) }
      : null,
  };
}
