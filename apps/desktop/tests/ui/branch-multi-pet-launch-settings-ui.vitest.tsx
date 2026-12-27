/** @file 覆盖 LayoutPreview 与 AccountBindingSetup 的交互边界、冲突态及完成态分支。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const bindingStartMock = vi.fn();

vi.mock('../../src/features/multi-launch/hooks/useAccountBinding', () => ({
  useAccountBinding: () => ({
    busy: false,
    error: '绑定启动失败',
    message: '',
    start: (...args: unknown[]) => bindingStartMock(...args),
  }),
}));

import { AccountBindingSetup } from '../../src/features/multi-launch/components/AccountBindingSetup';
import { LayoutPreview } from '../../src/features/multi-launch/components/LayoutPreview';
import type { useMultiAccounts } from '../../src/features/multi-launch/hooks/useMultiAccounts';
import type { LayoutMonitor } from '../../src/features/multi-launch/model/layout-types';
import type { MultiAccount } from '../../src/features/multi-launch/model/multi-account-types';
import type { WindowProfile } from '../../src/features/multi-launch/model/window-types';

const monitor: LayoutMonitor = {
  id: 'm1',
  primary: true,
  left: 0,
  top: 0,
  width: 1000,
  height: 700,
  screen_left: 0,
  screen_top: 0,
  screen_width: 1000,
  screen_height: 700,
};

beforeEach(() => {
  bindingStartMock.mockReset().mockResolvedValue(undefined);
});

describe('LayoutPreview 分支覆盖', () => {
  it('覆盖边距非零越界、禁用与零尺寸拦截、无位移松手、取消拖拽及冲突状态提示', () => {
    const onMove = vi.fn();
    const conflictProfiles: WindowProfile[] = [
      {
        id: 'a',
        title: 'A',
        width: 520,
        height: 300,
        x: -8,
        y: 0,
        selected: true,
        borderLeft: 8,
        borderRight: 8,
      },
      {
        id: 'b',
        title: 'B',
        width: 520,
        height: 300,
        x: 496,
        y: 0,
        selected: true,
        borderLeft: 8,
        borderRight: 8,
      },
    ];
    const view = render(
      <LayoutPreview
        profiles={conflictProfiles}
        layout={{ mode: 'grid', columns: 2, gap: 0, margin: 0 }}
        monitor={monitor}
        geometries={{}}
        runningIds={[]}
        disabled
        onMove={onMove}
      />,
    );
    expect(screen.getByText('当前尺寸无法贴齐同排接缝，请调整窗口尺寸或位置。')).toBeTruthy();
    const winTile = view.container.querySelector('[data-tile-id="a"]') as HTMLElement;
    winTile.setPointerCapture = vi.fn();
    fireEvent.pointerDown(winTile, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(winTile, { clientX: 20, clientY: 20 });
    fireEvent.pointerUp(winTile);
    expect(onMove).not.toHaveBeenCalled();

    view.rerender(
      <LayoutPreview
        profiles={[{ id: 'g1', title: 'G', width: 990, height: 690, x: 0, y: 0, selected: true }]}
        layout={{ mode: 'grid', columns: 1, gap: 0, margin: 20 }}
        monitor={monitor}
        geometries={{}}
        runningIds={[]}
        onMove={onMove}
      />,
    );
    expect(screen.getByText('有窗口超出工作区，请调整尺寸或列数。')).toBeTruthy();

    const workArea = view.container.querySelector('[data-monitor-work-area="true"]') as HTMLElement;
    const tile = view.container.querySelector('[data-tile-id="g1"]') as HTMLElement;
    tile.setPointerCapture = vi.fn();
    workArea.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 }) as DOMRect;
    fireEvent.pointerDown(tile, { clientX: 10, clientY: 10, pointerId: 1 });

    workArea.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 500, height: 350, right: 500, bottom: 350 }) as DOMRect;
    fireEvent.pointerDown(tile, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerUp(tile);
    expect(onMove).not.toHaveBeenCalled();

    fireEvent.pointerDown(tile, { clientX: 10, clientY: 10, pointerId: 1 });
    workArea.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 }) as DOMRect;
    fireEvent.pointerMove(tile, { clientX: 20, clientY: 20 });
    fireEvent.pointerCancel(tile);
    expect(onMove).not.toHaveBeenCalled();
  });
});

describe('AccountBindingSetup 分支覆盖', () => {
  it('覆盖已完成绑定态、继续绑定点击及错误提示分支', () => {
    const accounts: MultiAccount[] = [
      {
        id: 'a1',
        label: '一号',
        role: null,
        binding_window_id: 'bw1',
        window_id: 'bw1',
        running: true,
        binding_verified: true,
        binding_error: '',
      },
      { id: 'a2', label: '草稿号', role: null, window_id: null, running: false },
    ];
    const controller = {
      accounts,
      loaded: true,
      busy: false,
      error: '',
      message: '',
      save: vi.fn(),
      remove: vi.fn(),
      identify: vi.fn(),
      refresh: vi.fn().mockResolvedValue(undefined),
    } as unknown as ReturnType<typeof useMultiAccounts>;

    const view = render(
      <AccountBindingSetup
        root="D:\\YYS"
        highDpi={false}
        roles={[]}
        controller={controller}
        disabled={false}
      />,
    );
    expect(screen.getByText('绑定完成：一号')).toBeTruthy();
    expect(screen.getByText('账号已保存，当前游戏窗口已无损保留并可直接继续游玩。')).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: '打开扫码绑定窗口' }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(screen.getByRole('alert').textContent).toBe('绑定启动失败');

    view.rerender(
      <AccountBindingSetup
        root="D:\\YYS"
        highDpi={false}
        roles={[]}
        controller={{ ...controller, accounts: [accounts[1]] }}
        disabled={false}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '继续绑定' }));
    expect(bindingStartMock).toHaveBeenCalledWith('草稿号', null, accounts[1]);
  });
});
