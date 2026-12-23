/** @file 基础交互通用矢量图标前半卷（31 枚：检索、增删改查、权限、方向与状态）。 */
import type { SvgGlyphSpec } from "./types.ts";

/** 基础交互图标前半卷（31 枚）。 */
export const BASIC_ICONS_PART_A = {
  search: {
    label: "搜索",
    group: "basic",
    circles: [[11, 11, 7]],
    paths: ["m20 20-4.2-4.2"],
  },
  close: {
    label: "关闭",
    group: "basic",
    paths: ["M18 6 6 18M6 6l12 12"],
  },
  refresh: {
    label: "刷新",
    group: "basic",
    paths: ["M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6"],
  },
  star: {
    label: "星标收藏",
    group: "basic",
    paths: [
      "m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3Z",
    ],
  },
  copy: {
    label: "复制",
    group: "basic",
    rects: [[9, 9, 11, 11, 2]],
    paths: ["M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"],
  },
  copied: {
    label: "已复制",
    group: "basic",
    paths: ["M20 6 9 17l-5-5"],
  },
  filter: {
    label: "筛选",
    group: "basic",
    paths: ["M3 5h18l-7 8v5l-4 2v-7L3 5Z"],
  },
  sort: {
    label: "排序",
    group: "basic",
    paths: ["m7 15 5 5 5-5M7 9l5-5 5 5"],
  },
  lock: {
    label: "已锁定",
    group: "basic",
    rects: [[5, 11, 14, 10, 2]],
    paths: ["M8 11V7a4 4 0 0 1 8 0v4"],
  },
  unlock: {
    label: "已解锁",
    group: "basic",
    rects: [[5, 11, 14, 10, 2]],
    paths: ["M8 11V7a4 4 0 0 1 7.6-1.6"],
  },
  plus: {
    label: "新增",
    group: "basic",
    paths: ["M12 5v14M5 12h14"],
  },
  edit: {
    label: "编辑",
    group: "basic",
    paths: ["M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"],
  },
  trash: {
    label: "删除",
    group: "basic",
    paths: ["M3 6h18M8 6V4h8v2M6 6l1 14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-14"],
  },
  import: {
    label: "导入",
    group: "basic",
    paths: [
      "M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2",
    ],
  },
  export: {
    label: "导出",
    group: "basic",
    paths: [
      "M12 15V3m0 0-4 4m4-4 4 4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2",
    ],
  },
  "sidebar-collapse": {
    label: "折叠侧栏",
    group: "basic",
    rects: [[3, 4, 18, 16, 2]],
    paths: ["M9 4v16m5-10-2 2 2 2"],
  },
  "sidebar-expand": {
    label: "展开侧栏",
    group: "basic",
    rects: [[3, 4, 18, 16, 2]],
    paths: ["M9 4v16M12 10l2 2-2 2"],
  },
  "external-link": {
    label: "外链直达",
    group: "basic",
    paths: [
      "M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
    ],
  },
  eye: {
    label: "详情预览",
    group: "basic",
    paths: ["M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"],
    circles: [[12, 12, 3]],
  },
  warning: {
    label: "警示提醒",
    group: "basic",
    paths: ["M12 3 2.5 20h19L12 3ZM12 9v5m0 3.2h.01"],
  },
  info: {
    label: "信息提示",
    group: "basic",
    circles: [[12, 12, 9]],
    paths: ["M12 16v-4m0-3.5h.01"],
  },
  user: {
    label: "用户账号",
    group: "basic",
    circles: [[12, 8, 4]],
    paths: ["M4.5 20a7.5 7.5 0 0 1 15 0"],
  },
  key: {
    label: "密码密钥",
    group: "basic",
    circles: [[7.5, 14.5, 4]],
    paths: ["m10.5 11.5 9-9M16.5 5.5l2.5 2.5M14 8l2 2"],
  },
  "eye-off": {
    label: "隐藏密码",
    group: "basic",
    paths: [
      "M3 12s3.5-6 9-6c1.8 0 3.4.5 4.8 1.4M21 12s-3.5 6-9 6c-1.8 0-3.4-.5-4.8-1.4",
      "M3 3l18 18",
    ],
  },
  logout: {
    label: "登录登出",
    group: "basic",
    paths: ["M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5M16 16l4-4-4-4M20 12H9"],
  },
  "arrow-left": {
    label: "返回上级",
    group: "basic",
    paths: ["M19 12H5M12 19l-7-7 7-7"],
  },
  "chevron-down": {
    label: "展开收起",
    group: "basic",
    paths: ["m6 9 6 6 6-6"],
  },
  "check-circle": {
    label: "成功状态",
    group: "basic",
    circles: [[12, 12, 9]],
    paths: ["m8.5 12.2 2.4 2.4 4.8-5.2"],
  },
  "x-circle": {
    label: "错误失败",
    group: "basic",
    circles: [[12, 12, 9]],
    paths: ["m15 9-6 6M9 9l6 6"],
  },
  "help-circle": {
    label: "帮助疑问",
    group: "basic",
    circles: [[12, 12, 9]],
    paths: ["M9.5 9.5a2.6 2.6 0 0 1 5 1c0 1.8-2.5 2.2-2.5 3.5M12 17.2h.01"],
  },
  sliders: {
    label: "参数微调",
    group: "basic",
    paths: ["M4 6h16M4 12h16M4 18h16"],
    circles: [
      [9, 6, 2, "surface"],
      [15, 12, 2, "surface"],
      [10, 18, 2, "surface"],
    ],
  },
} as const satisfies Record<string, SvgGlyphSpec>;
