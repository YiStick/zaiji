/** @file 折叠态 68px 侧栏分组右侧 Portal 浮层子菜单 NavFlyoutMenu（悬停宽限 + 点击切换 + 视口夹取）。 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { NavItemButton } from "./NavItemButton.tsx";
import { useNavFlyoutPosition } from "./use-nav-flyout.ts";

/** 折叠态浮层子菜单单项定义。 */
export interface NavFlyoutItem {
  /** 子项唯一标识。 */
  readonly id: string;
  /** 子项展示名称。 */
  readonly label: string;
  /** 可选前置图标。 */
  readonly icon?: ReactNode;
  /** 是否为当前激活子项。 */
  readonly active?: boolean;
}

/** NavFlyoutMenu 组件属性。 */
export interface NavFlyoutMenuProps {
  /** 浮层顶部显示的分组标题。 */
  readonly label: string;
  /** 子菜单条目只读列表。 */
  readonly items: readonly NavFlyoutItem[];
  /** 点击任意子项后的回调。 */
  readonly onSelect: (id: string) => void;
  /** 折叠态触发按钮（外层容器默认 width: 100%; display: flex）。 */
  readonly children: ReactNode;
}

/** 鼠标离开触发器/浮层后的宽限关闭延时（毫秒）。 */
const HOVER_CLOSE_DELAY_MS = 120;

/**
 * 渲染侧栏折叠分组的右侧 Portal 浮层子菜单，支持悬停宽限展开、点击切换及视口防溢出定位。
 * @param props 分组标题、子项列表、选中回调与触发按钮。
 * @returns 满宽触发容器及挂载于 document.body 的浮层菜单。
 */
export function NavFlyoutMenu({
  label,
  items,
  onSelect,
  children,
}: NavFlyoutMenuProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  const clearCloseTimer = useCallback((): void => {
    if (closeTimerRef.current !== undefined) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = undefined;
    }
  }, []);

  const closeImmediately = useCallback((): void => {
    clearCloseTimer();
    setOpen(false);
  }, [clearCloseTimer]);

  const openImmediately = useCallback((): void => {
    clearCloseTimer();
    setOpen(true);
  }, [clearCloseTimer]);

  const scheduleClose = useCallback((): void => {
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = undefined;
      setOpen(false);
    }, HOVER_CLOSE_DELAY_MS);
  }, [clearCloseTimer]);

  const toggleOnClick = useCallback((): void => {
    clearCloseTimer();
    setOpen((prev) => !prev);
  }, [clearCloseTimer]);

  useEffect(() => () => clearCloseTimer(), [clearCloseTimer]);

  const coords = useNavFlyoutPosition({
    open,
    itemCount: items.length,
    triggerRef,
    panelRef,
    onRequestClose: closeImmediately,
  });

  return (
    <>
      <div
        ref={triggerRef}
        onMouseEnter={openImmediately}
        onMouseLeave={scheduleClose}
        onClick={toggleOnClick}
        style={{ display: "flex", width: "100%" }}
      >
        {children}
      </div>
      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={panelRef}
            role="group"
            aria-label={label}
            data-nav-flyout="true"
            className="z-floating-panel z-nav-flyout"
            onMouseEnter={clearCloseTimer}
            onMouseLeave={scheduleClose}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              zIndex: "var(--z-idx-popover)",
            }}
          >
            <div className="z-nav-flyout-title">{label}</div>
            <div className="z-nav-flyout-list">
              {items.map((item) => (
                <NavItemButton
                  key={item.id}
                  level="sub"
                  active={item.active}
                  icon={item.icon}
                  onClick={() => {
                    closeImmediately();
                    onSelect(item.id);
                  }}
                >
                  {item.label}
                </NavItemButton>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
