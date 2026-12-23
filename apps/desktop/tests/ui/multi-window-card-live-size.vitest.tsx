/** @file 验证多开游戏窗口卡片实时同步运行中窗口的实测尺寸、漂移提示与最大化状态。 */
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Geometry } from '../../src/features/multi-launch/model/layout-types';
import type { WindowProfile } from '../../src/features/multi-launch/model/window-types';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import { storageKey } from '../../src/features/multi-launch/services/window-config';

/** 模拟桌面命令，不操作真实游戏进程。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));

const windowId = '11111111-1111-4111-8111-111111111111';
const accountId = '22222222-2222-4222-8222-222222222222';
/** 受控测试状态：模拟进程运行与实时窗口几何。 */
let currentRunning = true;
let currentGeometries: Geometry[] = [];

beforeEach(() => {
  localStorage.clear();
  const profile: WindowProfile = {
    id: windowId,
    accountId,
    selected: true,
    title: '阴阳师 01',
    width: 1280,
    height: 720,
    x: 0,
    y: 0,
  };
  localStorage.setItem(storageKey, JSON.stringify({ root: 'E:\\游戏', profiles: [profile] }));
  currentRunning = true;
  currentGeometries = [];
  bridge.invoke.mockReset();
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'list_multi_accounts')
      return [
        {
          id: accountId,
          label: '朦胧-暖风春穗',
          running: currentRunning,
          window_id: currentRunning ? windowId : null,
          role: { name: '朦胧', server_id: 10017, old_server_id: 10022, short_id: 123 },
        },
      ];
    if (command === 'instance_status')
      return { pid: currentRunning ? 123 : null, running: currentRunning };
    if (command === 'list_layout_monitors') return [];
    if (command === 'list_instance_geometries') return currentGeometries;
    if (command === 'audio_status') return { error: null };
    return true;
  });
});

it('未运行与实测一致时保持清爽显示，漂移或最大化时在左侧卡片实时同步并附带完整提示', async () => {
  /** 0. 未运行时仅显示设定宽高，不展示实测差异提示行。 */
  currentRunning = false;
  const stoppedView = render(<MultiLaunchPage />);
  expect(await screen.findByText('未运行')).toBeTruthy();
  const stoppedSize = screen.getByText('1280 × 720');
  expect(stoppedSize.getAttribute('title')).toBe('设定窗口尺寸');
  expect(screen.queryByText(/与实测不同/)).toBeNull();
  stoppedView.unmount();

  /** 1. 运行中且实测与设定完全一致：只显示设定宽高，不出现差异提示行。 */
  currentRunning = true;
  currentGeometries = [
    {
      id: windowId,
      monitor_id: 'main',
      left: 0,
      top: 0,
      width: 1282,
      height: 752,
      client_width: 1280,
      client_height: 720,
      border_left: 1,
      border_right: 1,
      maximized: false,
    },
  ];
  const matchedView = render(<MultiLaunchPage />);
  await waitFor(() =>
    expect(bridge.invoke).toHaveBeenCalledWith('list_instance_geometries', { ids: [windowId] }),
  );
  const matchedSize = screen.getByText('1280 × 720');
  expect(matchedSize.getAttribute('title')).toBe('实测窗口尺寸与设定一致');
  expect(screen.queryByText(/与实测不同/)).toBeNull();
  matchedView.unmount();

  /** 2. 放大缩小后实测变为 1024 × 576：左侧卡片同步展示实测尺寸、设定提示与完整 title。 */
  currentGeometries = [
    {
      ...currentGeometries[0],
      width: 1026,
      height: 608,
      client_width: 1024,
      client_height: 576,
      maximized: false,
    },
  ];
  const driftedView = render(<MultiLaunchPage />);
  const driftedSize = await screen.findByText('实测 1024 × 576');
  expect(driftedSize.getAttribute('title')).toBe('当前实测 1024 × 576，设定 1280 × 720');
  expect(screen.getByText('设定 1280 × 720 · 与实测不同')).toBeTruthy();
  driftedView.unmount();

  /** 3. 窗口处于系统最大化态：左侧卡片明确标注最大化实测尺寸、设定值与完整 title。 */
  currentGeometries = [
    {
      ...currentGeometries[0],
      width: 3714,
      height: 2088,
      client_width: 3712,
      client_height: 2056,
      maximized: true,
    },
  ];
  render(<MultiLaunchPage />);
  const maximizedSize = await screen.findByText('最大化 3712 × 2056');
  expect(maximizedSize.getAttribute('title')).toBe(
    '当前已最大化（实测 3712 × 2056），设定 1280 × 720',
  );
  expect(screen.getByText('已最大化 · 设定 1280 × 720')).toBeTruthy();
});
