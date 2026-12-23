/** @file 组合独立工作台预览，只持有当前网页的示例角色和勾选状态。 */
import { useEffect, useState } from 'react';
import { SceneBackground } from '../../../src/app/components/SceneBackground';
import { Sidebar } from '../../../src/app/components/Sidebar';
import type { ThemeId } from '../../../src/features/settings/theme-options';
import { PageHeader } from '@zaiji/ui';
import { initialChecks, previewRoles } from './task-samples';
import { previewFosterIncomes } from './foster-samples';
import { WorkbenchTopbar } from './WorkbenchTopbar';
import { WorkbenchOverview } from '../../../src/features/workbench/components/WorkbenchOverview';
import { WorkbenchWorkspace } from '../../../src/features/workbench/components/WorkbenchWorkspace';
import { createOfficialNoticeStore } from '../../../src/features/workbench/services/official-notice-store';
import { loadPreviewOfficialNotice } from './official-notice-sample';
import { PREVIEW_TODAY, VERSION_RANGE_START, versionActivities } from './version-activities';

/** 预览固定在样本日期的北京时间中午，供概览与日历共用。 */
const PREVIEW_NOW = Date.parse(`${PREVIEW_TODAY}T12:00:00+08:00`);

/** 展示可交互的布局草案。@returns 复用应用主题和侧栏的独立工作台。 */
export function WorkbenchPreview() {
  /** theme、textScale 控制预览外观，离开页面后恢复根字号。 */
  const [theme, setTheme] = useState<ThemeId>('dream');
  const [textScale, setTextScale] = useState(100);
  /** roleId、checksByRole 分别保存虚构身份和按角色隔离的手动勾选。 */
  const [roleId, setRoleId] = useState(previewRoles[0].id);
  const [checksByRole, setChecksByRole] = useState(initialChecks);
  /** noticeStore 复用生产调度和界面，公告内容使用有明确标记的官网样本。 */
  const [noticeStore] = useState(() => createOfficialNoticeStore(loadPreviewOfficialNotice));
  /** checked 是当前虚构角色的任务记录，不涉及真实游戏进程。 */
  const checked = checksByRole[roleId] ?? [];
  useEffect(() => {
    void noticeStore.refresh(true);
  }, [noticeStore]);
  useEffect(() => {
    document.documentElement.style.fontSize = `${textScale}%`;
    return () => {
      document.documentElement.style.removeProperty('font-size');
    };
  }, [textScale]);

  /** 切换一项手动记录。@param id 清单编号。@returns 无；仅更新当前预览角色。 */
  function toggleTask(id: string) {
    setChecksByRole((previous) => {
      /** current 是本次更新时该角色的最新记录，避免连续点击丢失状态。 */
      const current = previous[roleId] ?? [];
      return {
        ...previous,
        [roleId]: current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
      };
    });
  }

  /** 独立预览固定展示工作台，侧栏路由由正式客户端处理。@returns 无。 */
  function keepPreviewPage(): void {}

  return (
    <div className="app-shell wb-preview" data-theme={theme}>
      <Sidebar section="workbench" setSection={keepPreviewPage} />
      <div className="main-area">
        <SceneBackground />
        <WorkbenchTopbar
          roleId={roleId}
          onRoleChange={setRoleId}
          theme={theme}
          onThemeChange={setTheme}
          textScale={textScale}
          onTextScaleChange={setTextScale}
        />
        <main className="content page-frame page--standard wb-page">
          <PageHeader title="工作台" subtitle="查看任务、版本活动与寄养累计。" />
          <div className="page-body">
            <WorkbenchOverview
              checked={checked}
              today={PREVIEW_TODAY}
              now={PREVIEW_NOW}
              activities={versionActivities}
              taskReady
            />
            <WorkbenchWorkspace
              checked={checked}
              fosterIncome={previewFosterIncomes[roleId] ?? null}
              activities={versionActivities}
              today={PREVIEW_TODAY}
              now={PREVIEW_NOW}
              rangeStart={VERSION_RANGE_START}
              noticeStore={noticeStore}
              canRecord
              taskReady
              isPreview
              onToggle={toggleTask}
            />
          </div>
        </main>
      </div>
    </div>
  );
}
