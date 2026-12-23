/** @file ChoiceMenu 下拉列表内容：支持选项分组、前置节点、辅助说明与多选顶部全选/清空栏。 */
import type { ReactNode } from "react";
import { UiIcon } from "../icons/UiIcon.tsx";
import { Button } from "./Button.tsx";

/** 下拉候选项定义。 */
export interface ChoiceOption<T extends string = string> {
  /** 选项唯一标识。 */
  readonly value: T;
  /** 选项主展示节点。 */
  readonly label: ReactNode;
  /** 可选纯文本标签（用于无障碍或摘要回退）。 */
  readonly textLabel?: string;
  /** 可选所属分组标题（替代原生 optgroup）。 */
  readonly group?: string;
  /** 可选前置图标或头像节点。 */
  readonly leading?: ReactNode;
  /** 可选第二行辅助说明。 */
  readonly description?: string;
  /** 是否禁用该项。 */
  readonly disabled?: boolean;
}

/** ChoiceMenuList 内部属性。 */
export interface ChoiceMenuListProps<T extends string = string> {
  readonly options: readonly ChoiceOption<T>[];
  readonly multiple: boolean;
  readonly value?: T;
  readonly values: readonly T[];
  readonly activeIndex: number;
  readonly showBatchActions: boolean;
  readonly onHoverIndex: (index: number) => void;
  readonly onSelectOption: (option: ChoiceOption<T>) => void;
  readonly onSelectAll?: () => void;
  readonly onClearAll?: () => void;
}

/** 渲染分组感知与多选批量操作支持的选项清单。 */
export function ChoiceMenuList<T extends string = string>({
  options,
  multiple,
  value,
  values,
  activeIndex,
  showBatchActions,
  onHoverIndex,
  onSelectOption,
  onSelectAll,
  onClearAll,
}: ChoiceMenuListProps<T>) {
  const hasEnabled = options.some((opt) => !opt.disabled);
  let lastGroup: string | undefined;

  return (
    <>
      {multiple && showBatchActions && (
        <div className="z-choice-batch">
          <Button
            size="xs"
            variant="ghost"
            disabled={!hasEnabled}
            onClick={() => onSelectAll?.()}
          >
            全选
          </Button>
          <Button
            size="xs"
            variant="ghost"
            disabled={values.length === 0}
            onClick={() => onClearAll?.()}
          >
            清空
          </Button>
        </div>
      )}
      {options.map((opt, idx) => {
        const isSelected = multiple
          ? values.includes(opt.value)
          : opt.value === value;
        const showGroupHeader = Boolean(opt.group && opt.group !== lastGroup);
        if (opt.group) lastGroup = opt.group;
        return (
          <div key={opt.value}>
            {showGroupHeader && (
              <div role="presentation" className="z-choice-group">
                {opt.group}
              </div>
            )}
            <div
              role="option"
              aria-selected={isSelected}
              aria-disabled={opt.disabled || undefined}
              data-active={idx === activeIndex ? "true" : undefined}
              className="z-choice-option"
              onMouseEnter={() => onHoverIndex(idx)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onSelectOption(opt)}
            >
              <span className="z-choice-option-main">
                {opt.leading}
                <span className="z-choice-option-text">
                  <span>{opt.label}</span>
                  {opt.description && (
                    <span className="z-choice-option-desc">
                      {opt.description}
                    </span>
                  )}
                </span>
              </span>
              {isSelected && <UiIcon name="copied" size="xs" />}
            </div>
          </div>
        );
      })}
    </>
  );
}
