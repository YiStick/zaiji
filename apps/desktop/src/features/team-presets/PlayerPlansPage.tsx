/** @file 在同一角色快照内切换队伍预设和御魂方案（2.0 catalog 骨架），角色信息由应用顶栏展示。 */
import { lazy, Suspense, useId, useMemo, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Button, NoticeBanner } from '@zaiji/ui';
import { LazyPageFallback } from '../../shared/components/LazyPageFallback';
import { LoadBoundary } from '../../shared/components/LoadBoundary';
import { PageFrame } from '../../shared/components/PageFrame';
import { pageDefinitions } from '../../shared/page-definitions';
import type { AccountReadState } from '../account-read/overview';
import { TeamPresetPanel } from './components/TeamPresetPanel';
import { parseTeamPresets } from './model/preset-validation';
import './styles/player-plans.css';
import './styles/team-presets.css';
import './styles/preset-equipment.css';
import './styles/team-presets-20.css';

/** 页面只消费应用统一持有的账号状态，不单独启动读取或轮询。 */
interface PlayerPlansPageProps {
  /** 当前快照、角色切换及读取状态。 */
  readonly account: AccountReadState;
  /** 前往数据档案页补读当前角色。 */
  readonly goToReading: () => void;
}

/** 固定的页签顺序也用于键盘切换。 */
const tabs = [
  { id: 'teams', name: '队伍预设' },
  { id: 'souls', name: '御魂方案' },
] as const;

/** 页签标识用于关联按钮、内容和选择记录。 */
type PlayerPlansTab = (typeof tabs)[number]['id'];
/** 进入御魂方案时才加载浏览器、配装逻辑和对应样式。 */
const SoulPlansPanel = lazy(() =>
  import('./components/SoulPlansPanel').then((module) => ({ default: module.SoulPlansPanel })),
);

/** 浏览当前角色的玩家方案。@param props 共享账号状态与读取入口。@returns 包含两个页签的方案页面。 */
export function PlayerPlansPage({ account, goToReading }: PlayerPlansPageProps) {
  /** activeTab 是当前页签，openedSoulPlans 保留已打开的方案浏览器，tabId 关联按钮与内容。 */
  const [{ activeTab, openedSoulPlans }, setTabState] = useState<{
    activeTab: PlayerPlansTab;
    openedSoulPlans: boolean;
  }>({ activeTab: 'teams', openedSoulPlans: false });
  const tabId = useId();
  /** snapshot、presets 来自同一次读取，切换角色或历史时重置各自的筛选。 */
  const snapshot = account.data;
  const presets = useMemo(() => parseTeamPresets(snapshot?.team_presets), [snapshot]);
  const snapshotKey = `${account.activePid}:${snapshot?.captured_at}`;

  /** 激活标签，首次进入后保留御魂浏览状态。@param tab 要激活的页签。@returns 无。 */
  function selectTab(tab: PlayerPlansTab): void {
    setTabState((previous) => ({
      activeTab: tab,
      openedSoulPlans: previous.openedSoulPlans || tab === 'souls',
    }));
  }

  /** 处理页签的方向键和首尾定位。@param event 按键事件。@param index 当前标签位置。@returns 无。 */
  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    /** next 是获得焦点的页签，两个页签间的左右方向均循环切换。 */
    let next = 1 - index;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    selectTab(tabs[next].id);
    document.getElementById(`${tabId}-${tabs[next].id}`)?.focus();
  }

  return (
    <PageFrame
      page={pageDefinitions['team-presets']}
      skeleton="catalog"
      headerVariant="compact"
      className="player-plans-page"
    >
      {account.historyView && (
        <NoticeBanner tone="warning">
          正在查看历史快照，装备与技能均为该次读取时的记录。
        </NoticeBanner>
      )}
      <div className="player-plans-tabs" role="tablist" aria-label="玩家方案">
        {tabs.map((tab, index) => (
          <Button
            key={tab.id}
            id={`${tabId}-${tab.id}`}
            variant="ghost"
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls={`${tabId}-${tab.id}-panel`}
            tabIndex={activeTab === tab.id ? 0 : -1}
            onClick={() => selectTab(tab.id)}
            onKeyDown={(event) => handleTabKey(event, index)}
          >
            {tab.name}
          </Button>
        ))}
      </div>
      <div
        id={`${tabId}-teams-panel`}
        className="player-plans-panel"
        role="tabpanel"
        aria-labelledby={`${tabId}-teams`}
        hidden={activeTab !== 'teams'}
        tabIndex={0}
      >
        <TeamPresetPanel
          key={snapshotKey}
          snapshot={snapshot}
          presets={presets}
          goToReading={goToReading}
        />
      </div>
      <div
        id={`${tabId}-souls-panel`}
        className="player-plans-panel"
        role="tabpanel"
        aria-labelledby={`${tabId}-souls`}
        hidden={activeTab !== 'souls'}
        tabIndex={0}
      >
        {openedSoulPlans && (
          <LoadBoundary>
            <Suspense fallback={<LazyPageFallback label="御魂方案" skeleton="catalog" />}>
              <SoulPlansPanel
                key={snapshotKey}
                snapshot={snapshot}
                presets={presets.status === 'ready' ? presets.data : null}
                goToReading={goToReading}
              />
            </Suspense>
          </LoadBoundary>
        )}
      </div>
    </PageFrame>
  );
}
