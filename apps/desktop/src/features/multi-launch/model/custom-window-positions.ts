/** @file 微调自定义布局的上下细边框接缝，保留用户保存的画面重叠，与原生规则一致。 */
import type { SnapRect } from './snap-window';
import { sharedBorder, sharedVerticalBorder } from './snap-window';

/** 可预览的窗口原点及物理尺寸。 */
export interface PositionedWindow extends SnapRect {
  /** 仅在横向接缝无法容纳时保留冲突标记，画面重叠不算冲突。 */ conflict?: boolean;
}

/** 只贴齐细边框范围内的上下接缝；画面重叠保持保存位置。
 * @param windows 完整窗口及四边框。
 * @param work 当前工作区，缺失时只计算相对接缝。
 * @returns 修正后的副本，不修改调用者配置。
 */
export function resolveCustom<T extends PositionedWindow>(
  windows: T[],
  work?: { width: number; height: number },
): T[] {
  /** result 持有独立副本，先前窗口作为后续窗口的贴靠锚点。 */
  const result = windows.map((window) => ({ ...window }));
  for (let index = 0; index < result.length; index += 1) {
    /** b 是当前窗口；originalY 用于接缝无法收敛时保留原布局，settled 限制重试。 */
    const b = result[index];
    const originalY = b.y;
    let settled = false;
    for (let pass = 0; pass <= result.length; pass += 1) {
      /** changed 标记本轮接缝变化；a 是此前已确定的窗口。 */
      let changed = false;
      for (const a of result.slice(0, index)) {
        /** 重叠量使用完整外框，超过细边框的画面交叠不触发消除重叠。 */
        const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        const horizontal =
          b.x >= a.x
            ? sharedBorder(a.borderRight, b.borderLeft)
            : sharedBorder(b.borderRight, a.borderLeft);
        const vertical =
          b.y >= a.y
            ? sharedVerticalBorder(a.borderBottom, b.borderTop)
            : sharedVerticalBorder(b.borderBottom, a.borderTop);
        /** 仅修正细边框之间的小间隙，不能为了接缝把原本有效的布局移出屏幕。 */
        if (overlapX > horizontal && vertical > 0 && overlapY >= -vertical && overlapY < vertical) {
          /** y 只调整上下边框接缝，不修改画面尺寸或横向位置。 */
          const y = b.y >= a.y ? a.y + a.height - vertical : a.y - b.height + vertical;
          if (work && (y < 0 || y + b.height > work.height + (b.borderBottom ?? 0))) {
            continue;
          }
          b.y = y;
          changed = true;
        }
      }
      if (!changed) {
        settled = true;
        break;
      }
    }
    if (!settled) b.y = originalY;
  }
  return result;
}
