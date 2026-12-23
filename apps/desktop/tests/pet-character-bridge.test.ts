/** @file 验证原生形象偏好动态标识校验、空态返回、保存失败及跨窗口事件过滤。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  readPetCharacter,
  watchPetCharacter,
  writePetCharacter,
} from '../src/features/desktop-pet/services/pet-character-bridge';

/** invoke 控制原生结果，receive 捕获形象广播，stop 检查订阅释放。 */
const native = vi.hoisted(() => ({
  invoke: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  receive: undefined as ((event: { payload: unknown }) => void) | undefined,
  stop: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('@tauri-apps/api/event', () => ({
  /** 保存原生事件回调供测试注入广播。@param name 事件名。@param callback 事件接收器。@returns 取消订阅方法。 */
  listen: async (_name: string, callback: (event: { payload: unknown }) => void) => {
    native.receive = callback;
    return native.stop;
  },
}));

describe('桌宠形象原生桥接', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('__TAURI_INTERNALS__', {});
  });
  afterEach(() => vi.unstubAllGlobals());

  it('恢复内置与动态形象及未选中空态，拒绝包含路径穿越或非法字符的原生结果', async () => {
    native.invoke
      .mockResolvedValueOnce('shiranui')
      .mockResolvedValueOnce('sp-huojinshen')
      .mockResolvedValueOnce('tamamo-new')
      .mockResolvedValueOnce('')
      .mockResolvedValueOnce('../invalid');
    await expect(readPetCharacter()).resolves.toBe('shiranui');
    expect(native.invoke).toHaveBeenCalledWith('get_desktop_pet_character');
    await expect(readPetCharacter()).resolves.toBe('sp-huojinshen');
    await expect(readPetCharacter()).resolves.toBe('tamamo-new');
    await expect(readPetCharacter()).resolves.toBeNull();
    await expect(readPetCharacter()).rejects.toThrow('形象配置无效');
  });

  it('切换失败保留错误供界面反馈，传入 null 时写入空串', async () => {
    native.invoke.mockRejectedValueOnce(new Error('配置写入失败')).mockResolvedValueOnce('');
    await expect(writePetCharacter('shiranui')).rejects.toThrow('配置写入失败');
    expect(native.invoke).toHaveBeenCalledWith('set_desktop_pet_character', {
      character: 'shiranui',
    });
    await expect(writePetCharacter(null)).resolves.toBeNull();
    expect(native.invoke).toHaveBeenCalledWith('set_desktop_pet_character', { character: '' });
  });

  it('只转发合法角色编号与空态事件，忽略非法载荷并能释放窗口订阅', async () => {
    /** update 是订阅者，stop 是桥接返回的取消方法。 */
    const update = vi.fn();
    const stop = await watchPetCharacter(update);
    native.receive?.({ payload: 'shiranui' });
    native.receive?.({ payload: '' });
    native.receive?.({ payload: '../bad' });
    native.receive?.({ payload: true });
    expect(update).toHaveBeenNthCalledWith(1, 'shiranui');
    expect(update).toHaveBeenNthCalledWith(2, null);
    expect(update).toHaveBeenCalledTimes(2);
    stop();
    expect(native.stop).toHaveBeenCalledOnce();
  });
});
