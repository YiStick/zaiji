/** @file 选择原版待机动作，保证空闲时自动轮换且缺失动作不会中断播放。 */

/** 日常顺序以待机为主，间隔穿插观察与展翼；不自动播放死亡、受击或攻击。 */
const idleSequence = ['idle', 'idle', 'idle2', 'idle', 'watch', 'idle', 'win'] as const;

/**
 * 从当前模型实际包含的动作中选择下一段日常动作。
 * @param available 已验证存在的动作名称。
 * @param index 当前循环序号。
 * @param sequence 当前形象的日常顺序；空序列回退到原有顺序。
 * @returns 下一段动作名称；没有任何动作时返回空值。
 */
export function nextPetAction(
  available: readonly string[],
  index: number,
  sequence: readonly string[] = idleSequence,
): string | undefined {
  /** order 使用非空的角色顺序，避免空序列计算出无效索引。 */
  const order = sequence.length ? sequence : idleSequence;
  /** preferred 为本轮首选动作，idle 为存在的默认待机动作。 */
  const preferred = order[((index % order.length) + order.length) % order.length];
  const idle = available.includes('idle') ? 'idle' : available[0];
  return available.includes(preferred) ? preferred : idle;
}
