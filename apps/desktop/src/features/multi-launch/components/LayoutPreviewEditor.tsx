/** @file 展开放大后的排列预览，供用户精细拖动。 */
import type { ReactNode } from 'react';
import { Button, Dialog } from '@zaiji/ui';

/** LayoutPreviewEditor 的输入与交互契约，各字段保留业务说明。 */
interface LayoutPreviewEditorProps {
  /** 当前显示器选择与预览内容。 */ children: ReactNode;
  /** 退出放大视图，不撤销已保存的位置。 */ onClose: () => void;
}

/** 以模态弹框展示同一布局预览，关闭后保留已经应用的调整。
 * @param props 显示内容及关闭回调。
 * @returns 可通过按钮或 Escape 关闭的编辑窗口。
 */
export function LayoutPreviewEditor({ children, onClose }: LayoutPreviewEditorProps) {
  return (
    <Dialog
      open
      onClose={onClose}
      title="放大编辑排列"
      size="xl"
      closeLabel="关闭"
      className="multi-preview-editor"
      footer={
        <Button variant="secondary" size="sm" onClick={onClose}>
          完成
        </Button>
      }
    >
      {children}
    </Dialog>
  );
}
