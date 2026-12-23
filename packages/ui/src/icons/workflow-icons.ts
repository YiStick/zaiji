/** @file 工具流转与视图切换矢量图标（20 枚：启停、保存、快照、对比、视图与音频）。 */
import type { SvgGlyphSpec } from "./types.ts";

/** 工具流转与视图图标集（20 枚）。 */
export const WORKFLOW_ICONS = {
  play: {
    label: "启动运行",
    group: "workflow",
    polygons: ["6,4 20,12 6,20"],
  },
  stop: {
    label: "停止运行",
    group: "workflow",
    rects: [[5, 5, 14, 14, 2]],
  },
  save: {
    label: "保存配置",
    group: "workflow",
    paths: [
      "M5 4h11l3 3v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z",
      "M8 4v5h7V4M8 21v-7h8v7",
    ],
  },
  undo: {
    label: "撤销还原",
    group: "workflow",
    paths: ["M3 10h10a5 5 0 1 1 0 10H9M7 6 3 10l4 4"],
  },
  qrcode: {
    label: "二维码",
    group: "workflow",
    rects: [
      [3, 3, 7, 7, 1],
      [14, 3, 7, 7, 1],
      [3, 14, 7, 7, 1],
    ],
    paths: ["M14 14h3v3h-3zM18 18h3v3h-3zM14 21h2M21 14v2"],
  },
  share: {
    label: "分享转发",
    group: "workflow",
    circles: [
      [18, 5, 2.5],
      [6, 12, 2.5],
      [18, 19, 2.5],
    ],
    paths: ["m8.3 10.8 7.4-4.6M8.3 13.2l7.4 4.6"],
  },
  "image-export": {
    label: "图片导出",
    group: "workflow",
    rects: [[3, 4, 18, 16, 2]],
    circles: [[8.5, 9.5, 1.5]],
    paths: ["m21 15-5-5-8 8"],
  },
  history: {
    label: "历史快照",
    group: "workflow",
    paths: ["M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5M12 7v5l3.5 2"],
  },
  compare: {
    label: "对比分析",
    group: "workflow",
    paths: [
      "M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M12 2v20",
    ],
  },
  calendar: {
    label: "日程周期",
    group: "workflow",
    rects: [[3, 5, 18, 16, 2]],
    paths: ["M8 3v4M16 3v4M3 10h18M8 14h3"],
  },
  timer: {
    label: "倒计时",
    group: "workflow",
    circles: [[12, 13, 8]],
    paths: ["M12 9v4l2.5 2.5M9 3h6M12 3v2"],
  },
  pin: {
    label: "置顶固定",
    group: "workflow",
    paths: ["m12 17 0 5M9 4h6l-1 6 3 3H7l3-3-1-6Z"],
  },
  "grip-vertical": {
    label: "拖拽排序",
    group: "workflow",
    circles: [
      [9, 6, 1.2, "current"],
      [15, 6, 1.2, "current"],
      [9, 12, 1.2, "current"],
      [15, 12, 1.2, "current"],
      [9, 18, 1.2, "current"],
      [15, 18, 1.2, "current"],
    ],
  },
  "grid-view": {
    label: "卡片视图",
    group: "workflow",
    rects: [
      [3, 3, 7.5, 7.5, 1.5],
      [13.5, 3, 7.5, 7.5, 1.5],
      [3, 13.5, 7.5, 7.5, 1.5],
      [13.5, 13.5, 7.5, 7.5, 1.5],
    ],
  },
  "list-view": {
    label: "列表视图",
    group: "workflow",
    paths: ["M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"],
  },
  folder: {
    label: "本地目录",
    group: "workflow",
    paths: [
      "M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6Z",
    ],
  },
  volume: {
    label: "音量控制",
    group: "workflow",
    paths: [
      "M11 5 6 9H3v6h3l5 4V5ZM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13",
    ],
  },
  "volume-mute": {
    label: "静音关闭",
    group: "workflow",
    paths: ["M11 5 6 9H3v6h3l5 4V5ZM22 9l-6 6M16 9l6 6"],
  },
  moon: {
    label: "亮暗切换",
    group: "workflow",
    paths: ["M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z"],
  },
  "more-horizontal": {
    label: "更多菜单",
    group: "workflow",
    circles: [
      [5, 12, 1.5, "current"],
      [12, 12, 1.5, "current"],
      [19, 12, 1.5, "current"],
    ],
  },
} as const satisfies Record<string, SvgGlyphSpec>;
