/** @file AntD Select showSearch 风格的顶框内联可输入搜索触发器（单框直输、已选项淡化占位、清空按钮与状态图标）。 */
import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { UiIcon } from "../icons/UiIcon.tsx";

/** 顶框可搜索组合框触发器属性。 */
export interface ChoiceComboboxTriggerProps {
  /** 可选输入框 id（用于绑定外部 label htmlFor）。 */
  readonly id?: string;
  /** 尺寸规格。 */
  readonly size: "sm" | "md";
  /** 下拉面板当前是否展开。 */
  readonly open: boolean;
  /** 是否处于禁用态。 */
  readonly isDisabled: boolean;
  /** 无障碍名称。 */
  readonly ariaLabel?: string;
  /** 单选已选项前置图标/头像节点。 */
  readonly leading?: ReactNode;
  /** 当前已选摘要节点。 */
  readonly summaryNode: ReactNode;
  /** 展开且无具体已选项时是否显示搜索占位文案。 */
  readonly showPlaceholder: boolean;
  /** 当前搜索关键字。 */
  readonly searchQuery: string;
  /** 搜索输入框占位文案。 */
  readonly searchPlaceholder: string;
  /** 外层触发容器引用（用于浮层定位）。 */
  readonly triggerRef: RefObject<HTMLDivElement | null>;
  /** 内联搜索输入框引用。 */
  readonly inputRef: RefObject<HTMLInputElement | null>;
  /** 展开弹层回调。 */
  readonly onOpen: () => void;
  /** 切换展开/收起回调（右侧图标点击）。 */
  readonly onToggle: () => void;
  /** 搜索词变更回调。 */
  readonly onSearchChange: (next: string) => void;
  /** 输入框键盘事件回调。 */
  readonly onSearchKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}

/** 渲染与普通选择框等高的单框内联可搜索组合框触发器。 */
export function ChoiceComboboxTrigger({
  id,
  size,
  open,
  isDisabled,
  ariaLabel,
  leading,
  summaryNode,
  showPlaceholder,
  searchQuery,
  searchPlaceholder,
  triggerRef,
  inputRef,
  onOpen,
  onToggle,
  onSearchChange,
  onSearchKeyDown,
}: ChoiceComboboxTriggerProps) {
  return (
    <div
      ref={triggerRef}
      data-size={size}
      data-open={open || undefined}
      data-disabled={isDisabled || undefined}
      className="z-input-shell z-focusable z-choice-trigger z-choice-combobox"
      onMouseDown={(event) => {
        if (isDisabled) return;
        const target = event.target as HTMLElement;
        if (
          target.closest(".z-choice-search-clear, .z-choice-combobox-toggle")
        ) {
          return;
        }
        if (target !== inputRef.current) {
          event.preventDefault();
          inputRef.current?.focus();
        }
      }}
      onClick={(event) => {
        if (isDisabled) return;
        const target = event.target as HTMLElement;
        if (
          target.closest(".z-choice-search-clear, .z-choice-combobox-toggle")
        ) {
          return;
        }
        inputRef.current?.focus();
        if (!open) onOpen();
      }}
    >
      <span className="z-choice-combobox-main">
        {!searchQuery && leading && (
          <span
            className="z-choice-combobox-leading"
            data-muted={open || undefined}
          >
            {leading}
          </span>
        )}
        <span className="z-choice-combobox-field">
          {!searchQuery && !showPlaceholder && (
            <span
              className="z-choice-combobox-value"
              data-muted={open || undefined}
            >
              {summaryNode}
            </span>
          )}
          <input
            ref={inputRef}
            id={id}
            type="text"
            role="combobox"
            autoComplete="off"
            aria-autocomplete="list"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-label={ariaLabel}
            disabled={isDisabled}
            value={searchQuery}
            placeholder={showPlaceholder ? searchPlaceholder : undefined}
            className="z-choice-combobox-input"
            onChange={(event) => {
              onSearchChange(event.target.value);
              if (!open) onOpen();
            }}
            onKeyDown={onSearchKeyDown}
          />
        </span>
      </span>
      {searchQuery ? (
        <button
          type="button"
          tabIndex={-1}
          className="z-choice-search-clear"
          aria-label="清空搜索"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            onSearchChange("");
            inputRef.current?.focus();
          }}
        >
          ×
        </button>
      ) : (
        <span
          className="z-choice-combobox-toggle"
          aria-hidden="true"
          onMouseDown={(event) => {
            if (isDisabled) return;
            event.preventDefault();
            if (open) {
              onToggle();
            } else {
              inputRef.current?.focus();
              onOpen();
            }
          }}
        >
          <UiIcon name={open ? "search" : "chevron-down"} size="xs" />
        </span>
      )}
    </div>
  );
}
