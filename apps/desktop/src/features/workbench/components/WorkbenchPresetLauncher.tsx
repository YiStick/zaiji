/** @file 工作台标题栏右侧的精简多开方案下拉启动器、危险关闭确认框与启动进度弹框。 */
import { useId, useRef, useState } from 'react';
import { Button, ConfirmDialog, TaskProgressDialog } from '@zaiji/ui';
import {
  BringToFrontButton,
  computePresetMiniPreview,
  evaluatePresetRunState,
  presetModeLabel,
  usePureMode,
  type MultiPreset,
} from '../../multi-launch/presets';
import type { WorkbenchPresetController } from '../hooks/useWorkbenchPresets';
import { WorkbenchPresetMenu } from './WorkbenchPresetMenu';
import '../styles/preset-launcher.css';

/** 标题栏紧凑多开方案启动器的输入契约。 */
interface WorkbenchPresetLauncherProps {
  /** 工作台共享的多开方案控制器。 */
  readonly controller: WorkbenchPresetController;
  /** 跳转到多开窗口页管理方案与安装目录。 */
  readonly onOpenWindows?: () => void;
}

/**
 * 在工作台标题栏右侧渲染方案总数、名称与排列方式下拉触发器、一键启动及运行中危险关闭按钮。
 * @param props 方案控制器与跳转多开页回调。
 * @returns 单行紧凑操作组及按需展开的预览下拉菜单与确认弹框。
 */
export function WorkbenchPresetLauncher({
  controller,
  onOpenWindows,
}: WorkbenchPresetLauncherProps) {
  /** open 控制下拉展开；closingTarget 保存等待二次确认关闭的方案。 */
  const { ordered, featured, rootConfigured, runtime, accounts } = controller;
  const [open, setOpen] = useState(false);
  const [closingTarget, setClosingTarget] = useState<MultiPreset | null>(null);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  /** pureMode 订阅全局纯享开关，使首选方案缩略图与越界校验即时响应。 */
  const { pureMode } = usePureMode();
  const summary = featured ? runtime.getSummary(featured) : null;
  const featuredPreview = featured
    ? computePresetMiniPreview(featured, accounts, runtime.monitors, undefined, pureMode)
    : null;
  const isBusy = Boolean(runtime.busy);
  const isFeaturedBusy = Boolean(featured && runtime.busyPresetId === featured.id);
  /** 复用共享多开方案运行态评估，保证工作台与桌宠菜单启停口径一致。 */
  const featuredRunState = evaluatePresetRunState({
    preset: featured,
    summary,
    rootConfigured,
    isBusy,
    isPresetBusy: isFeaturedBusy,
    monitorOffline: Boolean(featuredPreview?.monitorOffline),
  });
  const {
    allRunning,
    hasRunning,
    canLaunch: canLaunchFeatured,
    launchLabel: actionLabel,
  } = featuredRunState;
  /** triggerText 仅展示方案总数、首选方案名称与排列方式，保持标题栏极简清晰。 */
  const triggerText = featured
    ? `共 ${ordered.length} 套 · ${featured.name} · ${presetModeLabel(featured.layout.mode)}`
    : '共 0 套 · 暂无方案';
  const closingRunningCount = closingTarget ? runtime.getSummary(closingTarget).running : 0;

  return (
    <div className="wb-launcher">
      <Button
        ref={anchorRef}
        size="sm"
        variant="secondary"
        className={`outline wb-launcher-trigger${open ? ' is-open' : ''}`}
        aria-expanded={open}
        aria-haspopup="true"
        aria-controls={open ? menuId : undefined}
        onMouseDown={(event) => {
          if (open) event.nativeEvent.stopPropagation();
        }}
        onClick={() => setOpen((previous) => !previous)}
      >
        <span className="wb-launcher-trigger-text">{triggerText}</span>
        <svg
          className="wb-launcher-chevron"
          viewBox="0 0 16 16"
          width="14"
          height="14"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M4 6L8 10L12 6"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </Button>
      {!rootConfigured
        ? onOpenWindows && (
            <Button size="sm" variant="secondary" onClick={onOpenWindows}>
              配置目录
            </Button>
          )
        : featured && (
            <>
              {!allRunning && (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!canLaunchFeatured}
                  onClick={() => {
                    void runtime.launchPreset(featured);
                  }}
                >
                  {actionLabel}
                </Button>
              )}
              {hasRunning && (
                <>
                  <BringToFrontButton
                    runningCount={summary?.running ?? 0}
                    busy={isBusy}
                    label="前置"
                    targetName={featured.name}
                    onBringToFront={() => {
                      void runtime.bringPresetToFront(featured);
                    }}
                  />
                  <Button
                    size="sm"
                    variant="danger"
                    className="wb-danger-btn"
                    disabled={isBusy}
                    onClick={() => setClosingTarget(featured)}
                  >
                    关闭
                  </Button>
                </>
              )}
            </>
          )}
      {open && (
        <WorkbenchPresetMenu
          menuId={menuId}
          anchorRef={anchorRef}
          controller={controller}
          onClose={() => setOpen(false)}
          onRequestClosePreset={setClosingTarget}
          onOpenWindows={onOpenWindows}
        />
      )}
      {closingTarget && (
        <ConfirmDialog
          open
          title={`关闭「${closingTarget.name}」的运行窗口？`}
          description={`将关闭方案「${closingTarget.name}」下正在运行的 ${closingRunningCount} 个游戏窗口。未保存的游戏进度可能丢失，确认后立即关闭。`}
          confirmLabel="确认关闭"
          pendingLabel="正在关闭…"
          errorMessage="关闭窗口失败，请重试。"
          onClose={() => setClosingTarget(null)}
          onConfirm={async () => {
            await runtime.closePreset(closingTarget, true);
            return true;
          }}
        />
      )}
      {runtime.progress && (
        <TaskProgressDialog
          open
          title={`正在启动「${runtime.progress.presetName}」`}
          stageText={runtime.progress.stage}
          progressLabel="多开方案启动进度"
          value={runtime.progress.ready}
          max={runtime.progress.total}
          note="正在按方案配置启动游戏窗口，过程中可随时取消剩余窗口。"
          running
          cancelLabel="取消剩余启动"
          onCancel={() => {
            runtime.cancelBatch.current = true;
          }}
        >
          <p className="wb-feedback">
            当前窗口：{runtime.progress.title}（第 {runtime.progress.current} /{' '}
            {runtime.progress.total} 个，已创建 {runtime.progress.created} / 已就绪{' '}
            {runtime.progress.ready}）
          </p>
        </TaskProgressDialog>
      )}
    </div>
  );
}
