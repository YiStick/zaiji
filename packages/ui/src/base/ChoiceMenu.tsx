/** @file 替代原生 select 的 Portal 全键盘单选/多选下拉原语（支持 AntD 风格顶框直输搜索、分组、前置图标与视口避障）。 */
import { useCallback, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { UiIcon } from "../icons/UiIcon.tsx";
import { ChoiceComboboxTrigger } from "./choice-combobox-trigger.tsx";
import {
  buildChoiceWrapClass,
  filterChoiceOptions,
  resolveChoiceSummary,
  type ChoiceMenuProps,
  type ChoiceOption,
} from "./choice-menu-helpers.ts";
import { ChoiceMenuList } from "./choice-menu-list.tsx";
import { useChoiceMenuState } from "./use-choice-menu.ts";

export type { ChoiceMenuProps, ChoiceOption };

/** 渲染基于 Portal 与边界避障定位的单/多选下拉菜单。 */
export function ChoiceMenu<T extends string = string>(
  props: ChoiceMenuProps<T>,
) {
  const {
    value,
    onChange,
    multiple = false,
    values = [],
    onValuesChange,
    options,
    placeholder = "请选择",
    emptyText,
    ariaLabel,
    id,
    size = "md",
    maxHeight = 260,
    showBatchActions = false,
    summaryFormatter,
    disabled = false,
    fullWidth = false,
    searchable = false,
    searchPlaceholder = "搜索选项…",
    noMatchText = "没有匹配项",
    filterOption,
    showTriggerLeading = true,
    className,
  } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const comboboxRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const isDisabled = disabled || options.length === 0;
  const resolvedAriaLabel = ariaLabel ?? props["aria-label"];

  const visibleOptions = useMemo(
    () =>
      searchable
        ? filterChoiceOptions(options, searchQuery, filterOption)
        : options,
    [searchable, options, searchQuery, filterOption],
  );
  const resetSearch = useCallback(() => setSearchQuery(""), []);

  const toggleSelect = (opt: ChoiceOption<T>): void => {
    if (opt.disabled) return;
    if (multiple) {
      const next = values.includes(opt.value)
        ? values.filter((v) => v !== opt.value)
        : [...values, opt.value];
      onValuesChange?.(next);
    } else {
      onChange?.(opt.value);
      state.setOpen(false);
      (searchable ? searchInputRef.current : buttonRef.current)?.focus();
    }
  };

  const state = useChoiceMenuState({
    options: visibleOptions,
    isDisabled,
    searchable,
    maxHeight,
    wrapRef,
    triggerRef: searchable ? comboboxRef : buttonRef,
    menuRef,
    searchInputRef,
    onToggleOption: toggleSelect,
    onResetSearch: resetSearch,
  });

  const { singleSelected, summaryNode, hasConcreteSelection } =
    resolveChoiceSummary({
      options,
      multiple,
      value,
      values,
      placeholder,
      emptyText,
      summaryFormatter,
    });
  const triggerLeading = showTriggerLeading
    ? singleSelected?.leading
    : undefined;
  const showSearchPlaceholder =
    state.open && !searchQuery && !hasConcreteSelection;

  return (
    <div
      ref={wrapRef}
      onKeyDown={state.handleKeyDown}
      className={buildChoiceWrapClass(fullWidth, className)}
    >
      {searchable ? (
        <ChoiceComboboxTrigger
          id={id}
          size={size}
          open={state.open}
          isDisabled={isDisabled}
          ariaLabel={resolvedAriaLabel}
          leading={triggerLeading}
          summaryNode={summaryNode}
          showPlaceholder={showSearchPlaceholder}
          searchQuery={searchQuery}
          searchPlaceholder={searchPlaceholder}
          triggerRef={comboboxRef}
          inputRef={searchInputRef}
          onOpen={() => state.setOpen(true)}
          onToggle={() => state.setOpen((prev) => !prev)}
          onSearchChange={(next) => {
            setSearchQuery(next);
            state.setActiveIndex(0);
          }}
          onSearchKeyDown={state.handleSearchKeyDown}
        />
      ) : (
        <button
          ref={buttonRef}
          id={id}
          type="button"
          aria-haspopup="listbox"
          aria-expanded={state.open}
          aria-label={resolvedAriaLabel}
          disabled={isDisabled}
          onClick={() => state.setOpen((prev) => !prev)}
          data-size={size}
          data-disabled={isDisabled || undefined}
          className="z-input-shell z-focusable z-choice-trigger"
        >
          <span className="z-choice-trigger-inner">
            {triggerLeading}
            <span className="z-choice-trigger-label">{summaryNode}</span>
          </span>
          <UiIcon
            name={state.open ? "chevron-up" : "chevron-down"}
            size="xs"
            className="z-choice-trigger-caret"
          />
        </button>
      )}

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
              options={visibleOptions}
              multiple={multiple}
              value={value}
              values={values}
              activeIndex={state.activeIndex}
              showBatchActions={showBatchActions}
              noMatchText={noMatchText}
              onHoverIndex={state.setActiveIndex}
              onSelectOption={toggleSelect}
              onSelectAll={() =>
                onValuesChange?.(
                  visibleOptions.filter((o) => !o.disabled).map((o) => o.value),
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
