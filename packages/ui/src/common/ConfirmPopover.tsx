/** @file 轻量破坏性操作就地二次确认浮泡 ConfirmPopover。 */
import { useState, type ReactNode } from "react";
import { Button } from "../base/Button.tsx";
import { Popover } from "./Popover.tsx";

/** ConfirmPopover 轻量破坏性二次确认浮泡属性。 */
export interface ConfirmPopoverProps {
  /** 确认浮泡标题。 */
  readonly title: ReactNode;
  /** 可选风险说明正文。 */
  readonly description?: ReactNode;
  /** 明确复述动作的确认按钮文案（如「移除规则」）。 */
  readonly confirmLabel: string;
  /** 取消按钮文案，默认「取消」。 */
  readonly cancelLabel?: string;
  /** 是否使用危险红色主按钮，默认 true。 */
  readonly danger?: boolean;
  /** 确认点击回调。 */
  readonly onConfirm: () => void;
  /** 触发浮泡展开的锚点元素。 */
  readonly trigger: ReactNode;
}

/**
 * 渲染就地弹出的二次确认浮泡。
 * @param props 二次确认标题、操作文案与回调。
 * @returns 包装后的 Popover 确认组件。
 */
export function ConfirmPopover({
  title,
  description,
  confirmLabel,
  cancelLabel = "取消",
  danger = true,
  onConfirm,
  trigger,
}: ConfirmPopoverProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger={trigger}
      content={
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 10,
            minWidth: 220,
          }}
        >
          <div style={{ fontWeight: 600, fontSize: "var(--z-type-group)" }}>
            {title}
          </div>
          {description && (
            <div
              style={{
                fontSize: "var(--z-type-meta)",
                color: "var(--z-text-2)",
              }}
            >
              {description}
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setOpen(false)}
            >
              {cancelLabel}
            </Button>
            <Button
              size="sm"
              variant={danger ? "danger" : "primary"}
              onClick={() => {
                setOpen(false);
                onConfirm();
              }}
            >
              {confirmLabel}
            </Button>
          </div>
        </div>
      }
    />
  );
}
