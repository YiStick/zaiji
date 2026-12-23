/** @file 覆盖工作台标签、公告面板、方案预览/菜单项、版本日历与任务进度空态边界分支。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfficialNoticePanel } from '../../src/features/workbench/components/OfficialNoticePanel';
import { PresetMiniPreview } from '../../src/features/workbench/components/PresetMiniPreview';
import { VersionCalendar } from '../../src/features/workbench/components/VersionCalendar';
import { WorkbenchPresetMenuItem } from '../../src/features/workbench/components/WorkbenchPresetMenuItem';
import { WorkbenchTabs } from '../../src/features/workbench/components/WorkbenchTabs';
import { workbenchTasks } from '../../src/features/workbench/model/tasks';
import { WorkbenchTasks } from '../../src/features/workbench/components/WorkbenchTasks';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('工作台核心组件边界分支', () => {
  it('WorkbenchTabs、OfficialNoticePanel、PresetMiniPreview 与 WorkbenchPresetMenuItem 边界', () => {
    const onTab = vi.fn();
    render(<WorkbenchTabs view="daily" counts={{ daily: '1/2' }} onChange={onTab} />);
    const dailyTab = screen.getByRole('tab', { name: /每日任务/ });
    fireEvent.keyDown(dailyTab, { key: 'ArrowRight', ctrlKey: true });
    fireEvent.keyDown(dailyTab, { key: 'Escape' });
    expect(onTab).not.toHaveBeenCalled();
    fireEvent.keyDown(dailyTab, { key: 'Home' });
    fireEvent.keyDown(dailyTab, { key: 'End' });
    expect(onTab).toHaveBeenCalledWith('daily');
    expect(onTab).toHaveBeenCalledWith('foster');

    const { rerender } = render(
      <OfficialNoticePanel
        state={{ phase: 'failed', notices: [], checkedAt: null }}
        isPreview={false}
        canRefresh
        onRefresh={vi.fn()}
      />,
    );
    expect(screen.getByText('官网检查失败，稍后会重试。')).toBeTruthy();
    rerender(
      <OfficialNoticePanel
        state={{ phase: 'waiting', notices: [], checkedAt: null }}
        isPreview={false}
        canRefresh
        onRefresh={vi.fn()}
      />,
    );
    expect(screen.getByText('本期公告尚未发布，稍后会补查。')).toBeTruthy();

    const offlinePreview = {
      screenWidth: 0,
      screenHeight: 0,
      workX: 0,
      workY: 0,
      workWidth: 1920,
      workHeight: 1040,
      monitorOffline: true,
      monitorLabel: '离线屏',
      hasOverflow: true,
      rects: [
        {
          id: 'w1',
          title: '窗口1',
          shortLabel: '1',
          x: 0,
          y: 0,
          width: 1000,
          height: 600,
          overflow: true,
        },
      ],
    };
    render(<PresetMiniPreview preview={offlinePreview} states={{}} />);
    expect(screen.getByText(/原显示器已离线/)).toBeTruthy();

    render(
      <PresetMiniPreview
        preview={{
          ...offlinePreview,
          monitorOffline: false,
          screenWidth: 1920,
          screenHeight: 1080,
        }}
        states={{}}
      />,
    );
    expect(screen.getByText(/部分窗口超出当前屏幕/)).toBeTruthy();

    const onPreview = vi.fn();
    const onLaunch = vi.fn();
    const preset = {
      id: 'p1',
      name: '双开方案',
      description: '日常',
      pinned: true,
      updatedAt: 100,
      monitorId: 'm1',
      layout: { mode: 'grid' as const, columns: 2, gap: 8 },
      profiles: [{ id: 'w1', title: '一', enabled: true, width: 800, height: 600 }],
    };
    render(
      <WorkbenchPresetMenuItem
        preset={preset as never}
        preview={{ ...offlinePreview, monitorOffline: false, hasOverflow: false }}
        summary={
          {
            total: 1,
            running: 0,
            stopped: 1,
            missingCount: 1,
            enabledCount: 1,
            runningCount: 0,
            states: {},
          } as never
        }
        isActive
        rootConfigured
        isBusy={false}
        onPreview={onPreview}
        onLaunch={onLaunch}
        onBringToFront={vi.fn()}
        onRequestClose={vi.fn()}
      />,
    );
    const launchBtn = screen.getByRole('button', { name: /启动/ });
    fireEvent.focus(launchBtn.closest('li') ?? launchBtn);
    if (!launchBtn.hasAttribute('disabled')) {
      fireEvent.click(launchBtn);
      expect(onLaunch).toHaveBeenCalledWith(preset);
    }
    expect(onPreview).toHaveBeenCalledWith('p1');
  });

  it('VersionCalendar 与 WorkbenchTasks 边界分支', () => {
    const refresh = vi.fn(async () => {});
    const noticeSnap = { phase: 'idle' as const, notices: [], checkedAt: null };
    render(
      <VersionCalendar
        unread
        error="加载失败"
        calendar={
          {
            activities: [],
            inRange: [],
            visible: [],
            today: '2026-12-01',
            rangeStart: '2026-11-24',
            category: '全部',
            selectedId: '',
            selectActivity: vi.fn(),
            setCategory: vi.fn(),
            moveWeek: vi.fn(),
            showVersion: vi.fn(),
            focusToday: vi.fn(),
          } as never
        }
        noticeStore={{
          subscribe: () => () => {},
          getSnapshot: () => noticeSnap,
          refresh,
        }}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('加载失败');
    fireEvent.click(screen.getByRole('button', { name: /检查公告/ }));
    expect(refresh).toHaveBeenCalledWith(true);

    const allDailyIds = workbenchTasks.daily.map((t) => t.id);
    render(
      <WorkbenchTasks
        period="daily"
        checked={allDailyIds}
        disabled={false}
        recordReady
        today="2026-12-01"
        onToggle={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: '仅看未完成' }));
    expect(screen.getByText('本组任务都完成了，今天辛苦了。')).toBeTruthy();
  });
});
