/** @file 验证工作台时间轴活动行、奖励浮层及标题栏多开方案下拉菜单交互。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { VersionActivityTooltip } from '../../src/features/workbench/components/VersionActivityTooltip';
import { VersionTimelineRow } from '../../src/features/workbench/components/VersionTimelineRow';
import { WorkbenchPresetMenu } from '../../src/features/workbench/components/WorkbenchPresetMenu';

describe('工作台 VersionTimelineRow、VersionActivityTooltip 与 WorkbenchPresetMenu', () => {
  it('覆盖时间轴悬停/离开/选定、浮层 Escape/鼠标离开关闭及多开菜单管理跳转与关闭', () => {
    const onSelect = vi.fn();
    const onPreview = vi.fn();
    const activity = {
      id: 'act-1',
      title: '版本爬塔活动',
      category: '版本活动' as const,
      start: '2026-11-25',
      startTime: '08:00',
      end: '2026-11-27',
      endTime: '23:59',
      summary: '活动说明',
    };
    render(
      <VersionTimelineRow
        activity={activity}
        start="2026-11-24"
        today="2026-11-26"
        todayColumn={3}
        selected={false}
        tooltipId="tip-1"
        onSelect={onSelect}
        onPreview={onPreview}
      />,
    );
    const labelBtn = screen.getByRole('button', {
      name: '查看版本爬塔活动详情',
    }) as HTMLButtonElement;
    fireEvent.mouseEnter(labelBtn, { clientX: 120 });
    expect(onPreview).toHaveBeenCalledWith(expect.objectContaining({ activityId: 'act-1' }));
    fireEvent.mouseLeave(labelBtn);
    expect(onPreview).toHaveBeenLastCalledWith(null);
    fireEvent.click(labelBtn);
    expect(onSelect).toHaveBeenCalledWith('act-1');

    const onDismiss = vi.fn();
    render(
      <VersionActivityTooltip
        id="tip-1"
        activity={activity}
        anchor={{ activityId: 'act-1', element: labelBtn, x: 100 }}
        notices={[]}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onDismiss).toHaveBeenCalledTimes(1);
    fireEvent.mouseLeave(screen.getByRole('tooltip'));
    expect(onDismiss).toHaveBeenCalledTimes(2);

    const anchor = document.createElement('button');
    document.body.appendChild(anchor);
    const onClose = vi.fn();
    const onOpenWindows = vi.fn();
    render(
      <WorkbenchPresetMenu
        menuId="wb-menu"
        anchorRef={{ current: anchor }}
        controller={{
          ordered: [],
          featured: undefined as never,
          rootConfigured: false,
          accounts: [],
          runtime: {
            states: {},
            monitors: [],
            busy: null,
            getSummary: () => ({ enabled: 0, running: 0, idle: 0 }),
            launchPreset: vi.fn(async () => undefined),
            arrangePreset: vi.fn(async () => undefined),
            closePreset: vi.fn(async () => undefined),
          } as never,
        }}
        onClose={onClose}
        onRequestClosePreset={vi.fn()}
        onOpenWindows={onOpenWindows}
      />,
    );
    expect(screen.getByText(/尚未配置游戏安装目录/)).toBeTruthy();
    expect(screen.getByText('暂无已保存的多开方案。')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '前往管理方案 →' }));
    expect(onOpenWindows).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
    anchor.remove();
  });
});
