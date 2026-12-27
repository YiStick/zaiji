/** @file 验证多窗口分页和筛选保持原始身份，跨页勾选继续作用于真实配置。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import {
  loadWindowConfig,
  storageKey,
} from '../../src/features/multi-launch/services/window-config';
import { selectChoiceOption } from './ui-test-helpers';

/** 桌面替身只提供进程状态，不启动或关闭任何真实窗口。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));

beforeEach(() => {
  localStorage.clear();
  bridge.invoke.mockReset();
  bridge.invoke.mockImplementation(async (command: string) => {
    if (
      command === 'list_multi_accounts' ||
      command === 'list_layout_monitors' ||
      command === 'list_instance_geometries'
    )
      return [];
    if (command === 'instance_status') return { pid: null, running: false };
    return { error: null };
  });
  localStorage.setItem(
    storageKey,
    JSON.stringify({
      root: 'E:\\游戏',
      profiles: Array.from({ length: 20 }, (_, index) => ({
        id: `11111111-1111-4111-8111-${String(index + 1).padStart(12, '0')}`,
        selected: true,
        title: `日常窗口 ${index + 1}`,
        width: 1280,
        height: 720,
        x: 0,
        y: 0,
      })),
    }),
  );
});

it('二十个窗口按十二项分页，筛选后编辑仍对应原始窗口且保留跨页勾选', async () => {
  render(<MultiLaunchPage />);
  /** 批量操作属于游戏窗口卡片，统计仍包含未显示的其他页。 */
  const windows = screen.getByRole('region', { name: '窗口管理' });
  expect(within(windows).getByRole('group', { name: '批量窗口操作' })).toBeTruthy();
  expect(within(windows).getByRole('button', { name: '启动勾选窗口' })).toBeTruthy();
  expect(screen.getAllByRole('button', { name: '启动窗口' })).toHaveLength(12);
  fireEvent.click(screen.getByRole('button', { name: '下一页' }));
  expect(screen.getAllByRole('button', { name: '启动窗口' })).toHaveLength(8);
  fireEvent.click(screen.getAllByRole('checkbox', { name: '参与批量操作' })[0]);
  expect(loadWindowConfig().profiles[12].selected).toBe(false);
  fireEvent.change(screen.getByLabelText('查找窗口'), { target: { value: '日常窗口 19' } });
  expect(screen.getAllByRole('button', { name: '启动窗口' })).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: '窗口设置' }));
  fireEvent.change(screen.getByLabelText('宽度（像素）'), { target: { value: '1600' } });
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  expect(loadWindowConfig().profiles[18].width).toBe(1600);
  expect(loadWindowConfig().profiles[0].width).toBe(1280);
  expect(loadWindowConfig().profiles.filter((profile) => profile.selected)).toHaveLength(19);
  expect(screen.queryByRole('button', { name: '下一页' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '取消全选' }));
  expect(loadWindowConfig().profiles.every((profile) => !profile.selected)).toBe(true);
  await waitFor(() =>
    expect(screen.getByText('未运行', { selector: '.multi-state' })).toBeTruthy(),
  );
});

it('状态查询失败的窗口不会出现在未运行筛选中', async () => {
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'instance_status') throw new Error('状态暂不可用');
    if (
      command === 'list_multi_accounts' ||
      command === 'list_layout_monitors' ||
      command === 'list_instance_geometries'
    )
      return [];
    return { error: null };
  });
  render(<MultiLaunchPage />);
  await screen.findByRole('alert');
  selectChoiceOption('运行状态', '未运行');
  expect(screen.getByText('没有匹配的窗口')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '启动窗口' })).toBeNull();
});

it('新增窗口会清除筛选并显示末页，关闭设置弹框时仍配置音量', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  try {
    render(<MultiLaunchPage />);
    fireEvent.change(screen.getByLabelText('查找窗口'), { target: { value: '不存在' } });
    fireEvent.click(screen.getByRole('button', { name: '新增窗口' }));
    expect((screen.getByLabelText('查找窗口') as HTMLInputElement).value).toBe('');
    expect(screen.getByRole('heading', { name: '阴阳师 21' })).toBeTruthy();
    expect(loadWindowConfig().profiles).toHaveLength(21);
    /** setup 的四个入口都在列表前并排，弹框按需打开。 */
    const setup = within(screen.getByRole('group', { name: '多开设置' }));
    expect(setup.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(
      ['游戏目录', '声音与画面设置', '账号档案（可选）', '多开方案'],
    );
    expect(screen.queryByRole('dialog', { name: '声音与画面设置' })).toBeNull();
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith('configure_audio', { enabled: true, volume: 5 }),
    );
  } finally {
    vi.unstubAllGlobals();
  }
});
