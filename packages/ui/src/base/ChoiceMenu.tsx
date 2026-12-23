/** @file 替代原生 select 的 Portal 全键盘单选/多选下拉原语（支持分组、前置图标、视口防裁切与多选批量栏）。 */
import { useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { UiIcon } from "../icons/UiIcon.tsx";
import { ChoiceMenuList, type ChoiceOption } from "./choice-menu-list.tsx";
import { useChoiceMenuState } from "./use-choice-menu.ts";

export type { ChoiceOption };

/** 单选或通用 ChoiceMenu 属性。 */
export interface ChoiceMenuProps<T extends string = string> {
  /** 单选模式下当前值（多选时可省略）。 */
  readonly value?: T;
  /** 单选变更回调。 */
  readonly onChange?: (next: T) => void;
  /** 多选模式开关。 */
  readonly multiple?: boolean;
  /** 多选模式下已选值数组。 */
  readonly values?: readonly T[];
  /** 多选变更回调。 */
  readonly onValuesChange?: (next: T[]) => void;
  /** 候选项列表。 */
  readonly options: readonly ChoiceOption<T>[];
  /** 未选中占位文案。 */
  readonly placeholder?: string;
  /** 没有任何选项时的展示文案。 */
  readonly emptyText?: string;
  /** 无障碍标签。 */
  readonly ariaLabel?: string;
  /** 标准 aria-label 兼容别名。 */
  readonly "aria-label"?: string;
  /** 触发控件关联 id。 */
  readonly id?: string;
  /** 尺寸档位：'sm' 紧凑或 'md' 默认。 */
  readonly size?: "sm" | "md";
  /** 弹层最大滚动高度（像素），默认 260。 */
  readonly maxHeight?: number;
  /** 多选模式下是否在顶部显示「全选/清空」栏，默认 false。 */
  readonly showBatchActions?: boolean;
  /** 自定义已选项摘要格式化函数。 */
  readonly summaryFormatter?: (
    selected: readonly ChoiceOption<T>[],
  ) => ReactNode;
  /** 禁用态。 */
  readonly disabled?: boolean;
  /** 外层容器附加类名。 */
  readonly className?: string;
}

/** 渲染基于 Portal 与边界避障定位的单/多选下拉菜单。 */
export function ChoiceMenu<T extends string = string>({
  value,
  onChange,
  multiple = false,
  values = [],
  onValuesChange,
  options,
  placeholder = "请选择",
  emptyText,
  ariaLabel,
  "aria-label": ariaLabelProp,
  id,
  size = "md",
  maxHeight = 260,
  showBatchActions = false,
  summaryFormatter,
  disabled = false,
  className,
}: ChoiceMenuProps<T>) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const isDisabled = disabled || options.length === 0;
  const resolvedAriaLabel = ariaLabel ?? ariaLabelProp;

  const toggleSelect = (opt: ChoiceOption<T>): void => {
    if (opt.disabled) return;
    if (multiple) {
      const exists = values.includes(opt.value);
      const next = exists
        ? values.filter((v) => v !== opt.value)
        : [...values, opt.value];
      onValuesChange?.(next);
    } else {
      onChange?.(opt.value);
      state.setOpen(false);
      triggerRef.current?.focus();
    }
  };

  const state = useChoiceMenuState({
    options,
    isDisabled,
    maxHeight,
    wrapRef,
    triggerRef,
    menuRef,
    onToggleOption: toggleSelect,
  });

  const selectedList = multiple
    ? options.filter((o) => values.includes(o.value))
    : options.filter((o) => o.value === value);
  const singleSelected = !multiple ? selectedList[0] : undefined;
  const summaryNode: ReactNode =
    options.length === 0 && emptyText
      ? emptyText
      : summaryFormatter
        ? summaryFormatter(selectedList)
        : multiple
          ? values.length > 0
            ? `已选 ${values.length} 项`
            : placeholder
          : (singleSelected?.label ?? placeholder);

  return (
    <div
      ref={wrapRef}
      onKeyDown={state.handleKeyDown}
      className={className}
      style={{ position: "relative", display: "inline-block", minWidth: 120 }}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={state.open}
        aria-label={resolvedAriaLabel}
        disabled={isDisabled}
        onClick={() => state.setOpen((prev) => !prev)}
        data-size={size}
        data-disabled={isDisabled || undefined}
        className="z-input-shell z-focusable"
        style={{
          width: "100%",
          justifyContent: "space-between",
          cursor: isDisabled ? "not-allowed" : "pointer",
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            minWidth: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {singleSelected?.leading}
          <span
            style={{
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {summaryNode}
          </span>
        </span>
        <UiIcon name={state.open ? "chevron-up" : "chevron-down"} size="xs" />
      </button>

      {state.open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={resolvedAriaLabel}
            aria-multiselectable={multiple || undefined}
            className="z-choice-menu"
            style={{
              top: state.coords.top,
              left: state.coords.left,
              minWidth: state.coords.width,
              maxHeight,
            }}
          >
            <ChoiceMenuList
              options={options}
              multiple={multiple}
              value={value}
              values={values}
              activeIndex={state.activeIndex}
              showBatchActions={showBatchActions}
              onHoverIndex={state.setActiveIndex}
              onSelectOption={toggleSelect}
              onSelectAll={() =>
                onValuesChange?.(
                  options.filter((o) => !o.disabled).map((o) => o.value),
                )
              }
              onClearAll={() => onValuesChange?.([])}
            />
          </div>,
          document.body,
        )}
    </div>
  );
}
