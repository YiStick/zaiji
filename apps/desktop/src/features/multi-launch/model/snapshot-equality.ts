/** @file 复用有界JSON快照的相同状态，避免轮询数据未变仍触发界面重绘。 */

/** 保留等价快照的旧引用，仅用于已校验的窗口、装饰和账号小型JSON集合。
 * @param previous 当前受控状态，不含DOM、循环引用或函数。
 * @param next 下一份经过业务校验的完整快照，顺序具有业务语义。
 * @returns 内容相同时返回旧引用，序列化异常时保留正常更新路径。
 */
export function reuseSnapshot<T>(previous: T, next: T): T {
  try {
    return JSON.stringify(previous) === JSON.stringify(next) ? previous : next;
  } catch {
    return next;
  }
}
