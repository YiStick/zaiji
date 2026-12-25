/** @file 桌崽扇形右键菜单专属精修彩色和风矢量图标字典（10 枚：主扇面 7 动作 + 图鉴与多开子项）。 */
import {
  NAV_ICONS_PART_A,
  navCircle,
  navPath,
  navRect,
  type NavSvgLayer,
} from "./nav-icons-a.ts";
import { NAV_ICONS_PART_C, navPoly } from "./nav-icons-c.ts";

/** 桌崽右键菜单和风图标稳定标识（涵盖主扇面与二级子扇面全动作）。 */
export type PetMenuIconName =
  | "workbench"
  | "fengmo"
  | "switch"
  | "gallery"
  | "multi-launch"
  | "multi-front"
  | "hide"
  | "quit"
  | "preset-start"
  | "preset-close";

/** 带稳定唯一键的矢量图层节点（避免 JSX 渲染使用数组下标作为 key）。 */
export interface PetMenuSvgLayer extends NavSvgLayer {
  /** 图层稳定键名。 */
  readonly id: string;
}

/** 单枚桌崽右键菜单和风图标元数据定义。 */
export interface PetMenuIconDef {
  /** 美术造型中文名称。 */
  readonly label: string;
  /** 对应桌崽菜单动作语义名称。 */
  readonly actionTitle: string;
  /** 24×24 视口内的多图层彩色和风矢量列表。 */
  readonly layers: readonly PetMenuSvgLayer[];
  /** 在黑曜暗色主题下是否启用外发光护晕以维持对比度。 */
  readonly vaultHalo?: boolean;
}

/**
 * 为静态图层列表绑定稳定唯一键名。
 * @param prefix 图标名称前缀。
 * @param layers 原始 SVG 图层数组。
 * @returns 带唯一 id 字段的图层只读数组。
 */
function tagLayers(
  prefix: string,
  layers: readonly NavSvgLayer[],
): readonly PetMenuSvgLayer[] {
  return layers.map((layer, order) => ({
    ...layer,
    id: `${prefix}-${layer.tag}-${order + 1}`,
  }));
}

/** 全量 10 枚桌崽右键菜单精修彩色和风图标字典（与 23 页和风导航图标同色板同笔触）。 */
export const PET_MENU_ICONS: Readonly<Record<PetMenuIconName, PetMenuIconDef>> =
  {
    workbench: {
      label: "庭院鸟居",
      actionTitle: "打开工作台",
      vaultHalo: true,
      layers: tagLayers("workbench", NAV_ICONS_PART_A.workbench.layers),
    },
    fengmo: {
      label: "逢魔灯笼与密信",
      actionTitle: "逢魔答题小窗",
      vaultHalo: true,
      layers: tagLayers("fengmo", NAV_ICONS_PART_C.fengmo.layers),
    },
    switch: {
      label: "瓷白狐面星芒",
      actionTitle: "形象与模型",
      layers: tagLayers("switch", [
        navPath(
          "M4.5 5 8.5 8.8c1.3-.35 3.5-.35 4.8 0L17.3 5c.8 2.8.85 5.4.45 7.8-.45 3.6-3.45 6.3-6.85 7.9-3.4-1.6-6.4-4.3-6.85-7.9-.4-2.4-.35-5 .45-7.8Z",
          "#302348",
          1.35,
          "#FFFDF9",
        ),
        navPath(
          "M6.7 13.1c.7 1 1.65 1.35 2.7 1.05M15.1 13.1c-.7 1-1.65 1.35-2.7 1.05",
          "#C81E52",
          1.7,
        ),
        navPath("M5.8 7 7.5 8.8M16 7 14.3 8.8", "#C81E52", 1.4),
        navCircle(10.9, 11, 1.15, "#E5B952"),
        navPath(
          "M19.8 2.4l.65 1.75 1.75.65-1.75.65-.65 1.75-.65-1.75-1.75-.65 1.75-.65.65-1.75Z",
          "#9D6B1A",
          0.6,
          "#F5CE67",
        ),
        navCircle(19.5, 18.2, 1.05, "#F5CE67", "#9D6B1A", 0.55),
      ]),
    },
    gallery: {
      label: "和风式神绘卷",
      actionTitle: "模型管理与图鉴",
      layers: tagLayers("gallery", [
        navRect(4.6, 5.4, 14.8, 13.2, 1, "#FFF6E3", "#B68B4C", 1.25),
        navPath("M5.2 7.4h13.6M5.2 16.6h13.6", "#E5B952", 0.95),
        navRect(2.2, 4, 2.8, 16, 1.2, "#5A3342", "#2D1A22", 0.9),
        navRect(19, 4, 2.8, 16, 1.2, "#5A3342", "#2D1A22", 0.9),
        navCircle(12, 12, 3.1, "#FCE6D4", "#C9332B", 1.1),
        navPath(
          "M12 9.7l.75 1.65 1.65.75-1.65.75-.75 1.65-.75-1.65-1.65-.75 1.65-.75.75-1.65Z",
          "none",
          0,
          "#C9332B",
        ),
      ]),
    },
    "multi-launch": {
      label: "障子双屏风",
      actionTitle: "一键启停多开",
      layers: tagLayers(
        "multi-launch",
        NAV_ICONS_PART_A["multi-launch"].layers,
      ),
    },
    "multi-front": {
      label: "叠屏令置前",
      actionTitle: "前置多开窗口",
      layers: tagLayers("multi-front", [
        navRect(2.8, 8.2, 11.4, 12.2, 1.4, "#EFE2CC", "#9B6D47", 1.3),
        navPath("M2.8 12.8h11.4M8.5 8.2v12.2", "#C9A57C", 0.9),
        navRect(8.6, 3.6, 12.6, 13.4, 1.6, "#FFF9EE", "#7E4E31", 1.35),
        navPath("M9.6 6.8h10.6", "#C9332B", 1.9),
        navPath("M14.9 14.9V9.3M12.3 11.8l2.6-2.6 2.6 2.6", "#C9332B", 1.8),
      ]),
    },
    hide: {
      label: "静休眠月流云",
      actionTitle: "暂时收起桌宠",
      vaultHalo: true,
      layers: tagLayers("hide", [
        navCircle(12, 11.2, 8.6, "#332852", "#D9AE56", 1.25),
        navPath(
          "M12.8 5.6A4.8 4.8 0 1 0 16.1 11.6A3.7 3.7 0 0 1 12.8 5.6Z",
          "#A66E14",
          0.7,
          "#F7D36E",
        ),
        navCircle(16.4, 7.4, 0.95, "#FFF6D6"),
        navPath(
          "M6.2 19.6h11.2a2.4 2.4 0 0 0 .3-4.8 3.3 3.3 0 0 0-6.2-1 2.8 2.8 0 0 0-5.1 1.2 2.3 2.3 0 0 0-.2 4.6Z",
          "#7D6A8A",
          1.1,
          "#FFF8EC",
        ),
      ]),
    },
    quit: {
      label: "朱印离庭封印",
      actionTitle: "退出崽记",
      layers: tagLayers("quit", [
        navRect(3.4, 3.4, 17.2, 17.2, 4.2, "#C9332B", "#7F1B15", 1.3),
        navRect(5.4, 5.4, 13.2, 13.2, 2.6, "none", "#F5CE67", 0.9),
        navPath("M8.8 8.8l6.4 6.4M15.2 8.8l-6.4 6.4", "#FFF8EC", 2.2),
      ]),
    },
    "preset-start": {
      label: "鎏金启阵玉牌",
      actionTitle: "启动与补启多开方案",
      vaultHalo: true,
      layers: tagLayers("preset-start", [
        navCircle(12, 12, 8.8, "#2A5B9E", "#E5B952", 1.35),
        navCircle(12, 12, 6.4, "none", "#7CC0F2", 0.75),
        navPoly("9.8,8.2 16.6,12 9.8,15.8", "#FFF7E8", "#F5CE67", 0.9),
      ]),
    },
    "preset-close": {
      label: "朱印收窗封印",
      actionTitle: "关闭运行中多开方案",
      layers: tagLayers("preset-close", [
        navCircle(12, 12, 8.8, "#C9332B", "#F5CE67", 1.3),
        navRect(8.5, 8.5, 7, 7, 1.3, "#FFF8EC", "#8C1F19", 0.8),
      ]),
    },
  };

/** 全部 10 枚桌崽右键菜单和风图标名称有序列表。 */
export const PET_MENU_ICON_NAMES = /*#__PURE__*/ Object.keys(
  PET_MENU_ICONS,
) as readonly PetMenuIconName[];
