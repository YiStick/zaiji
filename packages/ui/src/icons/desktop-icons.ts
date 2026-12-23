/** @file 桌面端窗口管控、热键、诊断与调色矢量图标（20 枚）。 */
import type { SvgGlyphSpec } from "./types.ts";

/** 桌面端与辅助工具图标集（20 枚）。 */
export const DESKTOP_ICONS = {
  home: {
    label: "庭院主页",
    group: "desktop",
    paths: ["M3 10.5 12 4l9 6.5M5.5 9.5V20h13V9.5M9.5 20v-5.5h5V20"],
  },
  "hex-node": {
    label: "六边结界",
    group: "desktop",
    polygons: ["12,2.8 19.8,7.3 19.8,16.7 12,21.2 4.2,16.7 4.2,7.3"],
    circles: [[12, 12, 3]],
  },
  bell: {
    label: "提醒闹钟",
    group: "desktop",
    paths: [
      "M6 10a6 6 0 1 1 12 0c0 4.5 1.8 6 1.8 6H4.2S6 14.5 6 10ZM9.5 19a2.5 2.5 0 0 0 5 0",
    ],
  },
  gift: {
    label: "礼盒奖励",
    group: "desktop",
    rects: [[3, 8, 18, 4, 1]],
    paths: [
      "M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8M12 8v13M12 8H8.5a2 2 0 1 1 0-4C10.5 4 12 8 12 8Zm0 0h3.5a2 2 0 1 0 0-4C13.5 4 12 8 12 8Z",
    ],
  },
  "book-open": {
    label: "说明手册",
    group: "desktop",
    paths: [
      "M12 6.5C10.2 5 7.5 4.5 4 5v14c3.5-.5 6.2 0 8 1.5 1.8-1.5 4.5-2 8-1.5V5c-3.5-.5-6.2 0-8 1.5ZM12 6.5v14",
    ],
  },
  tag: {
    label: "分类标签",
    group: "desktop",
    paths: [
      "M3.5 11.2V4.5a1 1 0 0 1 1-1h6.7l9.3 9.3a1.4 1.4 0 0 1 0 2l-5.7 5.7a1.4 1.4 0 0 1-2 0l-9.3-9.3Z",
    ],
    circles: [[8, 8, 1.2, "current"]],
  },
  "note-sheet": {
    label: "笔记便签",
    group: "desktop",
    paths: [
      "M5 3h14a1 1 0 0 1 1 1v11l-5 5H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z",
      "M15 20v-5h5M8 8h8M8 12h5",
    ],
  },
  link: {
    label: "关联绑定",
    group: "desktop",
    paths: [
      "M10 13.5a4.5 4.5 0 0 0 6.4 0l2.5-2.5a4.5 4.5 0 0 0-6.4-6.4L11 6.1M14 10.5a4.5 4.5 0 0 0-6.4 0l-2.5 2.5a4.5 4.5 0 0 0 6.4 6.4l1.5-1.5",
    ],
  },
  "cloud-upload": {
    label: "备份归档",
    group: "desktop",
    paths: [
      "M6.5 18.5h11a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.6 9a3.8 3.8 0 0 0-1.1 9.5ZM12 12v6m0-6-2.5 2.5M12 12l2.5 2.5",
    ],
  },
  "user-switch": {
    label: "多号切换",
    group: "desktop",
    circles: [[8.5, 8, 3]],
    paths: [
      "M3 18.5a5.5 5.5 0 0 1 9.5-3.8M15 14h6m0 0-2.5-2.5M21 14l-2.5 2.5M21 19h-6m0 0 2.5-2.5M15 19l2.5 2.5",
    ],
  },
  "window-pin": {
    label: "窗口置顶",
    group: "desktop",
    rects: [[3, 4, 18, 16, 2]],
    paths: ["M3 9h18M12 17v-5m0 0-2.5 2.5M12 12l2.5 2.5"],
  },
  "window-grid": {
    label: "多窗宫格",
    group: "desktop",
    rects: [[3, 4, 18, 16, 2]],
    paths: ["M12 4v16M3 12h18"],
  },
  "capture-region": {
    label: "区域截图",
    group: "desktop",
    paths: [
      "M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3",
    ],
    circles: [[12, 12, 3]],
  },
  "text-scan": {
    label: "文本识别",
    group: "desktop",
    paths: [
      "M4 7V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-2M3 12h18M8 8.5h8M9.5 15.5h5",
    ],
  },
  keyboard: {
    label: "全局热键",
    group: "desktop",
    rects: [[3, 5, 18, 14, 2.5]],
    paths: ["M7 10h2M11 10h2M15 10h2M8 14h8"],
  },
  "pointer-through": {
    label: "鼠标穿透",
    group: "desktop",
    paths: ["m5 4 6.5 16 2.2-5.3L19 12.5 5 4ZM14 14l5 5"],
  },
  cpu: {
    label: "实时读取",
    group: "desktop",
    rects: [[7, 7, 10, 10, 2]],
    paths: ["M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"],
  },
  activity: {
    label: "环境诊断",
    group: "desktop",
    paths: ["M3 12h4l2.5-6 4 12 2.5-6H21"],
  },
  palette: {
    label: "主题调色",
    group: "desktop",
    paths: [
      "M12 3a9 9 0 1 0 0 18h1.5a2.5 2.5 0 0 0 0-5H12a2 2 0 0 1 0-4h4a5 5 0 0 0 5-5 4 4 0 0 0-9-4Z",
    ],
    circles: [
      [8, 10, 1, "current"],
      [12, 7.5, 1, "current"],
      [7.5, 14, 1, "current"],
    ],
  },
  rocket: {
    label: "版本更新",
    group: "desktop",
    paths: [
      "M12 2.5c3.5 2.4 5.5 6 5.5 10.5l-5.5 3-5.5-3c0-4.5 2-8.1 5.5-10.5Z",
      "M7.5 14.5 4.5 18l3.5.5M16.5 14.5l3 3.5-3.5.5M12 16v5",
    ],
    circles: [[12, 10, 1.6]],
  },
} as const satisfies Record<string, SvgGlyphSpec>;
