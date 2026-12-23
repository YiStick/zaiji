/** @file 三风格自适应页签原语（zen 柔彩胶囊 / vault 发光下划线菱点 / journal 手账耳签）。 */
import { useRef, type KeyboardEvent, type ReactNode } from "react";

/** 单个页签项定义。 */
export interface TabItem<T extends string = string> {
  readonly id: T;
  readonly label: ReactNode;
  readonly badge?: ReactNode;
  readonly disabled?: boolean;
}

/** Tabs 组件属性。 */
export interface TabsProps<T extends string = string> {
  /** 当前激活页签 ID。 */
  readonly value: T;
  /** 切换回调。 */
  readonly onChange: (next: T) => void;
  /** 页签项数组。 */
  readonly items: readonly TabItem<T>[];
  /** 无障碍页签栏名称。 */
  readonly ariaLabel?: string;
  /** 附加类名。 */
  readonly className?: string;
}

/**
 * 渲染遵循 WAI-ARIA tablist 规范（含 ArrowLeft/Right/Home/End 导航）的页签条。
 * @param props 激活值、页签列表与回调。
 * @returns tablist 节点。
 */
export function Tabs<T extends string = string>({
  value,
  onChange,
  items,
  ariaLabel,
  className,
}: TabsProps<T>) {
  const btnRefs = useRef<Map<T, HTMLButtonElement>>(new Map());
  const enabledItems = items.filter((item) => !item.disabled);

  const focusAndSelect = (target: TabItem<T> | undefined): void => {
    if (!target) return;
    onChange(target.id);
    btnRefs.current.get(target.id)?.focus();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (enabledItems.length === 0) return;
    const curIdx = enabledItems.findIndex((item) => item.id === value);
    if (e.key === "ArrowRight") {
      e.preventDefault();
      focusAndSelect(enabledItems[(curIdx + 1) % enabledItems.length]);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      focusAndSelect(
        enabledItems[(curIdx - 1 + enabledItems.length) % enabledItems.length],
      );
    } else if (e.key === "Home") {
      e.preventDefault();
      focusAndSelect(enabledItems[0]);
    } else if (e.key === "End") {
      e.preventDefault();
      focusAndSelect(enabledItems[enabledItems.length - 1]);
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={className ? `z-tabs-list ${className}` : "z-tabs-list"}
    >
      {items.map((item) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              if (el) btnRefs.current.set(item.id, el);
              else btnRefs.current.delete(item.id);
            }}
            type="button"
            role="tab"
            tabIndex={selected ? 0 : -1}
            aria-selected={selected}
            disabled={item.disabled}
            onClick={() => onChange(item.id)}
            className="z-tab z-focusable"
          >
            <span>{item.label}</span>
            {item.badge !== undefined && (
              <span className="z-num z-tab-count">{item.badge}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
