/** @file 多开页面（2.0 studio 骨架）：管理独立窗口与多屏排布画布。 */
import { useMemo, useState } from 'react';
import { NoticeBanner, OperationNotice } from '@zaiji/ui';
import { PageFrame } from '../../shared/components/PageFrame';
import type { RoleIdentity } from '../../shared/identity/role-identity';
import { pageDefinitions } from '../../shared/page-definitions';
import { LaunchProgress } from './components/LaunchProgress';
import { MultiLaunch20Controls } from './components/MultiLaunch20Controls';
import { MultiLaunchToolbar } from './components/MultiLaunchToolbar';
import { MultiOperationProgress } from './components/MultiOperationProgress';
import { MultiRecoveryBanner } from './components/MultiRecoveryBanner';
import { MultiSetupBar } from './components/MultiSetupBar';
import { MultiWindowCard } from './components/MultiWindowCard';
import { WindowLayout } from './components/WindowLayout';
import { WindowList } from './components/WindowList';
import { WindowRemoveConfirm } from './components/WindowRemoveConfirm';
import { useAutofitSizeSync } from './hooks/useAutofitSizeSync';
import { useFixedRatio } from './hooks/useFixedRatio';
import { useMultiAccounts } from './hooks/useMultiAccounts';
import { useMultiLaunchLayout } from './hooks/useMultiLaunchLayout';
import { useMultiPresets } from './hooks/useMultiPresets';
import { useWindowGeometries } from './hooks/useWindowGeometries';
import { useWindowLayout } from './hooks/useWindowLayout';
import { buildLaunchNoticeItems } from './model/launch-notice';
import { windowTitle } from './model/window-title';
import './multi-launch.css';
import './styles/multi-workspace.css';
import './styles/multi-launch-20.css';

interface MultiLaunchPageProps {
  /** 已读取的角色候选，只用于预填与核对，不作为登录凭据。 */
  readonly knownRoles?: RoleIdentity[];
  /** 常驻页面可见时允许打开设置弹框。 */
  readonly active?: boolean;
  /** 应用层共享的档案控制器；独立页面使用自身控制器。 */
  readonly controller?: ReturnType<typeof useMultiAccounts>;
}

/** 渲染独立窗口配置，登录仍在游戏内由玩家完成。 */
export function MultiLaunchPage({
  knownRoles = [],
  controller,
  active = true,
}: MultiLaunchPageProps) {
  const { activeId } = useMultiPresets();
  const layout = useWindowLayout();
  const localAccounts = useMultiAccounts(!controller);
  const accounts = controller ?? localAccounts;
  const launch = useMultiLaunchLayout(layout, accounts.accounts);
  const { saved, states, busy, progress } = launch;
  const displayProfiles = saved.profiles.map((profile, index) => ({
    ...profile,
    title: windowTitle(profile, index, accounts.accounts),
  }));
  const running = Object.values(states).some((state) => state.running);
  const runningWindows = displayProfiles.filter((profile) => states[profile.id]?.running);
  const geometryState = useWindowGeometries(runningWindows, layout.geometryRevision);
  const runningIds = runningWindows.filter((p) => p.selected).map((p) => p.id);
  const runningIdSet = useMemo(() => new Set(runningWindows.map((p) => p.id)), [runningWindows]);
  const { autofitSizes, handleProfileUpdate, handleCanvasResize, handleSyncAutofitSizes } =
    useAutofitSizeSync({
      profiles: saved.profiles,
      runningIds: runningIdSet,
      layoutController: layout,
      geometries: geometryState.geometries,
      frames: geometryState.frames,
      onUpdateProfile: launch.update,
    });
  const startable = saved.profiles.filter(
    (profile) => profile.selected && states[profile.id]?.running === false,
  ).length;
  const { fixedRatio, setFixedRatio } = useFixedRatio();
  const [focusedWindowId, setFocusedWindowId] = useState<string | null>(null);
  const activeFocusedWindowId = saved.profiles.some(
    (profile) => profile.id === focusedWindowId && profile.selected,
  )
    ? focusedWindowId
    : null;
  const [removing, setRemoving] = useState<string | null>(null);
  const noticeItems = useMemo(
    () => buildLaunchNoticeItems(launch.message, launch.messagePersistent),
    [launch.message, launch.messagePersistent],
  );

  return (
    <PageFrame
      page={pageDefinitions['windows']}
      className="multi-page"
      skeleton="studio"
      headerVariant="compact"
      actions={<MultiLaunch20Controls launching={Boolean(busy)} />}
    >
      {launch.error && <NoticeBanner tone="danger">{launch.error}</NoticeBanner>}
      <MultiRecoveryBanner
        gameRoot={saved.root}
        profiles={saved.profiles}
        onRefreshAccounts={accounts.refresh}
      />
      <MultiSetupBar
        config={saved}
        accounts={accounts}
        roles={knownRoles}
        busy={busy}
        layoutBusy={layout.busy}
        running={running}
        active={active}
        fixedRatio={fixedRatio}
        highDpi={launch.highDpi}
        onRatio={setFixedRatio}
        onHighDpi={launch.setHighDpi}
        onChooseRoot={launch.chooseRoot}
      />
      {!progress && <MultiOperationProgress busy={busy} layoutBusy={layout.busy} />}
      {progress && (
        <LaunchProgress
          value={progress}
          onCancel={
            busy === 'batch'
              ? () => {
                  launch.cancelBatch.current = true;
                }
              : undefined
          }
        />
      )}
      <OperationNotice items={noticeItems} onDismiss={launch.dismissMessage} />
      <div className="multi-content-layout">
        <WindowList
          profiles={displayProfiles}
          states={states}
          busy={Boolean(busy)}
          onAdd={launch.add}
          toolbar={
            <MultiLaunchToolbar
              total={saved.profiles.length}
              selected={saved.profiles.filter((profile) => profile.selected).length}
              running={runningWindows.length}
              runningSelected={runningIds.length}
              startable={startable}
              busy={busy}
              canClose={runningIds.length > 0}
              onSelect={(selected) => launch.select(null, selected)}
              onStart={() => void launch.startAll()}
              onBringToFront={() => void launch.bringToFront(runningIds)}
              onClose={() => void launch.close(runningIds, true)}
            />
          }
          renderWindow={(display, index) => (
            <MultiWindowCard
              key={display.id}
              profile={saved.profiles[index]}
              index={index}
              running={states[display.id]?.running}
              geometry={geometryState.geometries[display.id]}
              busy={Boolean(busy)}
              resizing={layout.busy}
              fixedRatio={fixedRatio}
              custom={layout.layout.mode === 'custom'}
              onSelect={(selected) => launch.select(display.id, selected)}
              accountController={accounts}
              profiles={saved.profiles}
              plannedSize={autofitSizes[display.id]}
              onUpdate={(change) => handleProfileUpdate(display.id, change)}
              onStart={() => void launch.start(saved.profiles[index])}
              onClose={() => void launch.close([display.id])}
              onResize={(size) =>
                void layout.resize(
                  size ? { ...saved.profiles[index], ...size } : saved.profiles[index],
                )
              }
              onRemove={() => setRemoving(display.id)}
              previewFocused={activeFocusedWindowId === display.id}
              onFocusPreview={() => setFocusedWindowId(display.id)}
            />
          )}
        />
        <aside className="multi-sidebar" id="multi-window-settings" aria-label="窗口排列">
          <WindowLayout
            presetId={activeId}
            profiles={displayProfiles}
            windows={runningWindows}
            controller={layout}
            geometryState={geometryState}
            launching={Boolean(progress)}
            focusedWindowId={activeFocusedWindowId}
            onFocusWindow={setFocusedWindowId}
            onPositions={launch.updatePositions}
            fixedRatio={fixedRatio}
            onResizeWindow={handleCanvasResize}
            onSyncAutofitSizes={handleSyncAutofitSizes}
          />
        </aside>
      </div>
      <WindowRemoveConfirm
        profiles={saved.profiles}
        removingId={removing}
        accounts={accounts.accounts}
        onClose={() => setRemoving(null)}
        onConfirm={launch.remove}
      />
    </PageFrame>
  );
}
