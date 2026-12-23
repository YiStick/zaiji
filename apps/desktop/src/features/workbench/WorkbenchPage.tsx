/** @file 正式工作台（2.0 dashboard 骨架）：集成多开快启、庭院绘卷氛围、语义提示横幅与漫游导览。 */
import { useCallback, useMemo, useState } from 'react';
import { SceneBannerBackdrop } from '@zaiji/game-assets';
import { Button, NoticeBanner, OperationNotice, UiIcon, type OperationNoticeItem } from '@zaiji/ui';
import { PageFrame } from '../../shared/components/PageFrame';
import { pageDefinitions } from '../../shared/page-definitions';
import { useAppearanceStore } from '../../shared/stores/appearance-store';
import { useWorkloadStore } from '../../shared/stores/workload-store';
import type { AccountSnapshot } from '../../shared/types/account-types';
import { accountKey } from '../account-read/overview';
import { WorkbenchOverview } from './components/WorkbenchOverview';
import { WorkbenchPresetLauncher } from './components/WorkbenchPresetLauncher';
import { WorkbenchTour } from './components/WorkbenchTour';
import { WorkbenchWorkspace } from './components/WorkbenchWorkspace';
import { useTaskProgress } from './hooks/useTaskProgress';
import { useWorkbenchClock } from './hooks/useWorkbenchClock';
import type { WorkbenchMultiAccounts } from './hooks/useWorkbenchPresets';
import { useWorkbenchPresets } from './hooks/useWorkbenchPresets';
import {
  activitiesFromSnapshot,
  fosterIncomeFromSnapshot,
  fosterRecordsFromSnapshot,
} from './model/snapshot-data';
import './styles/workbench.css';
import './styles/tasks.css';
import './styles/tasks-drag.css';
import './styles/tabs.css';
import './styles/foster.css';
import './styles/workbench-20.css';

/** 页面只读取已选快照，读取动作由数据档案页统一执行。 */
interface WorkbenchPageProps {
  /** 当前角色最新或明确正在查看的历史快照。 */
  readonly snapshot: AccountSnapshot | null;
  /** 跳转数据档案，不在工作台自动发起游戏访问。 */
  readonly onReading: () => void;
  /** 应用层共享的多开账号档案，用于解析窗口自动标题。 */
  readonly accounts?: WorkbenchMultiAccounts;
  /** 跳转多开窗口页管理方案与安装目录。 */
  readonly onOpenWindows?: () => void;
}

/** 展示工作台。@param props 共享角色状态、多开账号与导航。@returns 标题栏集成多开方案的工作台页面。 */
export function WorkbenchPage({
  snapshot,
  onReading,
  accounts,
  onOpenWindows,
}: WorkbenchPageProps) {
  const [tourOpen, setTourOpen] = useState(false);
  const appearance = useAppearanceStore();
  const workload = useWorkloadStore();
  const clock = useWorkbenchClock();
  const identity = snapshot ? accountKey(snapshot) : null;
  const progress = useTaskProgress(identity, clock.today);
  const presetController = useWorkbenchPresets(accounts);
  const { runtime } = presetController;
  const income = useMemo(() => fosterIncomeFromSnapshot(snapshot), [snapshot]);
  const fosterRecords = useMemo(() => fosterRecordsFromSnapshot(snapshot), [snapshot]);
  const activities = useMemo(() => activitiesFromSnapshot(snapshot), [snapshot]);
  const { toggle: toggleTask } = progress;
  const handleToggleTask = useCallback(
    (id: string) => {
      void toggleTask(id);
    },
    [toggleTask],
  );
  const noticeItems = useMemo<readonly OperationNoticeItem[]>(
    () =>
      runtime.message
        ? [
            {
              id: 'wb-runtime-notice',
              tone: 'info',
              message: runtime.message,
              persistent: runtime.messagePersistent,
              durationMs: 5000,
            },
          ]
        : [],
    [runtime.message, runtime.messagePersistent],
  );

  return (
    <SceneBannerBackdrop
      particleTheme={appearance.bannerMode === 'off' ? 'none' : 'sakura'}
      paused={workload.pauseAmbientEffects}
    >
      <PageFrame
        page={pageDefinitions.workbench}
        skeleton="dashboard"
        headerVariant="integrated"
        className="wb-page"
        actions={
          <div
            id="wb-launcher-anchor"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
          >
            <Button
              size="sm"
              variant="ghost"
              aria-label="✦ 工作台导览"
              leadingIcon={<UiIcon name="book-open" size="xs" />}
              onClick={() => setTourOpen(true)}
            >
              工作台导览
            </Button>
            <WorkbenchPresetLauncher controller={presetController} onOpenWindows={onOpenWindows} />
          </div>
        }
      >
        {runtime.error && <NoticeBanner tone="danger">{runtime.error}</NoticeBanner>}
        <OperationNotice items={noticeItems} onDismiss={runtime.dismissMessage} />
        <WorkbenchOverview
          checked={progress.checked}
          today={clock.today}
          now={clock.now}
          activities={activities.value}
          taskReady={progress.ready}
        />
        {!identity && (
          <NoticeBanner
            tone="info"
            action={
              <Button size="sm" variant="secondary" onClick={onReading}>
                读取数据
              </Button>
            }
          >
            读取角色后，可独立保存每日与每周任务，并查看寄养累计。
          </NoticeBanner>
        )}
        {progress.loading && (
          <p className="wb-feedback" role="status">
            正在加载当前角色的任务记录…
          </p>
        )}
        {progress.error && (
          <NoticeBanner
            tone="danger"
            action={
              !progress.ready ? (
                <Button size="sm" variant="secondary" onClick={progress.reload}>
                  重新加载
                </Button>
              ) : undefined
            }
          >
            {progress.error}
          </NoticeBanner>
        )}
        <div id="wb-workspace-anchor">
          <WorkbenchWorkspace
            checked={progress.checked}
            canRecord={progress.canRecord}
            taskReady={progress.ready}
            fosterIncome={income.value}
            fosterError={income.error}
            fosterRecords={fosterRecords.value}
            fosterRecordsError={fosterRecords.error}
            capturedAt={snapshot?.captured_at}
            activities={activities.value}
            activityError={activities.error}
            today={clock.today}
            now={clock.now}
            onToggle={handleToggleTask}
          />
        </div>
        {progress.saving && (
          <span className="wb-saving-pill" role="status" aria-live="polite">
            正在保存任务记录…
          </span>
        )}
        <WorkbenchTour open={tourOpen} onClose={() => setTourOpen(false)} />
      </PageFrame>
    </SceneBannerBackdrop>
  );
}
