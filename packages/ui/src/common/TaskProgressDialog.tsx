/** @file 长耗时可取消任务进度弹框 TaskProgressDialog（基于 Dialog 与 ProgressBarBlock）。 */
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "../base/Button.tsx";
import { ProgressBarBlock } from "../base/ProgressBarBlock.tsx";
import { Dialog } from "./Dialog.tsx";
import type { DialogOriginPoint } from "./dialog-origin.ts";
import { NoticeBanner } from "./Notices.tsx";

/** TaskProgressDialog 长耗时任务进度弹框属性。 */
export interface TaskProgressDialogProps {
  readonly open: boolean;
  readonly title: ReactNode;
  readonly stageText: ReactNode;
  /** 0..100 百分比；与 value/max 均省略时显示不定长进度条。 */
  readonly percent?: number;
  /** 可选真实已完成量（与 max 组合使用，优先于 percent）。 */
  readonly value?: number;
  /** 可选真实总量。 */
  readonly max?: number;
  /** 进度条无障碍名称。 */
  readonly progressLabel?: string;
  /** 底部任务说明文字。 */
  readonly note?: ReactNode;
  /** 是否仍在运行（运行中锁定关闭并显示取消按钮，结束后可显示完成按钮），默认 true。 */
  readonly running?: boolean;
  /** 业务失败提示。 */
  readonly error?: ReactNode;
  /** 附加任务明细内容。 */
  readonly children?: ReactNode;
  /** 取消任务回调（提供时在运行阶段显示取消按钮）。 */
  readonly onCancel?: () => void;
  readonly cancelLabel?: string;
  /** 任务结束后的确认关闭回调。 */
  readonly onDismiss?: () => void;
  readonly dismissLabel?: string;
  /** 可选显式触发源点（透传至底层 Dialog）。 */
  readonly originPoint?: DialogOriginPoint | null;
}

/** 渲染读取快照或 Worker 求解专用的任务进度弹框。 */
export function TaskProgressDialog({
  open,
  title,
  stageText,
  percent,
  value,
  max,
  progressLabel = "任务进度",
  note,
  running = true,
  error,
  children,
  onCancel,
  cancelLabel = "取消任务",
  onDismiss,
  dismissLabel = "完成",
  originPoint,
}: TaskProgressDialogProps) {
  const [stopping, setStopping] = useState(false);

  useEffect(() => {
    if (!open || !running) setStopping(false);
  }, [open, running]);

  const resolvedValue = value !== undefined ? value : percent;
  const resolvedMax = value !== undefined ? (max ?? 100) : 100;
  const canClose = running ? Boolean(onCancel) : Boolean(onDismiss ?? onCancel);
  const handleClose = (): void => {
    if (!running && onDismiss) onDismiss();
    else onCancel?.();
  };

  const footer =
    (running && onCancel) || (!running && onDismiss) ? (
      <>
        {running && onCancel && (
          <Button
            size="sm"
            variant="secondary"
            disabled={stopping}
            loading={stopping}
            onClick={() => {
              setStopping(true);
              onCancel();
            }}
          >
            {stopping ? "正在收尾…" : cancelLabel}
          </Button>
        )}
        {!running && onDismiss && (
          <Button size="sm" variant="primary" onClick={onDismiss}>
            {dismissLabel}
          </Button>
        )}
      </>
    ) : undefined;

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      closable={canClose}
      size="sm"
      title={title}
      originPoint={originPoint}
      footer={footer}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <ProgressBarBlock
          label={stopping ? "正在取消并完成收尾…" : stageText}
          progressLabel={progressLabel}
          value={resolvedValue}
          max={resolvedMax}
          indeterminateText={running ? "处理中" : "已结束"}
          variant="plain"
        >
          {children}
        </ProgressBarBlock>
        {error && <NoticeBanner tone="danger">{error}</NoticeBanner>}
        {note && (
          <p
            style={{
              margin: 0,
              fontSize: "var(--z-type-meta)",
              color: "var(--z-text-2)",
              lineHeight: 1.5,
            }}
          >
            {note}
          </p>
        )}
      </div>
    </Dialog>
  );
}
