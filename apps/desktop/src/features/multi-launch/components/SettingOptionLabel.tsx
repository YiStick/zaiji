/** @file 复选框标签与共享问号说明的并排包装器，避免点击问号误触勾选。 */
import { Checkbox, HelpTooltip } from '@zaiji/ui';
import type { SettingHelpItem } from '../model/setting-help-copy';

/** SettingOptionLabel 的输入契约。 */
interface SettingOptionLabelProps {
  /** 选项显示名称，同时作为复选框可访问名称。 */
  readonly text: string;
  /** 复选框当前勾选状态。 */
  readonly checked: boolean;
  /** 是否禁用勾选操作。 */
  readonly disabled?: boolean;
  /** 勾选状态变更回调。 */
  readonly onChange: (checked: boolean) => void;
  /** 关联的问号悬浮说明内容。 */
  readonly help: SettingHelpItem;
}

/** 将复选框标签与独立问号按钮并排展示，确保点击问号不会切换勾选状态。
 * @param props 选项文本、勾选状态、变更回调及问号说明。
 * @returns 并排布局的设置选项行内项。
 */
export function SettingOptionLabel({
  text,
  checked,
  disabled = false,
  onChange,
  help,
}: SettingOptionLabelProps) {
  return (
    <span className="multi-option-item">
      <Checkbox
        className="multi-selection"
        label={text}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
      />
      <HelpTooltip label={help.label} title={help.title} lines={help.lines} />
    </span>
  );
}
