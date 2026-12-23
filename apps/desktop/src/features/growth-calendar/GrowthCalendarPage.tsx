/** @file 御魂日历入口，提供每日御魂日历与爆率与刷取建议双页签，并支持推荐日联动回跳。 */
import { lazy, Suspense, useCallback, useId, useMemo, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Button, SectionHeader } from '@zaiji/ui';
import { LazyPageFallback } from '../../shared/components/LazyPageFallback';
import { LoadBoundary } from '../../shared/components/LoadBoundary';
import { PageFrame } from '../../shared/components/PageFrame';
import { useBeijingClock } from '../../shared/hooks/useBeijingClock';
import { pageDefinitions } from '../../shared/page-definitions';
import { CalendarWeekPicker } from './components/CalendarWeekPicker';
import { SoulDropCards } from './components/SoulDropCards';
import { calendarDay, calendarWeek } from './model/calendar-week';
import type { CalendarWeekday } from './model/calendar-week';
import './growth-calendar.css';
import './styles/growth-calendar-drops.css';
import './styles/growth-calendar-20.css';

/** 御魂日历顶层双页签顺序，同时用于方向键与 Home/End 键盘切换。 */
const calendarTabs = [
  { id: 'calendar', name: '每日御魂日历' },
  { id: 'drop-rates', name: '爆率与刷取建议' },
] as const;

/** 顶层页签标识。 */
type GrowthCalendarTab = (typeof calendarTabs)[number]['id'];

/** 整周表格与专用样式在首次打开概览时一起加载。 */
const SoulDropWeek = lazy(() =>
  import('./components/SoulDropWeek').then((module) => ({ default: module.SoulDropWeek })),
);

/** 爆率与刷取建议面板及样式在首次切入该页签时按需加载。 */
const DropRateTabPanel = lazy(() =>
  import('./components/DropRateTabPanel').then((module) => ({ default: module.DropRateTabPanel })),
);

/** 显示御魂常规掉落日历与爆率刷取建议。@returns 支持双页签切换与推荐日联动的离线资料页。 */
export function GrowthCalendarPage() {
  /** activeTab 默认展示每日御魂日历，openedDropRates 首次切入后保留试算与筛选状态。 */
  const [{ activeTab, openedDropRates }, setTabState] = useState<{
    activeTab: GrowthCalendarTab;
    openedDropRates: boolean;
  }>({ activeTab: 'calendar', openedDropRates: false });
  /** selectedDate 为空时始终跟随北京今天。 */
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  /** showWeek 控制整周概览，退出概览时保留此前的日期选择。 */
  const [showWeek, setShowWeek] = useState(false);
  /** today 随北京时间跨日更新，days 与 selectedDay 按依赖缓存，避免切页或开关概览时重复计算。 */
  const { today } = useBeijingClock('day');
  const days = useMemo(() => calendarWeek(today), [today]);
  const selectedDay = useMemo(
    () => days.find((day) => day.date === selectedDate) ?? calendarDay(today),
    [days, selectedDate, today],
  );
  /** tabId、filtersId 和 resultId 分别关联双页签无障碍属性、日历控制区与结果区。 */
  const tabId = useId();
  const filtersId = useId();
  const resultId = useId();

  /** 切换顶层页签并记录爆率面板已挂载状态。@param tab 目标页签。@returns 无返回值。 */
  const selectTab = useCallback((tab: GrowthCalendarTab): void => {
    setTabState((previous) => ({
      activeTab: tab,
      openedDropRates: previous.openedDropRates || tab === 'drop-rates',
    }));
  }, []);

  /** 处理顶层页签方向键与首尾跳转。@param event 键盘事件。@param index 当前页签序号。@returns 无返回值。 */
  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    let next = 1 - index;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = calendarTabs.length - 1;
    else if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    selectTab(calendarTabs[next].id);
    document.getElementById(`${tabId}-${calendarTabs[next].id}`)?.focus();
  }

  /** 打开单日明细。@param date 已在日期选择器展示的北京日期。@returns 无返回值。 */
  const selectDate = useCallback(
    (date: string): void => {
      setSelectedDate(date === today ? null : date);
      setShowWeek(false);
    },
    [today],
  );

  /** 从爆率卡片的推荐日按钮切回每日御魂日历并选中对应星期，保持回调稳定防止爆率面板无效重渲染。@param weekday 北京星期标识。@returns 无返回值。 */
  const jumpToWeekday = useCallback(
    (weekday: CalendarWeekday): void => {
      const targetDay = days.find((day) => day.weekday === weekday);
      if (targetDay) selectDate(targetDay.date);
      selectTab('calendar');
    },
    [days, selectDate, selectTab],
  );

  return (
    <PageFrame
      page={pageDefinitions['growth-calendar']}
      className="growth-calendar"
      skeleton="catalog"
      headerVariant="integrated"
    >
      <div className="growth-calendar-tabs-row">
        <div className="growth-calendar-tablist" role="tablist" aria-label="御魂日历视图">
          {calendarTabs.map((tab, index) => (
            <Button
              key={tab.id}
              id={`${tabId}-${tab.id}`}
              variant="ghost"
              role="tab"
              className="growth-calendar-tab"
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
      </div>

      <div
        id={`${tabId}-calendar-panel`}
        className="growth-calendar-tabpanel"
        role="tabpanel"
        aria-labelledby={`${tabId}-calendar`}
        hidden={activeTab !== 'calendar'}
        tabIndex={0}
      >
        <div className="panel growth-calendar-panel">
          <section aria-labelledby={filtersId}>
            <SectionHeader
              id={filtersId}
              title="御魂掉落"
              description="北京时间 · 常规轮换，限时自选以游戏内为准。"
              actions={
                <Button
                  size="sm"
                  variant={showWeek ? 'primary' : 'secondary'}
                  aria-pressed={showWeek}
                  onClick={() => setShowWeek((previous) => !previous)}
                >
                  整周概览
                </Button>
              }
            />
            <CalendarWeekPicker
              days={days}
              today={today}
              selectedDate={showWeek ? null : selectedDay.date}
              onSelect={selectDate}
            />
          </section>
          <section className="growth-calendar-results" aria-labelledby={resultId}>
            <SectionHeader
              id={resultId}
              title={showWeek ? '本周掉落' : selectedDay.label + ' · ' + selectedDay.monthDay}
            />
            {showWeek ? (
              <LoadBoundary>
                <Suspense fallback={<LazyPageFallback label="整周掉落" skeleton="catalog" />}>
                  <SoulDropWeek days={days} today={today} />
                </Suspense>
              </LoadBoundary>
            ) : (
              <SoulDropCards weekday={selectedDay.weekday} />
            )}
          </section>
        </div>
      </div>

      <div
        id={`${tabId}-drop-rates-panel`}
        className="growth-calendar-tabpanel"
        role="tabpanel"
        aria-labelledby={`${tabId}-drop-rates`}
        hidden={activeTab !== 'drop-rates'}
        tabIndex={0}
      >
        {openedDropRates && (
          <LoadBoundary>
            <Suspense fallback={<LazyPageFallback label="爆率与刷取建议" skeleton="dashboard" />}>
              <DropRateTabPanel onJumpToWeekday={jumpToWeekday} />
            </Suspense>
          </LoadBoundary>
        )}
      </div>
    </PageFrame>
  );
}
