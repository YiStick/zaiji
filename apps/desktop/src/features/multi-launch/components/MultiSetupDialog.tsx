/** @file 将游戏目录、画面和账号设置统一为顶部入口及原生弹框。 */
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Button, Dialog } from '@zaiji/ui';

/** 顶部入口只摘要已知设置，其内容在弹框内可用。 */
interface MultiSetupDialogProps {
  /** 按钮和弹框共用的名称。 */
  readonly title: string;
  /** 当前摘要及可选状态。摘要过长时可以在弹框内查看原文。 */
  readonly summary: string;
  readonly status?: string;
  /** 常驻页切走时关闭原生模态框。 */
  readonly active: boolean;
  /** 档案列表使用较宽弹框；提交期间可保护关闭动作。 */
  readonly wide?: boolean;
  readonly busy?: boolean;
  /** 弹框实际可见态变更回调，供内部高开销诊断轮询按需启停。 */
  readonly onOpenChange?: (open: boolean) => void;
  /** 已有表单在关闭后继续保留状态。 */
  readonly children: ReactNode;
}

/** 打开一项多开设置。@param props 入口摘要和现有表单。@returns 等高设置入口及其弹框。 */
export function MultiSetupDialog({
  title,
  summary,
  status,
  active,
  wide,
  busy,
  onOpenChange,
  children,
}: MultiSetupDialogProps) {
  /** open 为用户选择；summaryId 将摘要作为无障碍说明。 */
  const [open, setOpen] = useState(false);
  const summaryId = useId();
  const effectiveOpen = active && open;
  useEffect(() => {
    if (!active) setOpen(false);
  }, [active]);
  useEffect(() => {
    onOpenChange?.(effectiveOpen);
  }, [effectiveOpen, onOpenChange]);
  return (
    <>
      <Button
        size="auto"
        variant="ghost"
        className="panel multi-setup-entry"
        aria-label={title}
        aria-describedby={summaryId}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <span className="multi-setup-entry-label">
          <strong>{title}</strong>
          {status && <small>{status}</small>}
        </span>
        <span className="multi-setup-entry-summary" id={summaryId} title={summary}>
          {summary}
        </span>
        <span className="multi-setup-entry-arrow" aria-hidden="true">
          ›
        </span>
      </Button>
      <Dialog
        title={title}
        open={effectiveOpen}
        className="multi-panel multi-setup-dialog"
        size={wide ? 'xl' : 'lg'}
        closable={!busy}
        closeLabel="关闭"
        onClose={() => setOpen(false)}
      >
        {children}
      </Dialog>
    </>
  );
}
