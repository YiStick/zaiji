/** @file ChoiceMenu 候选项模型、关键字过滤、弹层坐标计算与触发器摘要纯函数。 */
import type { ReactNode } from "react";
import { computeFloatingPosition } from "../common/floating-position.ts";

/** 计算 ChoiceMenu 下拉浮层的视口避障坐标与最小宽度。 */
export function computeChoiceMenuCoords(input: {
  readonly rect: DOMRect;
  readonly maxHeight: number;
  readonly optionCount: number;
  readonly searchable: boolean;
}): { readonly top: number; readonly left: number; readonly width: number } {
  const width = Math.max(input.rect.width, 160);
  const estHeight = input.searchable
    ? input.maxHeight
    : Math.min(input.maxHeight, Math.max(84, input.optionCount * 36 + 12));
  const pos = computeFloatingPosition({
    anchor: {
      left: input.rect.left,
      top: input.rect.top,
      width: input.rect.width,
      height: input.rect.height,
    },
    floating: { width, height: estHeight },
    viewport: { width: window.innerWidth, height: window.innerHeight },
    placement: "bottom-start",
    offset: 4,
    edgePadding: 8,
  });
  return { top: pos.top, left: pos.left, width };
}

/** 下拉候选项定义。 */
export interface ChoiceOption<T extends string = string> {
  /** 选项唯一标识。 */
  readonly value: T;
  /** 选项主展示节点。 */
  readonly label: ReactNode;
  /** 可选纯文本标签（用于无障碍、摘要回退与默认搜索匹配）。 */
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

/** 单选或通用 ChoiceMenu 属性。 */
export interface ChoiceMenuProps<T extends string = string> {
  readonly value?: T;
  readonly onChange?: (next: T) => void;
  readonly multiple?: boolean;
  readonly values?: readonly T[];
  readonly onValuesChange?: (next: T[]) => void;
  readonly options: readonly ChoiceOption<T>[];
  readonly placeholder?: string;
  readonly emptyText?: string;
  readonly ariaLabel?: string;
  readonly "aria-label"?: string;
  readonly id?: string;
  readonly size?: "sm" | "md";
  readonly maxHeight?: number;
  readonly showBatchActions?: boolean;
  readonly summaryFormatter?: (
    selected: readonly ChoiceOption<T>[],
  ) => ReactNode;
  readonly disabled?: boolean;
  /** 是否铺满父级网格/容器宽度并解除 120px 最小宽限制（适合窄网格单元）。 */
  readonly fullWidth?: boolean;
  /** 是否启用弹层顶部关键字搜索过滤，适合长名单选择。 */
  readonly searchable?: boolean;
  /** 搜索输入框占位文案，默认「搜索选项…」。 */
  readonly searchPlaceholder?: string;
  /** 无匹配项时的空态文案，默认「没有匹配项」。 */
  readonly noMatchText?: string;
  /** 可选自定义搜索匹配函数。 */
  readonly filterOption?: (option: ChoiceOption<T>, keyword: string) => boolean;
  /** 是否在触发器内回显当前选中项的前置图标（默认 true；外部已有大头像时可关闭避免重复）。 */
  readonly showTriggerLeading?: boolean;
  readonly className?: string;
}

/** 按搜索关键字过滤候选项列表，支持自定义匹配器或默认不区分大小写子串匹配。 */
export function filterChoiceOptions<T extends string>(
  options: readonly ChoiceOption<T>[],
  query: string,
  filterOption?: (option: ChoiceOption<T>, keyword: string) => boolean,
): readonly ChoiceOption<T>[] {
  const trimmed = query.trim();
  if (!trimmed) return options;
  if (filterOption) {
    return options.filter((opt) => filterOption(opt, trimmed));
  }
  const needle = trimmed.toLowerCase();
  return options.filter((opt) => {
    const labelText =
      opt.textLabel ?? (typeof opt.label === "string" ? opt.label : "");
    return (
      labelText.toLowerCase().includes(needle) ||
      (opt.group?.toLowerCase().includes(needle) ?? false) ||
      (opt.description?.toLowerCase().includes(needle) ?? false) ||
      opt.value.toLowerCase().includes(needle)
    );
  });
}

/** 根据当前单/多选状态推导触发器摘要节点与单选前置图标来源。 */
export function resolveChoiceSummary<T extends string>(input: {
  readonly options: readonly ChoiceOption<T>[];
  readonly multiple: boolean;
  readonly value?: T;
  readonly values: readonly T[];
  readonly placeholder: string;
  readonly emptyText?: string;
  readonly summaryFormatter?: (
    selected: readonly ChoiceOption<T>[],
  ) => ReactNode;
}): {
  readonly singleSelected?: ChoiceOption<T>;
  readonly summaryNode: ReactNode;
  readonly hasConcreteSelection: boolean;
} {
  const { options, multiple, value, values, placeholder, emptyText } = input;
  const selectedList = multiple
    ? options.filter((o) => values.includes(o.value))
    : options.filter((o) => o.value === value);
  const singleSelected = !multiple ? selectedList[0] : undefined;
  const summaryNode: ReactNode =
    options.length === 0 && emptyText
      ? emptyText
      : input.summaryFormatter
        ? input.summaryFormatter(selectedList)
        : multiple
          ? values.length > 0
            ? `已选 ${values.length} 项`
            : placeholder
          : (singleSelected?.label ?? placeholder);
  const hasConcreteSelection = multiple
    ? values.length > 0
    : Boolean(singleSelected && singleSelected.value !== "");
  return { singleSelected, summaryNode, hasConcreteSelection };
}

/**
 * 拼接 ChoiceMenu 外层容器类名（收口至 .z-choice-wrap 与可选 .z-choice-wrap--full）。
 * @param fullWidth 是否铺满父级列宽并解除 120px 最小宽限制。
 * @param className 调用方附加类名。
 * @returns 归一化后的完整类名串。
 */
export function buildChoiceWrapClass(
  fullWidth: boolean,
  className?: string,
): string {
  return ["z-choice-wrap", fullWidth ? "z-choice-wrap--full" : "", className]
    .filter(Boolean)
    .join(" ");
}
