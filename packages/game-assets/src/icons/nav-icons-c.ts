/** @file 23 页和风导航图标卷三（第 17～23 枚精修和风矢量图层定义）。 */
import {
  navCircle,
  navPath,
  navRect,
  type NavSvgLayer,
} from "./nav-icons-a.ts";

/** 构造 polygon 图层节点。 */
export function navPoly(
  points: string,
  fill: string,
  stroke = "none",
  strokeWidth = 1,
): NavSvgLayer {
  return { tag: "polygon", attrs: { points, fill, stroke, strokeWidth } };
}

/** 构造 ellipse 图层节点。 */
export function navEllipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fill: string,
  stroke = "none",
  strokeWidth = 1,
): NavSvgLayer {
  return {
    tag: "ellipse",
    attrs: { cx, cy, rx, ry, fill, stroke, strokeWidth },
  };
}

/** 第 17～23 枚页面和风导航图标定义。 */
export const NAV_ICONS_PART_C = {
  "creator-recommendations": {
    label: "和风攻略影屏 ✓",
    pageTitle: "博主推荐",
    paths: ["M2.8 4.8h16.8v12.8H2.8z", "M8.5 19.8h7M12 17.6v2.2"],
    layers: [
      navPath("M8.5 19.8h7M12 17.6v2.2", "#8C5B14", 1.6),
      navRect(2.8, 4.8, 16.8, 12.8, 2.6, "#2A2442", "#C9332B", 1.5),
      navRect(4.2, 6.2, 14, 10, 1.4, "none", "#E5B952", 0.85),
      navPoly("9.4,8.6 15.2,11.2 9.4,13.8", "#FFE694", "#B68020", 0.8),
      navPath(
        "m19.2 2.4.85 2.1 2.25.25-1.7 1.45.5 2.2-1.9-1.15-1.9 1.15.5-2.2-1.7-1.45 2.25-.25.85-2.1Z",
        "#9C6012",
        0.7,
        "#F2B938",
      ),
    ],
  },
  "toolbox-group": {
    label: "和风百工提箱 ✓",
    pageTitle: "工具箱",
    paths: ["M3 7.6h18v12.6H3z"],
    layers: [
      navPath(
        "M8.4 7.6V5.4a2.2 2.2 0 0 1 2.2-2.2h2.8a2.2 2.2 0 0 1 2.2 2.2v2.2",
        "#3D2B4C",
        1.9,
      ),
      navRect(3, 7.6, 18, 12.6, 2.4, "#8C5932", "#4D2E18", 1.3),
      navPath(
        "M3 10a2.4 2.4 0 0 1 2.4-2.4h13.2A2.4 2.4 0 0 1 21 10v2.6H3V10Z",
        "#6E4420",
        1.3,
        "#DFB06A",
      ),
      navPath("M3.6 12.6h16.8", "#FFF1CE", 1.1),
      navRect(9.8, 10.4, 4.4, 4.8, 1, "#C9332B", "#F5CE67", 1.1),
      navCircle(12, 12.8, 0.9, "#FFE680"),
    ],
  },
  fengmo: {
    label: "逢魔灯笼与密信 ✓",
    pageTitle: "逢魔答题",
    vaultHalo: true,
    paths: ["M12.8 15 17.3 18.6 21.8 15"],
    layers: [
      navCircle(10.4, 10.4, 8.4, "#463469", "#B84A44", 1.2),
      navRect(
        6.4,
        3.1,
        8.4,
        14.2,
        3.9,
        "#FFF6CF",
        "#9C7332",
        1.05,
        "rotate(19 10.6 10.2)",
      ),
      navPath(
        "M10.6 5.4v3.8M9.3 6.9h2.6M9.5 11.4h2.2M10.6 10.4v4.4",
        "#22162C",
        1.35,
        "none",
        "rotate(19 10.6 10.2)",
      ),
      navCircle(3.8, 11.8, 2.2, "#46C8FF", "#1E5F99", 0.8),
      navRect(12.4, 14.4, 9.8, 7.4, 1.5, "#FFF4DC", "#6E4427", 1.15),
      navPath("M12.8 15 17.3 18.6 21.8 15", "#8C5932", 1, "#F3DCAD"),
      navCircle(17.3, 18.4, 1.5, "#C9332B", "#F5CE67", 0.65),
    ],
  },
  "virtual-location": {
    label: "平安京地标针 ✓",
    pageTitle: "虚拟定位",
    paths: [
      "M12 2.4c-4.1 0-7.2 3.1-7.2 7.1 0 4.8 5.6 9.3 6.7 10.1.3.2.7.2 1 0 1.1-.8 6.7-5.3 6.7-10.1 0-4-3.1-7.1-7.2-7.1Z",
    ],
    layers: [
      navEllipse(12, 20.1, 6.4, 1.8, "rgba(229,185,82,0.22)", "#C89328", 1.1),
      navPath(
        "M12 2.4c-4.1 0-7.2 3.1-7.2 7.1 0 4.8 5.6 9.3 6.7 10.1.3.2.7.2 1 0 1.1-.8 6.7-5.3 6.7-10.1 0-4-3.1-7.1-7.2-7.1Z",
        "#7A1812",
        1.3,
        "#C9332B",
      ),
      navCircle(12, 9.4, 4.1, "#FFF8EA", "#E5B952", 1.1),
      navPath(
        "m12 6.3.9 2.2 2.2.9-2.2.9-.9 2.2-.9-2.2-2.2-.9 2.2-.9.9-2.2Z",
        "none",
        0,
        "#302348",
      ),
      navCircle(12, 9.4, 0.85, "#E5B952"),
    ],
  },
  "desktop-pet": {
    label: "瓷白狐面 ✓",
    pageTitle: "桌崽",
    paths: [
      "M5 3.5 9.3 7.8c1.5-.4 3.9-.4 5.4 0L19 3.5c.9 3.1 1 6.1.6 8.7-.5 4.1-3.8 7-7.6 8.8-3.8-1.8-7.1-4.7-7.6-8.8-.4-2.6-.3-5.6.6-8.7Z",
    ],
    layers: [
      navPath(
        "M5 3.5 9.3 7.8c1.5-.4 3.9-.4 5.4 0L19 3.5c.9 3.1 1 6.1.6 8.7-.5 4.1-3.8 7-7.6 8.8-3.8-1.8-7.1-4.7-7.6-8.8-.4-2.6-.3-5.6.6-8.7Z",
        "#302348",
        1.4,
        "#FFFDF9",
      ),
      navPath(
        "M7.4 12.6c.8 1.1 1.8 1.5 3 1.2M16.6 12.6c-.8 1.1-1.8 1.5-3 1.2",
        "#C81E52",
        1.8,
      ),
      navPath("M6.4 5.8 8.3 7.8M17.6 5.8 15.7 7.8", "#C81E52", 1.5),
      navCircle(12, 10.2, 1.2, "#E5B952"),
    ],
  },
  settings: {
    label: "八叶和风纹轮 ✓",
    pageTitle: "设置",
    paths: ["M12 2.4c1.3 0 2 1.8 2 3.2 1-.9 2.7-.8 3.6.1"],
    layers: [
      navCircle(12, 12, 8.8, "#FAF0DA", "#B68B4C", 1.2),
      navPath(
        "M12 2.4c1.3 0 2 1.8 2 3.2 1-.9 2.7-.8 3.6.1.9.9 1 2.6.1 3.6 1.4 0 3.2.7 3.2 2s-1.8 2-3.2 2c.9 1 .8 2.7-.1 3.6-.9.9-2.6 1-3.6.1 0 1.4-.7 3.2-2 3.2s-2-1.8-2-3.2c-1 .9-2.7.8-3.6-.1-.9-.9-1-2.6-.1-3.6-1.4 0-3.2-.7-3.2-2s1.8-2 3.2-2c-.9-1-.8-2.7.1-3.6.9-.9 2.6-1 3.6-.1 0-1.4.7-3.2 2-3.2Z",
        "#9D6B1A",
        1.1,
        "#F2CF7E",
      ),
      navCircle(12, 12, 4.2, "#C9332B", "#FFF4D6", 1.1),
      navCircle(12, 12, 1.6, "#FFE680"),
    ],
  },
  help: {
    label: "平安京问心玉牌 ✓",
    pageTitle: "帮助",
    paths: ["M9.7 10.6a2.4 2.4 0 1 1 3.7 2c-.9.55-1.4 1.05-1.4 2"],
    layers: [
      navPath("M12 2v2.2", "#C9332B", 1.6),
      navCircle(12, 12.8, 8.8, "#FAF0DA", "#B68B4C", 1.3),
      navCircle(12, 12.8, 6.8, "#2A4C7D", "#E5B952", 1.2),
      navPath(
        "M9.7 10.6a2.4 2.4 0 1 1 3.7 2c-.9.55-1.4 1.05-1.4 2",
        "#FFF6DF",
        2,
      ),
      navCircle(12, 17.1, 1.2, "#F2C85B"),
    ],
  },
} as const;
