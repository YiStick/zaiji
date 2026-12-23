/** @file 121 枚通用功能矢量图标统一注册表与无障碍自适应渲染组件。 */
import type { CSSProperties } from "react";
import { BASIC_ICONS_PART_A } from "./basic-icons-a.ts";
import { BASIC_ICONS_PART_B } from "./basic-icons-b.ts";
import { DESKTOP_ICONS } from "./desktop-icons.ts";
import { STRATEGY_ICONS } from "./strategy-icons.ts";
import {
  UI_ICON_SIZE_PX,
  type SvgGlyphSpec,
  type UiIconSize,
} from "./types.ts";
import { WORKFLOW_ICONS } from "./workflow-icons.ts";

/** 全量 121 枚通用功能 SVG 图标字典（61 基础交互 + 20 工具流转 + 20 策略统计 + 20 桌面端）。 */
export const UI_ICONS_CATALOG = {
  ...BASIC_ICONS_PART_A,
  ...BASIC_ICONS_PART_B,
  ...WORKFLOW_ICONS,
  ...STRATEGY_ICONS,
  ...DESKTOP_ICONS,
} as const satisfies Record<string, SvgGlyphSpec>;

/** 121 枚通用功能图标名称联合类型。 */
export type UiIconName = keyof typeof UI_ICONS_CATALOG;

/** 全部通用功能图标名称只读列表（供图标检索器与预览台枚举）。 */
export const UI_ICON_NAMES = /*#__PURE__*/ Object.keys(
  UI_ICONS_CATALOG,
) as readonly UiIconName[];

/** 通用矢量图标组件属性。 */
export interface UiIconProps {
  /** 图标键名。 */
  readonly name: UiIconName;
  /** 标准尺寸档位或自定义像素值，默认 'sm' (16px)。 */
  readonly size?: UiIconSize | number;
  /** 独立呈现时提供的无障碍语义标签；省略则视为伴随文字的装饰图标（aria-hidden="true"）。 */
  readonly label?: string;
  /** 附加 CSS 类名。 */
  readonly className?: string;
  /** 附加内联样式。 */
  readonly style?: CSSProperties;
}

/**
 * 渲染随三大设计风格自适应笔触粗细的通用矢量图标。
 * @param props 图标名称、尺寸与无障碍标签。
 * @returns SVG 元素。
 */
export function UiIcon({
  name,
  size = "sm",
  label,
  className,
  style,
}: UiIconProps) {
  const glyph: SvgGlyphSpec = UI_ICONS_CATALOG[name];
  const px = typeof size === "number" ? size : UI_ICON_SIZE_PX[size];
  const a11yProps = label
    ? ({ role: "img", "aria-label": label } as const)
    : ({ "aria-hidden": true } as const);

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      className={className ? `z-icon ${className}` : "z-icon"}
      style={{
        strokeWidth: "var(--z-icon-stroke, 1.75)",
        flexShrink: 0,
        ...style,
      }}
      {...a11yProps}
    >
      {glyph.rects?.map(([x, y, w, h, rx], idx) => (
        <rect key={`r-${idx}`} x={x} y={y} width={w} height={h} rx={rx} />
      ))}
      {glyph.polygons?.map((pts, idx) => (
        <polygon key={`pg-${idx}`} points={pts} />
      ))}
      {glyph.paths?.map((d, idx) => (
        <path key={`p-${idx}`} d={d} />
      ))}
      {glyph.circles?.map(([cx, cy, r, fillMode], idx) => (
        <circle
          key={`c-${idx}`}
          cx={cx}
          cy={cy}
          r={r}
          fill={
            fillMode === "current"
              ? "currentColor"
              : fillMode === "surface"
                ? "var(--z-bg-surface)"
                : "none"
          }
        />
      ))}
    </svg>
  );
}
