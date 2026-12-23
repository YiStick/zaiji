/** @file 工作台标题栏多开方案下拉菜单，基于 @zaiji/ui Popover 展示方案列表与旁侧布局预览。 */
import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import { Button, Popover, type RectBox } from '@zaiji/ui';
import {
  computePresetMiniPreview,
  usePureMode,
  type MultiPreset,
} from '../../multi-launch/presets';
import type { WorkbenchPresetController } from '../hooks/useWorkbenchPresets';
import { PresetPreviewPopover } from './PresetPreviewPopover';
import { WorkbenchPresetMenuItem } from './WorkbenchPresetMenuItem';

/** 下拉菜单和旁侧预览浮层的基准宽度与视口留白。 */
const MENU_WIDTH = 320;
const PREVIEW_WIDTH = 276;
const VIEWPORT_GAP = 10;

/** 下拉菜单组件的输入契约。 */
interface WorkbenchPresetMenuProps {
  /** 菜单关联的无障碍标识与触发按钮引用。 */
  readonly menuId: string;
  readonly anchorRef: RefObject<HTMLButtonElement | null>;
  /** 共享的多开方案控制器。 */
  readonly controller: WorkbenchPresetController;
  /** 关闭下拉菜单并恢复焦点。 */
  readonly onClose: () => void;
  /** 请求关闭指定方案的运行窗口（交由上层二次确认）。 */
  readonly onRequestClosePreset: (preset: MultiPreset) => void;
  /** 跳转到多开窗口页管理方案。 */
  readonly onOpenWindows?: () => void;
}

/** 测量锚点矩形与视口尺寸，计算菜单宽度、最大高度及旁侧/内联预览模式。 */
interface MenuViewportLayout {
  readonly anchorRect: RectBox | null;
  readonly width: number;
  readonly maxHeight: number;
  readonly inlinePreview: boolean;
}

/**
 * 在应用顶层基于 @zaiji/ui Popover 渲染方案下拉菜单及旁侧实时布局预览。
 * @param props 定位锚点、控制器与关闭回调。
 * @returns Popover 下拉弹层。
 */
export function WorkbenchPresetMenu({
  menuId,
  anchorRef,
  controller,
  onClose,
  onRequestClosePreset,
  onOpenWindows,
}: WorkbenchPresetMenuProps) {
  /** hoveredId 追踪当前悬停或聚焦的方案，打开默认预览首项。 */
  const { ordered, rootConfigured, runtime, accounts } = controller;
  const [hoveredId, setHoveredId] = useState<string | null>(ordered[0]?.id ?? null);
  const [layout, setLayout] = useState<MenuViewportLayout>({
    anchorRect: null,
    width: MENU_WIDTH,
    maxHeight: 420,
    inlinePreview: false,
  });

  /** 根据触发按钮与视口尺寸更新 Popover 虚拟锚点与旁侧预览空间。@returns 无返回值。 */
  const updateLayout = useCallback((): void => {
    const rect = anchorRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(MENU_WIDTH, Math.max(260, window.innerWidth - VIEWPORT_GAP * 2));
    const left = Math.max(
      VIEWPORT_GAP,
      Math.min(rect.right - width, window.innerWidth - width - VIEWPORT_GAP),
    );
    const top = Math.min(rect.bottom + 6, Math.max(VIEWPORT_GAP, window.innerHeight - 200));
    const maxHeight = Math.max(220, window.innerHeight - top - VIEWPORT_GAP);
    const canDockLeft = left >= PREVIEW_WIDTH + VIEWPORT_GAP + 8;
    setLayout({
      anchorRect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      width,
      maxHeight,
      inlinePreview: !canDockLeft,
    });
  }, [anchorRef]);

  useLayoutEffect(() => {
    updateLayout();
  }, [updateLayout]);

  useEffect(() => {
    window.addEventListener('resize', updateLayout);
    window.addEventListener('scroll', updateLayout, true);
    return () => {
      window.removeEventListener('resize', updateLayout);
      window.removeEventListener('scroll', updateLayout, true);
    };
  }, [updateLayout]);

  /** pureMode 订阅全局纯享开关，使菜单内与旁侧缩略图即时更新。 */
  const { pureMode } = usePureMode();
  const activePreviewPreset: MultiPreset | null =
    ordered.find((item) => item.id === hoveredId) ?? ordered[0] ?? null;
  const activePreview = activePreviewPreset
    ? computePresetMiniPreview(activePreviewPreset, accounts, runtime.monitors, undefined, pureMode)
    : null;
  const isBusy = Boolean(runtime.busy);
  const showSidePreview = Boolean(activePreviewPreset && activePreview && !layout.inlinePreview);
  const popoverMaxWidth = showSidePreview ? layout.width + PREVIEW_WIDTH + 8 : layout.width;

  /** 关闭下拉菜单并将键盘焦点归还至触发按钮。@returns 无返回值。 */
  const closeAndRestoreFocus = useCallback((): void => {
    onClose();
    anchorRef.current?.focus();
  }, [anchorRef, onClose]);

  /** 执行行内方案动作后立即关闭菜单，避免遮挡进度框或反馈。@param action 执行回调。@returns 无返回值。 */
  function runAndClose(action: () => void): void {
    onClose();
    action();
  }

  return (
    <Popover
      open
      onOpenChange={(next) => {
        if (!next) closeAndRestoreFocus();
      }}
      placement="bottom-end"
      padding="none"
      maxWidth={popoverMaxWidth}
      anchorRect={layout.anchorRect}
      className="wb-launcher-popover"
      content={
        <div className="wb-launcher-popover-body">
          {showSidePreview && activePreviewPreset && activePreview && (
            <PresetPreviewPopover
              preset={activePreviewPreset}
              preview={activePreview}
              states={runtime.states}
              inline={false}
              style={{ top: 0, left: 0, width: PREVIEW_WIDTH }}
            />
          )}
          <div
            id={menuId}
            className="wb-launcher-menu"
            role="region"
            aria-label="多开方案列表"
            style={{ width: layout.width, maxHeight: layout.maxHeight }}
          >
            <div className="wb-launcher-menu-head">
              <span>多开方案（共 {ordered.length} 套）</span>
            </div>
            {!rootConfigured && (
              <p className="wb-launcher-menu-note">尚未配置游戏安装目录，请先前往多开窗口配置。</p>
            )}
            {activePreviewPreset && activePreview && layout.inlinePreview && (
              <PresetPreviewPopover
                preset={activePreviewPreset}
                preview={activePreview}
                states={runtime.states}
                inline
              />
            )}
            {ordered.length === 0 ? (
              <p className="wb-launcher-menu-empty">暂无已保存的多开方案。</p>
            ) : (
              <ul className="wb-launcher-list">
                {ordered.map((preset) => (
                  <WorkbenchPresetMenuItem
                    key={preset.id}
                    preset={preset}
                    preview={computePresetMiniPreview(
                      preset,
                      accounts,
                      runtime.monitors,
                      undefined,
                      pureMode,
                    )}
                    summary={runtime.getSummary(preset)}
                    isActive={activePreviewPreset?.id === preset.id}
                    rootConfigured={rootConfigured}
                    isBusy={isBusy}
                    onPreview={setHoveredId}
                    onLaunch={(target) => runAndClose(() => void runtime.launchPreset(target))}
                    onBringToFront={(target) =>
                      runAndClose(() => void runtime.bringPresetToFront(target))
                    }
                    onRequestClose={(target) => runAndClose(() => onRequestClosePreset(target))}
                  />
                ))}
              </ul>
            )}
            {onOpenWindows && (
              <div className="wb-launcher-footer">
                <Button
                  size="sm"
                  variant="secondary"
                  className="wb-launcher-manage-btn"
                  onClick={() => runAndClose(onOpenWindows)}
                >
                  前往管理方案 →
                </Button>
              </div>
            )}
          </div>
        </div>
      }
    />
  );
}
