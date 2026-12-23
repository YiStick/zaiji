/** @file 为历史记录和成长回顾提供基于 @zaiji/ui Dialog 的模态弹框。 */
import type { ReactNode } from 'react';
import { Dialog } from '@zaiji/ui';

/** ArchiveDialog 的输入与交互契约，各字段保留业务说明。 */
interface ArchiveDialogProps {
  /** 角色或弹框标题。 */
  title: string;
  /** 标题上方的说明。 */
  caption: string;
  /** 关闭弹框的方法。 */
  close: () => void;
  /** 弹框主体内容。 */
  children: ReactNode;
}

/**
 * 展示档案弹框；关闭按钮与 Escape 均返回调用处。
 * @param props 弹框标题、内容及关闭回调。
 * @returns 模态对话框。
 */
export function ArchiveDialog({ title, caption, close, children }: ArchiveDialogProps) {
  return (
    <Dialog
      open
      title={title}
      headerEyebrow={caption}
      size="lg"
      closeLabel="关闭"
      className="archive-dialog"
      onClose={close}
    >
      {children}
    </Dialog>
  );
}
