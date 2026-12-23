/** @file @zaiji/ui 通用矢量图标尺寸阶梯、分组分类与几何图元描述契约。 */

/** 5 档标准图标尺寸标识（xs 14 / sm 16 / md 20 / lg 24 / xl 40px）。 */
export type UiIconSize = "xs" | "sm" | "md" | "lg" | "xl";

/** 图标尺寸标识到像素边长的映射表。 */
export const UI_ICON_SIZE_PX: Readonly<Record<UiIconSize, number>> = {
  xs: 14,
  sm: 16,
  md: 20,
  lg: 24,
  xl: 40,
} as const;

/** 120 枚通用功能图标所属的四大能力分组。 */
export type UiIconGroup = "basic" | "workflow" | "strategy" | "desktop";

/** 四大创作者内容平台标识。 */
export type CreatorPlatformId = "bilibili" | "douyin" | "xiaohongshu" | "weibo";

/** 24×24 视口内的纯数据几何矢量描述（由 UiIcon 纯 React JSX 渲染，零 HTML 拼接）。 */
export interface SvgGlyphSpec {
  /** 图标中文可读名称（供预览站检索与无障碍回退提示）。 */
  readonly label: string;
  /** 所属功能分组。 */
  readonly group: UiIconGroup;
  /** 描边路径 d 列表。 */
  readonly paths?: readonly string[];
  /** 圆角矩形 [x, y, width, height, rx?] 列表。 */
  readonly rects?: readonly (readonly [
    number,
    number,
    number,
    number,
    number?,
  ])[];
  /** 圆形 [cx, cy, r, fillMode?] 列表（fillMode: 'current' 实心点 | 'surface' 表面遮罩圆）。 */
  readonly circles?: readonly (readonly [
    number,
    number,
    number,
    ("current" | "surface")?,
  ])[];
  /** 多边形顶点坐标串列表。 */
  readonly polygons?: readonly string[];
}
