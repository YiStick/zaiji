/** @file 固定容量内存环形缓冲区，保留最近 N 条前情轨迹供 ERROR 现场还原。 */
import type { BreadcrumbEntry } from "./types.ts";

/** 默认保留最近 30 条操作与状态轨迹（对齐运行时诊断规范）。 */
export const DEFAULT_RING_CAPACITY = 30;

/** 零分配扩容抖动的固定容量环形缓冲器。 */
export class LogRingBuffer {
  private readonly slots: Array<BreadcrumbEntry | undefined>;
  private readonly capacity: number;
  private head = 0;
  private count = 0;

  /** @param capacity 最大保留轨迹条数，默认 30，最小 1。 */
  constructor(capacity: number = DEFAULT_RING_CAPACITY) {
    this.capacity = Math.max(1, Math.floor(capacity));
    this.slots = new Array<BreadcrumbEntry | undefined>(this.capacity);
  }

  /** 当前已缓存的轨迹条数。 */
  get size(): number {
    return this.count;
  }

  /**
   * 写入一条最新轨迹；容量满时自动覆盖最旧记录。
   * @param entry 已脱敏的精简轨迹条目。
   */
  push(entry: BreadcrumbEntry): void {
    const writeIndex = (this.head + this.count) % this.capacity;
    if (this.count < this.capacity) {
      this.slots[writeIndex] = entry;
      this.count += 1;
    } else {
      this.slots[this.head] = entry;
      this.head = (this.head + 1) % this.capacity;
    }
  }

  /**
   * 按时间先后顺序（由旧到新）导出当前缓冲区的只读快照。
   * @returns 轨迹条目新数组。
   */
  snapshot(): readonly BreadcrumbEntry[] {
    const result: BreadcrumbEntry[] = [];
    for (let index = 0; index < this.count; index += 1) {
      const item = this.slots[(this.head + index) % this.capacity];
      if (item) result.push(item);
    }
    return result;
  }

  /** 清空全部已缓存轨迹。 */
  clear(): void {
    this.slots.fill(undefined);
    this.head = 0;
    this.count = 0;
  }
}
