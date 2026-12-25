/** @file 计算器可关闭的模态弹框，基于 @zaiji/ui Dialog 统一管理 2xl 超宽档位、遮罩、ESC 与焦点恢复。 */
import type { ReactNode } from 'react';
import { Dialog } from '@zaiji/ui';

/** 对话框内容及关闭动作。 */
interface CalculatorDialogProps {
  /** 可访问标题、副标题与正文内容。 */
  readonly title: string;
  readonly description?: ReactNode;
  readonly children: ReactNode;
  /** 可选底部动作栏节点。 */
  readonly footer?: ReactNode;
  /** 超宽结果模式（采用 @zaiji/ui Dialog 2xl 档位）和关闭操作。 */
  readonly wide?: boolean;
  readonly onClose: () => void;
}

/** 展示模态内容。@param props 标题、内容、底栏与关闭操作。@returns 应用主题内的顶层对话框。 */
export function CalculatorDialog({
  title,
  description,
  children,
  footer,
  wide,
  onClose,
}: CalculatorDialogProps) {
  return (
    <Dialog
      open
      title={title}
      description={description}
      footer={footer}
      size={wide ? '2xl' : 'lg'}
      closeLabel={`关闭${title}`}
      className={`calculator-dialog${wide ? ' calculator-dialog-wide' : ''}`}
      bodyClassName="calculator-dialog-body"
      onClose={onClose}
    >
      {children}
    </Dialog>
  );
}
