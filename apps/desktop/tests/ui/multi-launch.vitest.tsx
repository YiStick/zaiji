/** @file 验证多开试验页的数量限制与必填项。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import { previewWindows } from '../../src/features/multi-launch/components/LayoutPreview';

/** 启动命令与状态查询的桌面桥接模拟。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
/** 模拟系统目录选择的结果。 */
const picker = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: (command: string, args?: unknown) =>
    command === 'list_multi_accounts' ? Promise.resolve([]) : bridge.invoke(command, args),
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: picker.open }));

/** 打开指定顶部入口。@param name 设置名称。@returns 当前弹框的查询范围。 */
function openSettings(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
  return within(screen.getByRole('dialog', { name }));
}

describe('多开试验页', () => {
  beforeEach(() => {
    localStorage.clear();
    bridge.invoke.mockReset();
    picker.open.mockReset();
    bridge.invoke.mockResolvedValue({ pid: null, running: false });
  });

  it('最多添加五十个窗口，并在未选择目录时阻止启动', async () => {
    render(<MultiLaunchPage />);
    fireEvent.change(screen.getByLabelText('新增数量'), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: '新增窗口' }));
    expect((screen.getByRole('button', { name: '新增窗口' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getAllByRole('button', { name: '启动窗口' })[0]);
    expect((await screen.findByRole('alert')).textContent).toContain('请选择游戏根目录');
    await waitFor(() =>
      expect(bridge.invoke).not.toHaveBeenCalledWith('launch_instance', expect.anything()),
    );
  });

  it('只保存通过校验的目录，取消选择时保留已有路径', async () => {
    picker.open.mockResolvedValueOnce('E:\\游戏').mockResolvedValueOnce(null);
    render(<MultiLaunchPage />);
    const directory = openSettings('游戏目录');
    fireEvent.click(directory.getByRole('button', { name: '选择目录' }));
    await waitFor(() =>
      expect((screen.getByLabelText('游戏根目录') as HTMLInputElement).value).toBe('E:\\游戏'),
    );
    expect(bridge.invoke).toHaveBeenCalledWith('validate_game_root', { root: 'E:\\游戏' });
    fireEvent.click(directory.getByRole('button', { name: '选择目录' }));
    await waitFor(() => expect(picker.open).toHaveBeenCalledTimes(2));
    expect((screen.getByLabelText('游戏根目录') as HTMLInputElement).value).toBe('E:\\游戏');
  });

  it('选择无效目录时显示错误且不覆盖已有路径', async () => {
    picker.open.mockResolvedValue('E:\\错误目录');
    bridge.invoke.mockImplementation((command: string) =>
      command === 'validate_game_root'
        ? Promise.reject('请选择游戏根目录')
        : Promise.resolve({ pid: null, running: false }),
    );
    render(<MultiLaunchPage />);
    const directory = openSettings('游戏目录');
    fireEvent.click(directory.getByRole('button', { name: '选择目录' }));
    expect((await directory.findByRole('alert')).textContent).toContain('请选择游戏根目录');
    expect((screen.getByLabelText('游戏根目录') as HTMLInputElement).value).toBe('');
  });

  it('选择目录后不绑定账号也可启动窗口', async () => {
    picker.open.mockResolvedValue('E:\\游戏');
    bridge.invoke.mockImplementation((command: string) =>
      Promise.resolve(command === 'launch_instance' ? 123 : { pid: null, running: false }),
    );
    render(<MultiLaunchPage />);
    const directory = openSettings('游戏目录');
    fireEvent.click(directory.getByRole('button', { name: '选择目录' }));
    await waitFor(() =>
      expect((screen.getByLabelText('游戏根目录') as HTMLInputElement).value).toBe('E:\\游戏'),
    );
    fireEvent.click(directory.getByRole('button', { name: '关闭' }));
    fireEvent.click(screen.getAllByRole('button', { name: '启动窗口' })[0]);
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith(
        'launch_instance',
        expect.objectContaining({ root: 'E:\\游戏', highDpi: true, accountId: null }),
      ),
    );
  });

  it('高 DPI 设置可关闭并在下一次启动时生效', async () => {
    localStorage.setItem(
      'pinganchong-multi-v1',
      JSON.stringify({
        root: 'E:\\游戏',
        profiles: [
          {
            id: '11111111-1111-4111-8111-111111111111',
            selected: true,
            title: '',
            width: 1280,
            height: 720,
            x: 0,
            y: 0,
          },
        ],
      }),
    );
    render(<MultiLaunchPage />);
    const preferences = openSettings('声音与画面设置');
    fireEvent.click(preferences.getByLabelText('高 DPI 清晰显示'));
    fireEvent.click(preferences.getByRole('button', { name: '关闭' }));
    fireEvent.click(screen.getByRole('button', { name: '启动窗口' }));
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith(
        'launch_instance',
        expect.objectContaining({ highDpi: false }),
      ),
    );
    expect(localStorage.getItem('pinganchong-multi-high-dpi')).toBe('off');
  });

  it('单窗口尺寸按 16:9 联动并可单独应用', async () => {
    bridge.invoke.mockImplementation((command: string) =>
      Promise.resolve(command === 'instance_status' ? { pid: 123, running: true } : true),
    );
    render(<MultiLaunchPage />);
    fireEvent.click(screen.getByRole('button', { name: '新增窗口' }));
    fireEvent.click(screen.getAllByRole('button', { name: '窗口设置' })[2]);
    expect((screen.getByLabelText('宽度（像素）') as HTMLInputElement).value).toBe('1280');
    expect((screen.getByLabelText('高度（像素）') as HTMLInputElement).value).toBe('720');
    fireEvent.change(screen.getByLabelText('宽度（像素）'), { target: { value: '1600' } });
    expect((screen.getByLabelText('高度（像素）') as HTMLInputElement).value).toBe('900');
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: '保存并调整窗口尺寸' }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    fireEvent.click(screen.getByRole('button', { name: '保存并调整窗口尺寸' }));
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith(
        'resize_instance',
        expect.objectContaining({ width: 1600, height: 900 }),
      ),
    );
  });

  it('保留已经保存的窗口尺寸', () => {
    localStorage.setItem(
      'pinganchong-multi-v1',
      JSON.stringify({
        root: '',
        profiles: [
          {
            id: '11111111-1111-4111-8111-111111111111',
            selected: true,
            title: '',
            width: 960,
            height: 540,
            x: 0,
            y: 0,
          },
        ],
      }),
    );
    render(<MultiLaunchPage />);
    fireEvent.click(screen.getByRole('button', { name: '窗口设置' }));
    expect((screen.getByLabelText('宽度（像素）') as HTMLInputElement).value).toBe('960');
    expect((screen.getByLabelText('高度（像素）') as HTMLInputElement).value).toBe('540');
  });

  it('预览按勾选和各窗口尺寸计算，保留原始编号', () => {
    const profiles = [
      { id: 'a', selected: false, title: '', width: 960, height: 540, x: 0, y: 0 },
      { id: 'b', selected: true, title: '', width: 640, height: 360, x: 0, y: 0 },
      { id: 'c', selected: true, title: '', width: 320, height: 200, x: 300, y: 100 },
    ];
    const result = previewWindows(profiles, { mode: 'grid', columns: 2, gap: 10, margin: 0 });
    expect(result.map((window) => [window.title, window.x, window.y])).toEqual([
      ['阴阳师 02', 0, 0],
      ['阴阳师 03', 650, 0],
    ]);
    const custom = previewWindows(profiles, { mode: 'custom', columns: 2, gap: 0, margin: 0 });
    /** 自定义坐标允许画面重叠，不能自动把第二窗推到第一窗右侧。 */
    expect(custom.map((window) => [window.x, window.y])).toEqual([
      [0, 0],
      [300, 100],
    ]);
  });
});
