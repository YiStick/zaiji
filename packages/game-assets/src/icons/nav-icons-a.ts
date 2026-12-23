/** @file 23 页和风导航图标卷一（第 1～8 枚定义）。 */
import {
  navCircle,
  navPath,
  navRect,
  type GameNavIconDef,
  type GameNavIconName,
  type NavSvgLayer,
} from "./nav-icon-helpers.ts";

export {
  navCircle,
  navPath,
  navRect,
  type GameNavIconDef,
  type GameNavIconName,
  type NavSvgLayer,
};

/** 第 1～8 枚页面和风导航图标定义。 */
export const NAV_ICONS_PART_A = {
  workbench: {
    label: "庭院鸟居 ✓",
    pageTitle: "工作台",
    paths: ["M2.5 6.8c6 1.5 13 1.5 19 0", "M7.5 8.8V21M16.5 8.8V21"],
    layers: [
      navPath("M2.5 6.8c6 1.5 13 1.5 19 0", "#2D2638", 2.4),
      navPath("M3.5 8.6h17", "#C8342B", 2.2),
      navPath("M5 11.4h14", "#D94538", 1.8),
      navPath("M7.5 8.8V21M16.5 8.8V21", "#C8342B", 2.4),
      navRect(10.4, 8.6, 3.2, 3.2, 0.6, "#E6B84C", "#8C5B14", 0.9),
    ],
  },
  "growth-group": {
    label: "游戏原版御行达摩 ✓",
    pageTitle: "养成规划",
    vaultHalo: true,
    assetPath: "/assets/shikigami/411.png",
    paths: [
      "M4.6 13.4c0-4.8 3.2-8.4 7.4-8.4s7.4 3.6 7.4 8.4c0 4.4-2.8 7.2-7.4 7.2s-7.4-2.8-7.4-7.2Z",
    ],
    layers: [
      navPath(
        "M4.6 13.4c0-4.8 3.2-8.4 7.4-8.4s7.4 3.6 7.4 8.4c0 4.4-2.8 7.2-7.4 7.2s-7.4-2.8-7.4-7.2Z",
        "#DFB455",
        1.4,
        "#231E2E",
      ),
      navPath("M8.5 5.6 12 3l3.5 2.6", "#DFB455", 1, "#C9332B"),
      navPath(
        "M7.2 11.2c1.6-1.3 8-1.3 9.6 0v3.3c0 2.4-2.1 4-4.8 4s-4.8-1.6-4.8-4v-3.3Z",
        "#D9A84C",
        0.9,
        "#FFF3DC",
      ),
      navCircle(9.8, 12.9, 1.25, "#C9332B"),
      navCircle(14.2, 12.9, 1.25, "#C9332B"),
      navPath("M9.6 16c1.5-.8 3.3-.8 4.8 0", "#231E2E", 1.3),
    ],
  },
  "growth-calendar": {
    label: "平安京绘马 ✓",
    pageTitle: "御魂日历",
    paths: [
      "M12 3.6 20 8v10.6a1.4 1.4 0 0 1-1.4 1.4H5.4A1.4 1.4 0 0 1 4 18.6V8l8-4.4Z",
    ],
    layers: [
      navPath(
        "M12 3.6 20 8v10.6a1.4 1.4 0 0 1-1.4 1.4H5.4A1.4 1.4 0 0 1 4 18.6V8l8-4.4Z",
        "#9C6B2E",
        1.3,
        "#F7DFB2",
      ),
      navPath("M12 2v3.6M10.2 5.4l1.8 1.2 1.8-1.2", "#C9332B", 1.4),
      navRect(7, 10.2, 10, 7, 1, "#FFF9EE", "#D4A657", 0.9),
      navPath("M7 12.6h10M10.3 10.2v7M13.7 10.2v7", "#C88A38", 0.9),
      navCircle(12, 14.8, 1.1, "#C9332B"),
    ],
  },
  "realm-card-synthesis": {
    label: "游戏原版 6星太鼓 ✓",
    pageTitle: "结界卡合成",
    assetPath: "/assets/realm-cards/200031.png",
    paths: ["M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z"],
    layers: [
      navCircle(12, 12, 8.6, "#B8352B", "#E5B952", 1.4),
      navCircle(12, 12, 5.8, "#FCF1D8", "#9C6B2E", 1),
      navCircle(12, 12, 2.2, "#2D213B"),
      navPath("M12 2.4v2M12 19.6v2M2.4 12h2M19.6 12h2", "#F6D782", 1.3),
    ],
  },
  "shikigami-recommendations": {
    label: "式神星榜牌 ✓",
    pageTitle: "式神推荐",
    paths: [
      "M5.5 6.4A1.8 1.8 0 0 1 7.3 4.6h9.4a1.8 1.8 0 0 1 1.8 1.8v14.2L12 17.6l-6.5 3V6.4Z",
    ],
    layers: [
      navPath(
        "M5.5 6.4A1.8 1.8 0 0 1 7.3 4.6h9.4a1.8 1.8 0 0 1 1.8 1.8v14.2L12 17.6l-6.5 3V6.4Z",
        "#B68B4C",
        1.4,
        "#FFF4DE",
      ),
      navPath("M5.5 7.4h13", "#C9332B", 2),
      navPath(
        "m12 8.4 1.2 2.5 2.7.4-2 1.9.5 2.7-2.4-1.3-2.4 1.3.5-2.7-2-1.9 2.7-.4L12 8.4Z",
        "#9D6B1A",
        0.8,
        "#E6A524",
      ),
      navPath("M9.2 4.6 12 2.4l2.8 2.2", "#851D17", 0.9, "#C9332B"),
    ],
  },
  "account-read": {
    label: "横向展开画卷 ✓",
    pageTitle: "数据档案",
    paths: ["M4.8 6.2h14.4v11.6H4.8z"],
    layers: [
      navRect(4.8, 6.2, 14.4, 11.6, 0, "#FCF2DF", "#B98A46", 1.2),
      navPath("M5.4 7.8h13.2M5.4 16.2h13.2", "#DFB455", 0.9),
      navRect(2.2, 4.6, 2.8, 14.8, 1.2, "#5A3342", "#2D1A22", 0.9),
      navRect(19, 4.6, 2.8, 14.8, 1.2, "#5A3342", "#2D1A22", 0.9),
      navPath("M8.2 9.6v4.8M11 9.6v4.8M13.8 9.6v3.2", "#7A5638", 1.25),
      navRect(14.8, 12.2, 2.6, 2.6, 0.5, "#C9332B"),
    ],
  },
  "multi-launch": {
    label: "障子双屏风 ✓",
    pageTitle: "多开窗口",
    paths: ["M3.2 4h8.4v16H3.2zM12.4 4h8.4v16h-8.4z"],
    layers: [
      navRect(3.2, 4, 8.4, 16, 1.2, "#FAF4E8", "#8B5A3C", 1.4),
      navRect(12.4, 4, 8.4, 16, 1.2, "#F2E6D2", "#8B5A3C", 1.4),
      navPath("M3.2 9.5h17.6M3.2 14.5h17.6M7.4 4v16M16.6 4v16", "#C49A6C", 1),
    ],
  },
  "analysis-group": {
    label: "双鱼阴阳眼罗盘 ✓",
    pageTitle: "数据分析",
    vaultHalo: true,
    paths: [
      "M12 5.2a6.8 6.8 0 0 1 0 13.6 3.4 3.4 0 0 1 0-6.8 3.4 3.4 0 0 0 0-6.8Z",
    ],
    layers: [
      navCircle(12, 12, 9.6, "#3B2E4F", "#DFB455", 1.4),
      navCircle(12, 12, 6.8, "#231B33", "#E5B952", 0.9),
      navPath(
        "M12 5.2a6.8 6.8 0 0 1 0 13.6 3.4 3.4 0 0 1 0-6.8 3.4 3.4 0 0 0 0-6.8Z",
        "none",
        0,
        "#FFF9EE",
      ),
      navCircle(12, 8.6, 1.45, "#FFF9EE"),
      navCircle(12, 15.4, 1.45, "#231B33"),
    ],
  },
} as const;
