/** @file 23 页和风导航图标卷二（第 9～16 枚定义及全量合并字典）。 */
import {
  NAV_ICONS_PART_A,
  navCircle,
  navPath,
  navRect,
  type GameNavIconDef,
  type GameNavIconName,
} from "./nav-icons-a.ts";
import { NAV_ICONS_PART_C, navEllipse, navPoly } from "./nav-icons-c.ts";

/** 第 9～16 枚页面和风导航图标定义。 */
const NAV_ICONS_PART_B = {
  assets: {
    label: "游戏原版勾玉 ✓",
    pageTitle: "游戏资产",
    assetPath: "/assets/resources/jade.png",
    paths: ["M13 4a7 7 0 1 0 5 11.9A4.5 4.5 0 0 1 13 9a2.5 2.5 0 0 0 0-5Z"],
    layers: [
      navPath(
        "M13 4a7 7 0 1 0 5 11.9A4.5 4.5 0 0 1 13 9a2.5 2.5 0 0 0 0-5Z",
        "#8C261E",
        1.3,
        "#E0463A",
      ),
      navCircle(12.5, 7.2, 1.25, "#FFF6DF"),
    ],
  },
  "team-presets": {
    label: "漆金线装阵谱册 ✓",
    pageTitle: "玩家方案",
    paths: ["M4.5 3.4h15v17.2h-15z", "M7.6 3.4v17.2"],
    layers: [
      navRect(4.5, 3.4, 15, 17.2, 2, "#2D3A64", "#B98A46", 1.3),
      navPath("M7.6 3.4v17.2", "#E5B952", 1.2),
      navPath("M4.5 7.4h3.1M4.5 12h3.1M4.5 16.6h3.1", "#F6D782", 1.1),
      navRect(10.2, 6.4, 6.6, 11.2, 1, "#FFF7E8", "#D9A84C", 0.9),
      navCircle(13.5, 10, 1.7, "#C9332B"),
      navPath("M11.7 13.6h3.6M11.7 15.4h2.6", "#5A3E2B", 1.1),
      navPath("M15.4 20.6v2.2l1.2-.8 1.2.8v-2.2", "none", 0, "#C9332B"),
    ],
  },
  "soul-calculator": {
    label: "六号位御魂星环 ✓",
    pageTitle: "御魂计算",
    paths: ["m12 6.8 4.5 7.8H7.5L12 6.8Z"],
    layers: [
      navCircle(12, 12, 8.4, "none", "#C89328", 1.5),
      navPath("m12 6.8 4.5 7.8H7.5L12 6.8Z", "#BD1658", 0.9),
      navCircle(12, 12, 3, "#BD1658", "#F6D782", 1.2),
      navCircle(12, 12, 1.1, "#FFF8E6"),
      navCircle(7.4, 6.6, 2.1, "#C9332B", "#F6D782", 1),
      navCircle(4.2, 12, 2.1, "#2A74B8", "#F6D782", 1),
      navCircle(7.4, 17.4, 2.1, "#7D4AB8", "#F6D782", 1),
      navCircle(16.6, 17.4, 2.1, "#279687", "#F6D782", 1),
      navCircle(19.8, 12, 2.1, "#D98A1A", "#F6D782", 1),
      navCircle(16.6, 6.6, 2.1, "#BD1658", "#F6D782", 1),
    ],
  },
  "soul-analysis": {
    label: "六维灵视星盘 ✓",
    pageTitle: "御魂分析",
    paths: ["M12 3 19.8 7.5v9L12 21l-7.8-4.5v-9L12 3Z"],
    layers: [
      navPoly(
        "12,3 19.8,7.5 19.8,16.5 12,21 4.2,16.5 4.2,7.5",
        "rgba(42,32,59,0.12)",
        "#C89328",
        1.3,
      ),
      navPoly(
        "12,6.2 17,9.1 17,14.9 12,17.8 7,14.9 7,9.1",
        "none",
        "#C89328",
        0.8,
      ),
      navPoly(
        "12,4.6 18.2,9.2 16.4,15.8 12,18.4 6.2,14.8 7.6,8.2",
        "rgba(189,22,88,0.34)",
        "#BD1658",
        1.4,
      ),
      navCircle(12, 4.6, 1.2, "#E5B952"),
      navCircle(18.2, 9.2, 1.2, "#E5B952"),
      navCircle(16.4, 15.8, 1.2, "#E5B952"),
    ],
  },
  "soul-discard": {
    label: "奉纳三花猫抱御魂 ✓",
    pageTitle: "御魂整理",
    paths: ["M7.4 7.8 8.3 3.2l2.9 2.3c1-.2 2.2-.2 3.2 0l2.9-2.3.9 4.6"],
    layers: [
      navEllipse(12.2, 20.2, 7.6, 1.9, "#9E1F28", "#5A1016", 1),
      navPath(
        "M6.8 19.6c0-3.3 1.7-5.6 5.4-5.6s5.4 2.3 5.4 5.6c0 .6-.5 1-1.3 1H8.1c-.8 0-1.3-.4-1.3-1Z",
        "#3B2318",
        1.25,
        "#FFFDF8",
      ),
      navPath(
        "M7.4 7.8 8.3 3.2l2.9 2.3c1-.2 2.2-.2 3.2 0l2.9-2.3.9 4.6c.5.9.7 1.9.5 3-.4 2.3-2.5 3.6-5.9 3.6S7.3 13.1 6.9 10.8c-.2-1.1 0-2.1.5-3Z",
        "#3B2318",
        1.25,
        "#FFFDF8",
      ),
      navPath(
        "M13.2 5.4c1.6.1 3.1.9 4.1 2.2-.4.8-1.4 1.2-2.5.9-1.1-.3-1.8-1.3-1.6-3.1Z",
        "none",
        0,
        "#E68B2E",
      ),
      navPath(
        "M9.1 9.9c.5-.8 1.6-.8 2.1 0M14.2 9.9c.5-.8 1.6-.8 2.1 0",
        "#2E1B12",
        1.2,
      ),
      navPath("M8.4 14.3c2.4.9 5.6.9 8 0", "#C9332B", 1.8),
      navCircle(12.2, 18.1, 3.2, "#F5CE67", "#8C5610", 1.15),
      navCircle(12.2, 18.1, 1.9, "#BD1658", "#FFF4D6", 0.7),
    ],
  },
  "lineup-group": {
    label: "晴明五芒星折扇 ✓",
    pageTitle: "阵容管理",
    paths: ["M12 18.8 2.4 9.8A13.6 13.6 0 0 1 21.6 9.8L12 18.8Z"],
    layers: [
      navPath(
        "M12 18.8 2.4 9.8A13.6 13.6 0 0 1 21.6 9.8L12 18.8Z",
        "#DFB455",
        1.4,
        "#265496",
      ),
      navPath("M4.2 10.9A11.4 11.4 0 0 1 19.8 10.9", "#7CC0F2", 1),
      navPath("M12 18.8V5.6M12 18.8 6.8 6.9M12 18.8l5.2-11.9", "#F3CE74", 0.9),
      navPath(
        "m12 8.2.9 2.3 2.5.2-1.9 1.6.6 2.4L12 13.4l-2.1 1.3.6-2.4-1.9-1.6 2.5-.2.9-2.3Z",
        "#9D6B1A",
        0.5,
        "#FFE694",
      ),
      navCircle(12, 18.8, 1.5, "#E5B952", "#5A3A12", 0.8),
      navPath("M12 20.3v2.1M11 21.8l1 1 1-1", "#C9332B", 1.3),
    ],
  },
  "lineup-recommendations": {
    label: "百鬼出阵卷 ✓",
    pageTitle: "阵容推荐",
    paths: ["M4.5 4.5h15v15h-15z"],
    layers: [
      navRect(4.5, 4.5, 15, 15, 2, "#FFF3DC", "#B68B4C", 1.3),
      navPath("M4.5 8.5h15", "#C9332B", 2),
      navCircle(8.5, 13.2, 1.8, "#BD1658"),
      navCircle(12, 12, 2, "#2A5B9E"),
      navCircle(15.5, 13.2, 1.8, "#D98A1A"),
      navPath("M7.5 16.8h9", "#8D6540", 1.2),
    ],
  },
  "lineup-configurations": {
    label: "五芒星结阵盘 ✓",
    pageTitle: "阵容配置",
    vaultHalo: true,
    paths: ["M12 4.4 14.3 18.2 5.2 9.7h13.6L9.7 18.2Z"],
    layers: [
      navCircle(12, 12, 9, "#261E38", "#E5B952", 1.4),
      navPoly(
        "12,4.4 14.3,18.2 5.2,9.7 18.8,9.7 9.7,18.2",
        "none",
        "#FFE694",
        1.2,
      ),
      navCircle(12, 4.4, 1.3, "#E0465A"),
      navCircle(18.8, 9.7, 1.3, "#6ECFF2"),
      navCircle(14.3, 18.2, 1.3, "#E5B952"),
      navCircle(9.7, 18.2, 1.3, "#E5B952"),
      navCircle(5.2, 9.7, 1.3, "#6ECFF2"),
    ],
  },
} as const;

/** 全量 23 枚页面和风导航图标字典。 */
export const GAME_NAV_ICONS: Readonly<Record<GameNavIconName, GameNavIconDef>> =
  {
    ...NAV_ICONS_PART_A,
    ...NAV_ICONS_PART_B,
    ...NAV_ICONS_PART_C,
  };

/** 23 枚导航图标名称有序列表。 */
export const GAME_NAV_ICON_NAMES = /*#__PURE__*/ Object.keys(
  GAME_NAV_ICONS,
) as readonly GameNavIconName[];
