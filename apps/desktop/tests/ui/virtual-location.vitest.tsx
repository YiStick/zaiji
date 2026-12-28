/** @file 验证虚拟定位页：地图选点、多窗口应用、还原、搜索粘贴坐标与失败隔离，原生层与地图使用替身。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { VirtualLocationPage } from '../../src/features/virtual-location/VirtualLocationPage';
import { getChoiceTrigger, openChoiceMenu } from './ui-test-helpers';

/** invoke 替身：按命令名返回窗口列表或定位结果。 */
const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke, isTauri: () => true }));
/** 地图替身：一个按钮模拟用户点击地图上的固定位置。 */
vi.mock('../../src/features/virtual-location/LocationMap', () => ({
  LocationMap: ({ onPick }: { onPick: (lat: number, lng: number) => void }) => (
    <button type="button" onClick={() => onPick(29.656608, 106.47892)}>
      模拟点击地图
    </button>
  ),
}));

/** 两个游戏窗口，进程编号 42、43。 */
const clients = [
  { pid: 42, window_title: '一号' },
  { pid: 43, window_title: '二号' },
];

beforeEach(() => {
  invoke.mockReset();
  invoke.mockImplementation((command: string, args?: { request: { action: string } }) => {
    if (command === 'list_game_clients') return Promise.resolve(clients);
    return Promise.resolve({
      status: 'ok',
      applied: args?.request.action === 'apply',
      current: { win32_pos: { kind: 'tuple', values: [106.47892, 29.656608] } },
    });
  });
});

/** 渲染页面并等待窗口列表出现。 */
async function open() {
  render(<VirtualLocationPage />);
  await screen.findByText('游戏窗口（共 2 个）');
  await waitFor(() => expect(getChoiceTrigger('游戏窗口').disabled).toBe(false));
}

/** 展开下拉并勾选指定窗口（名称前缀），最后按 Escape 收起。 */
function pick(...names: string[]) {
  const listbox = openChoiceMenu('游戏窗口');
  for (const name of names) {
    fireEvent.click(within(listbox).getByRole('option', { name: new RegExp(name) }));
  }
  fireEvent.keyDown(document, { key: 'Escape' });
}

it('地图点击填入坐标，未勾选窗口不能启用，应用后才能还原', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: '模拟点击地图' }));
  expect((screen.getByLabelText('纬度') as HTMLInputElement).value).toBe('29.656608');
  expect((screen.getByLabelText('经度') as HTMLInputElement).value).toBe('106.478920');
  expect(screen.getByRole('button', { name: '启用虚拟定位' }).hasAttribute('disabled')).toBe(true);

  pick('一号');
  fireEvent.click(screen.getByRole('button', { name: '启用虚拟定位' }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('desktop_location', {
      request: { pid: 42, action: 'apply', lat: 29.656608, lng: 106.47892 },
    }),
  );
  expect(await screen.findByText('PID 42 · 当前坐标 29.656608, 106.478920')).toBeTruthy();
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '恢复原位置' }).hasAttribute('disabled')).toBe(false),
  );
  fireEvent.click(screen.getByRole('button', { name: '恢复原位置' }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('desktop_location', {
      request: { pid: 42, action: 'restore' },
    }),
  );
});

it('全选后依次应用，单个窗口失败不影响其他窗口', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: '模拟点击地图' }));
  openChoiceMenu('游戏窗口');
  fireEvent.click(screen.getByRole('button', { name: '全选' }));
  fireEvent.keyDown(document, { key: 'Escape' });
  invoke.mockImplementationOnce(() => Promise.reject('游戏尚未完成初始化，请进入游戏后重试。'));
  fireEvent.click(screen.getByRole('button', { name: '启用虚拟定位' }));
  expect(await screen.findByText(/游戏尚未完成初始化/)).toBeTruthy();
  await waitFor(() =>
    expect(
      invoke.mock.calls.filter(
        ([name, arg]) =>
          name === 'desktop_location' &&
          (arg as { request?: { action?: string } })?.request?.action === 'apply',
      ),
    ).toHaveLength(2),
  );
  expect((await screen.findAllByText(/操作成功/)).length).toBe(1);
});

it('坐标无效时拒绝启用，角色切换与游戏忙碌给出明确状态', async () => {
  await open();
  pick('一号');
  fireEvent.change(screen.getByLabelText('纬度'), { target: { value: '91' } });
  fireEvent.change(screen.getByLabelText('经度'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: '启用虚拟定位' }));
  expect(await screen.findByText('坐标无效，请检查纬度和经度。')).toBeTruthy();
  expect(invoke).not.toHaveBeenCalledWith(
    'desktop_location',
    expect.objectContaining({ request: expect.objectContaining({ action: 'apply' }) }),
  );
  fireEvent.change(screen.getByLabelText('纬度'), { target: { value: '1' } });
  invoke.mockResolvedValueOnce({ status: 'character-changed', applied: false });
  fireEvent.click(screen.getByRole('button', { name: '启用虚拟定位' }));
  expect(await screen.findByText(/已切换过角色/)).toBeTruthy();
});

it('搜索框粘贴“纬度, 经度”直接定位，不访问网络', async () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  await open();
  fireEvent.change(screen.getByLabelText('搜索地点'), { target: { value: '31.2304, 121.4737' } });
  fireEvent.click(screen.getByRole('button', { name: '搜索' }));
  await waitFor(() =>
    expect((screen.getByLabelText('纬度') as HTMLInputElement).value).toBe('31.230400'),
  );
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
});

it('刷新窗口可识别游戏内已有原值，还原时没有记录给出明确提示', async () => {
  await open();
  pick('一号');
  // 游戏进程里保存着原值时，刷新窗口只读 status 探测会读到 applied=true，恢复原位置才可用。
  invoke.mockImplementation((command: string, args?: { request: { action: string } }) => {
    if (command === 'list_game_clients') return Promise.resolve(clients);
    return Promise.resolve({
      status: 'ok',
      applied: args?.request.action !== 'restore',
      current: { win32_pos: { kind: 'tuple', values: [106.47892, 29.656608] } },
    });
  });
  fireEvent.click(screen.getByRole('button', { name: '刷新窗口' }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '恢复原位置' }).hasAttribute('disabled')).toBe(false),
  );
  invoke.mockResolvedValueOnce({ status: 'no-record', applied: true });
  fireEvent.click(screen.getByRole('button', { name: '恢复原位置' }));
  expect(await screen.findByText(/没有可还原的记录/)).toBeTruthy();
});

it('主动上报成功与失败分别给出明确提示', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: '模拟点击地图' }));
  pick('一号');
  invoke.mockResolvedValueOnce({ status: 'ok', applied: true, synced: true });
  fireEvent.click(screen.getByRole('button', { name: '启用虚拟定位' }));
  expect(await screen.findByText(/操作成功，已通知游戏同步位置。/)).toBeTruthy();
  invoke.mockResolvedValueOnce({
    status: 'ok',
    applied: false,
    synced: false,
    sync_error: 'missing sync_self_pos',
  });
  fireEvent.click(screen.getByRole('button', { name: '恢复原位置' }));
  expect(await screen.findByText(/未能通知游戏同步服务端（missing sync_self_pos）/)).toBeTruthy();
});

it('主内容区小于 1040px 进入紧凑态：默认纯净全屏地图，顶条按钮互斥唤起搜索与右侧应用浮层且 Esc 收起', async () => {
  const clientWidthSpy = vi
    .spyOn(HTMLDivElement.prototype, 'clientWidth', 'get')
    .mockReturnValue(784);
  try {
    render(<VirtualLocationPage />);
    expect(screen.getByRole('button', { name: '查看虚拟定位使用说明' })).toBeTruthy();
    expect(screen.queryByLabelText('搜索地点')).toBeNull();
    expect(screen.queryByRole('button', { name: '启用虚拟定位' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /搜索 \/ LBS/ }));
    expect(screen.getByLabelText('搜索地点')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '启用虚拟定位' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /应用到游戏/ }));
    expect(screen.queryByLabelText('搜索地点')).toBeNull();
    expect(await screen.findByRole('button', { name: '启用虚拟定位' })).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: '启用虚拟定位' })).toBeNull();
  } finally {
    clientWidthSpy.mockRestore();
  }
});
