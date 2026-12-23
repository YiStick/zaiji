/** @file 计算器可关闭的模态弹框，基于 @zaiji/ui Dialog 统一管理遮罩、ESC 与焦点恢复。 */
import type { ReactNode } from 'react';
import { Dialog } from '@zaiji/ui';

/** 对话框内容及关闭动作。 */
interface CalculatorDialogProps {
  /** 可访问标题及内容。 */
  readonly title: string;
  readonly children: ReactNode;
  /** 宽结果模式和关闭操作。 */
  readonly wide?: boolean;
  readonly onClose: () => void;
}

/** 展示模态内容。@param props 标题、内容与关闭操作。@returns 应用主题内的顶层对话框。 */
export function CalculatorDialog({ title, children, wide, onClose }: CalculatorDialogProps) {
  return (
    <Dialog
      open
      title={title}
      size={wide ? 'xl' : 'lg'}
      closeLabel={`关闭${title}`}
      className={`calculator-dialog${wide ? ' calculator-dialog-wide' : ''}`}
      bodyClassName="calculator-dialog-body"
      onClose={onClose}
    >
      {children}
    </Dialog>
  );
}
