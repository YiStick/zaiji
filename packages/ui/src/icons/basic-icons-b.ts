/** @file 基础交互通用矢量图标后半卷（30 枚：翻页、全屏、文件剪贴、网络设备与清空）。 */
import type { SvgGlyphSpec } from "./types.ts";

/** 基础交互图标后半卷（30 枚）。 */
export const BASIC_ICONS_PART_B = {
  "arrow-right": {
    label: "前进下级",
    group: "basic",
    paths: ["M5 12h14M12 5l7 7-7 7"],
  },
  "arrow-to-top": {
    label: "回到顶部",
    group: "basic",
    paths: ["M12 19V5M5 12l7-7 7 7M5 3h14"],
  },
  "chevron-up": {
    label: "向上折叠",
    group: "basic",
    paths: ["m18 15-6-6-6 6"],
  },
  "chevron-left": {
    label: "向左翻页",
    group: "basic",
    paths: ["m15 18-6-6 6-6"],
  },
  "chevron-right": {
    label: "向右翻页",
    group: "basic",
    paths: ["m9 18 6-6-6-6"],
  },
  maximize: {
    label: "全屏展开",
    group: "basic",
    paths: ["M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"],
  },
  minimize: {
    label: "退出全屏",
    group: "basic",
    paths: ["M4 14h6v6M20 10h-6V4M14 10l7-7M10 14l-7 7"],
  },
  minus: {
    label: "减少移除",
    group: "basic",
    paths: ["M5 12h14"],
  },
  redo: {
    label: "重做恢复",
    group: "basic",
    paths: ["M21 10H11a5 5 0 1 0 0 10h4M17 6l4 4-4 4"],
  },
  clipboard: {
    label: "剪贴粘贴",
    group: "basic",
    rects: [[5, 4, 14, 17, 2]],
    paths: ["M9 2h6v4H9zM9 12h6M9 16h4"],
  },
  "check-square": {
    label: "全选勾选",
    group: "basic",
    rects: [[3.5, 3.5, 17, 17, 3]],
    paths: ["m8 12.2 2.8 2.8 5.2-5.6"],
  },
  square: {
    label: "空心复选",
    group: "basic",
    rects: [[3.5, 3.5, 17, 17, 3]],
  },
  "file-text": {
    label: "文本文件",
    group: "basic",
    paths: [
      "M6 3h8l5 5v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z",
      "M14 3v5h5M9 13h6M9 17h4",
    ],
  },
  "folder-plus": {
    label: "新建目录",
    group: "basic",
    paths: [
      "M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6Z",
      "M12 10v6M9 13h6",
    ],
  },
  paperclip: {
    label: "附件回形针",
    group: "basic",
    paths: [
      "m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5",
    ],
  },
  "zoom-in": {
    label: "放大查看",
    group: "basic",
    circles: [[11, 11, 7]],
    paths: ["m20 20-4.2-4.2M11 8v6M8 11h6"],
  },
  "zoom-out": {
    label: "缩小查看",
    group: "basic",
    circles: [[11, 11, 7]],
    paths: ["m20 20-4.2-4.2M8 11h6"],
  },
  sun: {
    label: "日间亮色",
    group: "basic",
    circles: [[12, 12, 4]],
    paths: [
      "M12 2.5v2.5M12 19v2.5M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M2.5 12H5M19 12h2.5M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8",
    ],
  },
  wifi: {
    label: "网络在线",
    group: "basic",
    paths: [
      "M5 12.6a10 10 0 0 1 14 0M8.5 16.1a5.5 5.5 0 0 1 7 0M2 8.8a15 15 0 0 1 20 0",
    ],
    circles: [[12, 19.5, 1, "current"]],
  },
  "wifi-off": {
    label: "网络离线",
    group: "basic",
    paths: [
      "M2 2l20 20M8.5 16.1a5.5 5.5 0 0 1 5.1-1.3M5 12.6a10 10 0 0 1 5.2-2.7M15.8 10.6a10 10 0 0 1 3.2 2M2 8.8a15 15 0 0 1 4.2-2.6M10.7 5.1A15 15 0 0 1 22 8.8",
    ],
    circles: [[12, 19.5, 1, "current"]],
  },
  power: {
    label: "电源开关",
    group: "basic",
    paths: ["M12 3v8M6.3 6.3a8 8 0 1 0 11.4 0"],
  },
  terminal: {
    label: "系统终端",
    group: "basic",
    rects: [[3, 4, 18, 16, 2]],
    paths: ["m7 10 3 2.5-3 2.5M12 15h5"],
  },
  monitor: {
    label: "桌面设备",
    group: "basic",
    rects: [[3, 4, 18, 12, 2]],
    paths: ["M8 20h8M12 16v4"],
  },
  message: {
    label: "消息评论",
    group: "basic",
    paths: ["M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z"],
  },
  mail: {
    label: "邮件信箱",
    group: "basic",
    rects: [[3, 5, 18, 14, 2]],
    paths: ["m3.5 6.5 8.5 6 8.5-6"],
  },
  heart: {
    label: "点赞喜欢",
    group: "basic",
    paths: [
      "M12 20.5s-7.5-4.7-9-9.5A5.2 5.2 0 0 1 12 6.8a5.2 5.2 0 0 1 9 4.2c-1.5 4.8-9 9.5-9 9.5Z",
    ],
  },
  bookmark: {
    label: "书签标记",
    group: "basic",
    paths: ["M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z"],
  },
  "user-check": {
    label: "权限验证",
    group: "basic",
    circles: [[9, 8, 3.5]],
    paths: ["M3 20a6.5 6.5 0 0 1 12 0M16 11l2 2 4-4"],
  },
  globe: {
    label: "多语切换",
    group: "basic",
    circles: [[12, 12, 9]],
    paths: ["M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"],
  },
  eraser: {
    label: "清空擦除",
    group: "basic",
    paths: [
      "m7 20-4-4a2 2 0 0 1 0-2.8L12.8 3.4a2 2 0 0 1 2.8 0l5 5a2 2 0 0 1 0 2.8L12 20H7Zm4.5-14.5 7 7M4 20h16",
    ],
  },
} as const satisfies Record<string, SvgGlyphSpec>;
