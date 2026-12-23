/** @file 校验逐窗创建阶段计时，只保存批内顺序和数值，禁止保存进程或账号标识。 */

/** 一次成功创建的数值诊断；账号字段为空表示普通独立窗口。 */
export interface LaunchPhases {
  /** slot为本批输入顺序，phases只含有限非负毫秒。 */ slot: number;
  phases: {
    registry_read_ms: number;
    prepare_ms: number;
    instance_spawn_ms: number;
    identity_ms: number;
    registry_write_ms: number;
    total_ms: number;
    account: Record<string, number> | null;
  };
}
/** 创建阶段与账号子阶段的固定白名单，不能复制未知字段。 */
const phaseKeys = [
  'registry_read_ms',
  'prepare_ms',
  'instance_spawn_ms',
  'identity_ms',
  'registry_write_ms',
  'total_ms',
] as const;
const accountKeys = [
  'account_check_ms',
  'environment_ms',
  'instance_prepare_ms',
  'spawn_ms',
  'account_commit_ms',
] as const;

/** 提取普通对象。@param value 原生未知结果。@returns 字段容器。 */
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('创建阶段诊断无效');
  return value as Record<string, unknown>;
}
/** 提取固定计时字段。@param value 未知对象。@param keys 允许字段。@returns 数值副本。 */
function durations<const T extends readonly string[]>(
  value: unknown,
  keys: T,
): Record<T[number], number> {
  /** item为待检字段，result通过逐项校验构造。 */
  const item = record(value);
  const result: Partial<Record<T[number], number>> = {};
  for (const key of keys) {
    const duration = item[key];
    if (typeof duration !== 'number' || !Number.isFinite(duration) || duration < 0)
      throw new Error('创建阶段时间无效');
    result[key as T[number]] = duration;
  }
  return result as Record<T[number], number>;
}
/** 按成功的新建项核实细分归属，历史缺失保持未知。@param value 原生细分数组。@param slots 实际新建顺序。@returns 安全细分。 */
export function parseCreationPhases(value: unknown, slots: number[]): LaunchPhases[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length !== slots.length || value.length > 50)
    throw new Error('创建细分数量不符');
  return value.map((entry: unknown, index) => {
    /** item/phases只对应本轮成功新建项，跳过项不能补造零成本。 */
    const item = record(entry);
    if (item.slot !== slots[index]) throw new Error('创建细分归属不符');
    const phases = record(item.phases);
    return {
      slot: slots[index],
      phases: {
        ...durations(phases, phaseKeys),
        account: phases.account === null ? null : durations(phases.account, accountKeys),
      },
    };
  });
}
