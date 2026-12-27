/** @file 验证多开音量偏好保存和后端配置。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioSettings } from '../../src/features/multi-launch/components/AudioSettings';

/** 模拟桌面端音量命令和后台状态。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));

describe('多开自动音量', () => {
  beforeEach(() => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    localStorage.clear();
    bridge.invoke.mockReset();
    bridge.invoke.mockResolvedValue({ error: null });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('默认开启并设置5%，手动修改为10%后保存并同步', async () => {
    render(<AudioSettings />);
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith('configure_audio', { enabled: true, volume: 5 }),
    );
    fireEvent.change(screen.getByLabelText('前台游戏音量'), { target: { value: '10' } });
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith('configure_audio', { enabled: true, volume: 10 }),
    );
    expect(JSON.parse(localStorage.getItem('pinganchong-multi-audio-v1') ?? '{}')).toEqual({
      enabled: true,
      volume: 10,
    });
  });

  it('关闭管理时通知后端，重新打开页面保留设置', async () => {
    const view = render(<AudioSettings />);
    fireEvent.click(screen.getByLabelText('仅前台游戏出声'));
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith('configure_audio', { enabled: false, volume: 5 }),
    );
    expect((screen.getByLabelText('前台游戏音量') as HTMLInputElement).disabled).toBe(true);
    view.unmount();
    render(<AudioSettings />);
    expect((screen.getByLabelText('仅前台游戏出声') as HTMLInputElement).checked).toBe(false);
  });

  it('后台错误可见', async () => {
    bridge.invoke.mockImplementation((command: string) =>
      Promise.resolve(command === 'audio_status' ? { error: '音频设备不可用' } : null),
    );
    render(<AudioSettings />);
    expect((await screen.findByRole('alert')).textContent).toContain('音频设备不可用');
  });
  it('已有自定义音量继续沿用，不被新默认值覆盖', async () => {
    localStorage.setItem(
      'pinganchong-multi-audio-v1',
      JSON.stringify({ enabled: true, volume: 37 }),
    );
    render(<AudioSettings />);
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith('configure_audio', { enabled: true, volume: 37 }),
    );
  });
  it('设备切换后提示仍留在其他设备的游戏，不把音量调整显示为切换成功', async () => {
    bridge.invoke.mockImplementation((command: string) =>
      Promise.resolve(command === 'audio_status' ? { error: null, route_mismatches: 3 } : null),
    );
    render(<AudioSettings />);
    expect(await screen.findByText(/3 个游戏仍在其他输出设备上/)).toBeTruthy();
  });
});
