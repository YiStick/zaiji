/** @file 通用问号悬浮说明组件 HelpTooltip（基于 Popover + IconButton，支持悬停、聚焦与点击切换）。 */
import { useId, useState, type ReactNode } from "react";
import { IconButton } from "../base/IconButton.tsx";
import type { FloatingPlacement } from "./floating-position.ts";
import { Popover } from "./Popover.tsx";

/** HelpTooltip 组件属性。 */
export interface HelpTooltipProps {
  /** 触发按钮的无障碍说明（如「查看高 DPI 清晰显示说明」）。 */
  readonly label: string;
  /** 可选气泡顶部标题。 */
  readonly title?: ReactNode;
  /** 分段说明正文列表。 */
  readonly lines: readonly ReactNode[];
  /** 首选弹出方位，默认 'top'。 */
  readonly placement?: FloatingPlacement;
  /** 浮层最大宽度，默认 300px。 */
  readonly maxWidth?: number;
  /** 附加浮层类名。 */
  readonly className?: string;
}

/**
 * 渲染紧凑问号触发按钮与视口自适应悬浮说明气泡，避免滚动容器或弹窗裁切。
 * @param props 无障碍标签、标题、段落列表与方位配置。
 * @returns 带 Portal 气泡的问号提示控件。
 */
export function HelpTooltip({
  label,
  title,
  lines,
  placement = "top",
  maxWidth = 300,
  className,
}: HelpTooltipProps) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  return (
    <Popover
      id={tooltipId}
      open={open}
      onOpenChange={setOpen}
      triggerMode="hover"
      role="tooltip"
      placement={placement}
      maxWidth={maxWidth}
      className={className}
      trigger={
        <IconButton
          label={label}
          title={label}
          size="xs"
          variant="secondary"
          shape="circle"
          aria-expanded={open}
          aria-describedby={open ? tooltipId : undefined}
          customIcon={
            <span
              aria-hidden="true"
              style={{ fontWeight: 700, fontSize: 12, lineHeight: 1 }}
            >
              ?
            </span>
          }
          onClick={(event) => {
            event.stopPropagation();
            setOpen((prev) => !prev);
          }}
        />
      }
      content={
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 6,
            fontSize: "var(--z-type-meta)",
            lineHeight: 1.5,
            color: "var(--z-text-2)",
          }}
        >
          {title && (
            <strong
              style={{
                fontSize: "var(--z-type-control)",
                color: "var(--z-text-1)",
              }}
            >
              {title}
            </strong>
          )}
          {lines.map((line, index) => (
            <p key={index} style={{ margin: 0 }}>
              {line}
            </p>
          ))}
        </div>
      }
    />
  );
}
