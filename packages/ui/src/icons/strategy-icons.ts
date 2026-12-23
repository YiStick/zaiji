/** @file 策略测算、数据排行与成长统计矢量图标（20 枚：速度、队列、概率、趋势与清单）。 */
import type { SvgGlyphSpec } from "./types.ts";

/** 策略与统计分析图标集（20 枚）。 */
export const STRATEGY_ICONS = {
  swords: {
    label: "对局交锋",
    group: "strategy",
    paths: [
      "M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M14.5 6.5 18 3h3v3l-3.5 3.5M5 14l4 4M7 17l-3 3M3 19l2 2",
    ],
  },
  "users-group": {
    label: "编队组合",
    group: "strategy",
    circles: [
      [9, 8, 3],
      [16.5, 9, 2.3],
    ],
    paths: ["M3.5 19a5.5 5.5 0 0 1 11 0M14.5 19a4 4 0 0 1 6 0"],
  },
  bolt: {
    label: "极速节拍",
    group: "strategy",
    paths: ["M13 2 4 14h7l-1 8 9-12h-7l1-8Z"],
  },
  "arrows-exchange": {
    label: "双向推拉",
    group: "strategy",
    paths: [
      "M3 8h14m0 0-3.5-3.5M17 8l-3.5 3.5M21 16H7m0 0 3.5-3.5M7 16l3.5 3.5",
    ],
  },
  crosshair: {
    label: "精准测算",
    group: "strategy",
    circles: [
      [12, 12, 8],
      [12, 12, 4],
      [12, 12, 1.2, "current"],
    ],
    paths: ["M12 2v3M12 19v3M2 12h3M19 12h3"],
  },
  "shield-check": {
    label: "防护校验",
    group: "strategy",
    paths: [
      "M12 3 4.5 6.2v5.4c0 4.9 3.2 8.2 7.5 9.4 4.3-1.2 7.5-4.5 7.5-9.4V6.2L12 3Z",
      "M9.2 12.2 11 14l3.8-4",
    ],
  },
  "chevrons-up": {
    label: "正向增益",
    group: "strategy",
    paths: ["m7 17 5-5 5 5M7 11l5-5 5 5"],
  },
  "chevrons-down": {
    label: "负向衰减",
    group: "strategy",
    paths: ["m7 7 5 5 5-5M7 13l5 5 5-5"],
  },
  flame: {
    label: "能量消耗",
    group: "strategy",
    paths: [
      "M12 2.8c2.2 3 4.6 5.2 4.6 9a4.6 4.6 0 1 1-9.2 0c0-1.6.6-3.1 1.5-4.3.2 1.2 1 2 1.8 2.2-.3-2.5.4-4.7 1.3-6.9Z",
      "M12 16.5a2 2 0 0 0 2-2c0-1.1-.8-2-2-3-1.2 1-2 1.9-2 3a2 2 0 0 0 2 2Z",
    ],
  },
  repeat: {
    label: "循环执行",
    group: "strategy",
    paths: [
      "M17 2.5 21 6l-4 3.5M3 11V9a3 3 0 0 1 3-3h15M7 21.5 3 18l4-3.5M21 13v2a3 3 0 0 1-3 3H3",
    ],
  },
  "card-star": {
    label: "卡片抽取",
    group: "strategy",
    rects: [[6, 3, 12, 18, 2]],
    paths: [
      "m12 7.5 1 2.2 2.3.3-1.7 1.6.4 2.4-2-1.1-2 1.1.4-2.4-1.7-1.6 2.3-.3 1-2.2ZM9 17.5h6",
    ],
  },
  clover: {
    label: "幸运指数",
    group: "strategy",
    paths: [
      "M12 10.5C11.5 6.2 8.2 3.8 5.8 6.2 3.4 8.6 5.8 11.2 12 10.5ZM12 10.5C12.5 6.2 15.8 3.8 18.2 6.2 20.6 8.6 18.2 11.2 12 10.5ZM12 10.5C5.8 9.8 3.4 12.4 5.8 14.8 8.2 17.2 11.5 14.8 12 10.5ZM12 10.5C18.2 9.8 20.6 12.4 18.2 14.8 15.8 17.2 12.5 14.8 12 10.5ZM12 11v7.5c0 1.4.8 2.3 2 2.5",
    ],
  },
  "star-up": {
    label: "进阶强化",
    group: "strategy",
    paths: [
      "m10 5.5 2 4.1 4.5.6-3.2 3.2.8 4.5L10 15.8 5.9 17.9l.8-4.5-3.2-3.2 4.5-.6 2-4.1ZM18.5 12V4.5m0 0L16 7m2.5-2.5L21 7M18.5 15.5v4M16.5 17.5h4",
    ],
  },
  "sparkle-up": {
    label: "能力提升",
    group: "strategy",
    paths: [
      "M13.1 4.8A8 8 0 1 0 18.8 10.8M11 8.5l1.3 2.7 2.7 1.3-2.7 1.3L11 16.5l-1.3-2.7L7 12.5l2.7-1.3L11 8.5ZM18.5 9.5V3.5m0 0L16 6m2.5-2.5L21 6",
    ],
  },
  puzzle: {
    label: "碎片拼合",
    group: "strategy",
    paths: [
      "M9 3h5v3a1.8 1.8 0 1 1 0 3.6V13h-3a1.8 1.8 0 1 1-3.6 0H4V8.5a1.8 1.8 0 1 0 0-3.6V3h5Z",
      "M14 13h6v8h-8v-5",
    ],
  },
  apparel: {
    label: "外观装扮",
    group: "strategy",
    paths: [
      "M8.5 4 4 7.5 6.5 11l2-1.5V20h7V9.5l2 1.5L20 7.5 15.5 4c-.8 1.4-2 2-3.5 2s-2.7-.6-3.5-2Z",
    ],
  },
  trophy: {
    label: "荣誉奖杯",
    group: "strategy",
    paths: [
      "M7 4h10v5a5 5 0 0 1-10 0V4ZM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M12 14v5M8 19h8",
    ],
  },
  "bar-chart": {
    label: "排行榜单",
    group: "strategy",
    paths: ["M3 19h18M5 19v-6h4v6M10 19V6h4v13M15 19v-9h4v9"],
  },
  "trend-up": {
    label: "期望走势",
    group: "strategy",
    paths: ["M3 19h18M4 15l4.5-4.5 3.5 3 6.5-7M15 6.5h3.5V10"],
  },
  checklist: {
    label: "目标清单",
    group: "strategy",
    paths: [
      "M9 6h11M9 12h11M9 18h11M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5L7.5 11M3.5 18l1.5 1.5L7.5 17",
    ],
  },
} as const satisfies Record<string, SvgGlyphSpec>;
