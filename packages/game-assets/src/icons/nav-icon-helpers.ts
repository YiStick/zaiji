/** @file 23 页和风导航图标公共类型契约与 SVG 图层节点构造器。 */

/** 23 枚全站页面和风导航图标标识。 */
export type GameNavIconName =
  | "workbench"
  | "growth-group"
  | "growth-calendar"
  | "realm-card-synthesis"
  | "shikigami-recommendations"
  | "account-read"
  | "multi-launch"
  | "analysis-group"
  | "assets"
  | "team-presets"
  | "soul-calculator"
  | "soul-analysis"
  | "soul-discard"
  | "lineup-group"
  | "lineup-recommendations"
  | "lineup-configurations"
  | "creator-recommendations"
  | "toolbox-group"
  | "fengmo"
  | "virtual-location"
  | "desktop-pet"
  | "settings"
  | "help";

/** 单个和风矢量图层元素描述。 */
export interface NavSvgLayer {
  readonly tag: "path" | "rect" | "circle" | "ellipse" | "polygon";
  readonly attrs: Readonly<Record<string, string | number>>;
  readonly transform?: string;
}

/** 单个和风导航图标完整元数据（兼顾精修彩色和风图层与游戏原图直用）。 */
export interface GameNavIconDef {
  readonly label: string;
  readonly pageTitle: string;
  readonly paths: readonly string[];
  readonly layers: readonly NavSvgLayer[];
  readonly assetPath?: string;
  readonly vaultHalo?: boolean;
}

/** 构造 path 图层节点。 */
export function navPath(
  d: string,
  stroke = "none",
  strokeWidth = 1.3,
  fill = "none",
  transform?: string,
): NavSvgLayer {
  return { tag: "path", attrs: { d, stroke, strokeWidth, fill }, transform };
}

/** 构造 rect 图层节点。 */
export function navRect(
  x: number,
  y: number,
  width: number,
  height: number,
  rx: number,
  fill: string,
  stroke = "none",
  strokeWidth = 1,
  transform?: string,
): NavSvgLayer {
  return {
    tag: "rect",
    attrs: { x, y, width, height, rx, fill, stroke, strokeWidth },
    transform,
  };
}

/** 构造 circle 图层节点。 */
export function navCircle(
  cx: number,
  cy: number,
  r: number,
  fill: string,
  stroke = "none",
  strokeWidth = 1,
): NavSvgLayer {
  return { tag: "circle", attrs: { cx, cy, r, fill, stroke, strokeWidth } };
}
