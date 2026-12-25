/** @file 阴阳师 2/4/6 号位御魂主属性多选胶囊组件 SoulMainAttrSelector，消费 @zaiji/ui Button。 */
import { memo } from "react";
import { Button } from "@zaiji/ui";
import "../styles/soul-workbench-controls.css";
import {
  SOUL_MAIN_SLOT_OPTIONS,
  type SoulMainAttrOption,
} from "../catalog/soul-main-attrs.ts";

/** 默认渲染的 2/4/6 号位顺序。 */
const DEFAULT_SLOTS = [2, 4, 6] as const;

/** SoulMainAttrSelector 组件属性。 */
export interface SoulMainAttrSelectorProps {
  /** 各号位当前允许的主属性键数组（空数组表示不限）。 */
  readonly value: Readonly<Record<number, readonly string[]>>;
  /** 主属性映射变更回调。 */
  readonly onChange: (next: Record<number, string[]>) => void;
  /** 可选自定义槽位主属性表，默认使用阴阳师标准 2/4/6 目录。 */
  readonly slotOptions?: Readonly<
    Record<number, readonly SoulMainAttrOption[]>
  >;
  /** 可选槽位列表，默认 [2, 4, 6]。 */
  readonly slots?: readonly number[];
  /** 是否整体禁用。 */
  readonly disabled?: boolean;
  /** 附加容器类名。 */
  readonly className?: string;
}

/**
 * 渲染 2/4/6 号位主属性多选胶囊组，支持一键切换「不限」与多主属性自由组合。
 * @param props 当前主属性选择状态与更新回调。
 * @returns 分号位的主属性胶囊面板。
 */
export const SoulMainAttrSelector = memo(function SoulMainAttrSelector({
  value,
  onChange,
  slotOptions = SOUL_MAIN_SLOT_OPTIONS,
  slots = DEFAULT_SLOTS,
  disabled = false,
  className = "",
}: SoulMainAttrSelectorProps) {
  const rootClass = className ? `sma-slots ${className}` : "sma-slots";

  /** 构造完整的浅拷贝映射以便安全更新指定槽位。 */
  const cloneMap = (): Record<number, string[]> => {
    const copy: Record<number, string[]> = {};
    for (const [key, list] of Object.entries(value)) {
      copy[Number(key)] = [...list];
    }
    return copy;
  };

  /** 切换指定槽位中某一主属性的选中状态。 */
  const toggleAttr = (slot: number, attrKey: string): void => {
    const current = value[slot] ?? [];
    const nextList = current.includes(attrKey)
      ? current.filter((key) => key !== attrKey)
      : [...current, attrKey];
    onChange({ ...cloneMap(), [slot]: nextList });
  };

  return (
    <div className={rootClass}>
      {slots.map((slot) => {
        const options = slotOptions[slot] ?? [];
        const selected = value[slot] ?? [];
        const summary =
          options
            .filter((item) => selected.includes(item.key))
            .map((item) => item.name)
            .join(" / ") || "不限";

        return (
          <div
            className="sma-slot-box"
            key={slot}
            role="group"
            aria-label={`${slot} 号位主属性`}
          >
            <div className="sma-slot-head">
              <span>{slot} 号位主属性</span>
              <span className="sma-slot-summary">{summary}</span>
            </div>
            <div className="sma-pills">
              <Button
                size="xs"
                variant="ghost"
                shape="pill"
                disabled={disabled}
                className={`sma-pill-btn${selected.length === 0 ? " active" : ""}`}
                active={selected.length === 0}
                onClick={() => onChange({ ...cloneMap(), [slot]: [] })}
              >
                不限
              </Button>
              {options.map((item) => {
                const pressed = selected.includes(item.key);
                return (
                  <Button
                    key={item.key}
                    size="xs"
                    variant="ghost"
                    shape="pill"
                    disabled={disabled}
                    className={`sma-pill-btn${pressed ? " active" : ""}`}
                    active={pressed}
                    onClick={() => toggleAttr(slot, item.key)}
                  >
                    {item.name}
                  </Button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
});
