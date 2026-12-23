/** @file 覆盖工作台时间轴行、悬浮奖励提示与方案下拉菜单的边界交互分支。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VersionActivityTooltip } from '../../src/features/workbench/components/VersionActivityTooltip';
import { VersionTimelineRow } from '../../src/features/workbench/components/VersionTimelineRow';
import { WorkbenchPresetMenu } from '../../src/features/workbench/components/WorkbenchPresetMenu';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('工作台时间轴行、活动提示与方案下拉菜单边界分支', () => {
  it('VersionTimelineRow、VersionActivityTooltip 与 WorkbenchPresetMenu 覆盖视区外隐藏、失焦与 Escape 关闭', () => {
    const onPreview = vi.fn();
    const { container } = render(
      <>
        <VersionTimelineRow
          activity={{
            id: 'out-of-range',
            title: '过往活动',
            category: '版本活动',
            start: '2025-01-01',
            end: '2025-01-03',
            startTime: '2025-01-01 00:00',
            endTime: '2025-01-03 23:59',
          }}
          start="2026-12-01"
          today="2026-12-01"
          todayColumn={1}
          selected={false}
          onSelect={vi.fn()}
          onPreview={onPreview}
        />
        <VersionTimelineRow
          activity={{
            id: 'long-act',
            title: '长线活动',
            category: '版本活动',
            start: '2026-12-01',
            end: '2027-02-01',
            startTime: '2026-12-01 00:00',
            endTime: '2027-02-01 23:59',
          }}
          start="2026-12-01"
          today="2026-12-01"
          todayColumn={1}
          selected={false}
          onSelect={vi.fn()}
          onPreview={onPreview}
        />
      </>,
    );
    const barBtn = container.querySelector('button');
    if (barBtn) {
      fireEvent.focus(barBtn);
      fireEvent.blur(barBtn);
    }
    expect(onPreview).toHaveBeenCalledWith(null);

    const onDismiss = vi.fn();
    const tipAnchor = document.createElement('button');
    document.body.appendChild(tipAnchor);
    const tipView = render(
      <VersionActivityTooltip
        id="tip-1"
        notices={[]}
        activity={
          {
            id: 'act-1',
            title: '爬塔活动',
            start: '2026-12-01',
            end: '2026-12-10',
            category: '版本活动',
            summary: '测试说明',
          } as never
        }
        anchor={{ element: tipAnchor, x: 100 } as never}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onDismiss).toHaveBeenCalled();
    tipView.unmount();
    tipAnchor.remove();

    const menuAnchor = document.createElement('button');
    document.body.appendChild(menuAnchor);
    const onClose = vi.fn();
    render(
      <WorkbenchPresetMenu
        menuId="wb-menu-1"
        anchorRef={{ current: menuAnchor }}
        controller={
          {
            ordered: [],
            rootConfigured: true,
            monitors: [],
            accounts: [],
            runtime: {
              busy: false,
              states: {},
              getSummary: () => ({ total: 0, running: 0, stopped: 0, states: {} }),
              launchPreset: vi.fn(async () => {}),
            },
          } as never
        }
        onClose={onClose}
        onRequestClosePreset={vi.fn()}
      />,
    );
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.mouseDown(document.body);
    expect(onClose).toHaveBeenCalledTimes(2);
    menuAnchor.remove();
  });
});
