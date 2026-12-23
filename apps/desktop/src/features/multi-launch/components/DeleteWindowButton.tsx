/** @file 卡片右上角的删除窗口图标，悬停及键盘聚焦显示操作或禁用原因。 */
import { useId } from 'react';
import { IconButton } from '@zaiji/ui';

/** DeleteWindowButton 的输入与交互契约，各字段保留业务说明。 */
interface DeleteWindowButtonProps {
  /** 运行、状态未知或忙碌时不可删除。 */ disabled: boolean;
  /** 正常操作名称或不能删除的具体原因。 */ hint: string;
  /** 请求确认，不能直接删除窗口配置。 */ onClick: () => void;
}

/** 提供可访问的图标按钮，点击仅请求打开二次确认框。
 * @param props 禁用状态、提示说明和请求删除回调。
 * @returns 带悬停提示的删除入口。
 */
export function DeleteWindowButton({ disabled, hint, onClick }: DeleteWindowButtonProps) {
  /** 每张卡片拥有独立说明，供辅助设备读取。 */
  const hintId = useId();
  return (
    <span className="multi-delete-control">
      <IconButton
        className="multi-delete"
        label="删除窗口"
        icon="trash"
        variant="ghost"
        size="sm"
        shape="default"
        aria-describedby={hintId}
        disabled={disabled}
        onClick={onClick}
      />
      <span id={hintId} role="tooltip" className="multi-delete-tooltip">
        {hint}
      </span>
    </span>
  );
}
