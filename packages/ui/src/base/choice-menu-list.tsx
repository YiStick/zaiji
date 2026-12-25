/** @file ChoiceMenu 下拉列表内容：负责选项分组、前置节点、空匹配提示与多选批量操作栏。 */
import { UiIcon } from "../icons/UiIcon.tsx";
import { Button } from "./Button.tsx";
import type { ChoiceOption } from "./choice-menu-helpers.ts";

/** ChoiceMenuList 内部属性。 */
export interface ChoiceMenuListProps<T extends string = string> {
  readonly options: readonly ChoiceOption<T>[];
  readonly multiple: boolean;
  readonly value?: T;
  readonly values: readonly T[];
  readonly activeIndex: number;
  readonly showBatchActions: boolean;
  readonly noMatchText: string;
  readonly onHoverIndex: (index: number) => void;
  readonly onSelectOption: (option: ChoiceOption<T>) => void;
  readonly onSelectAll?: () => void;
  readonly onClearAll?: () => void;
}

/** 渲染分组感知、带空态提示与可选多选批量栏的选项清单。 */
export function ChoiceMenuList<T extends string = string>({
  options,
  multiple,
  value,
  values,
  activeIndex,
  showBatchActions,
  noMatchText,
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
      {options.length === 0 ? (
        <div className="z-choice-empty" role="status">
          {noMatchText}
        </div>
      ) : (
        options.map((opt, idx) => {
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
        })
      )}
    </>
  );
}
