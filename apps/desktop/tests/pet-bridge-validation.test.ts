/** @file 验证原生桌宠结果及事件的真实类型，错误结果不得伪装为成功状态。 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  readPetEnabled,
  watchPetEnabled,
  writePetEnabled,
} from '../src/features/desktop-pet/services/pet-bridge';
import { writePetCharacter } from '../src/features/desktop-pet/services/pet-character-bridge';

/** native 模拟原生命令和未经信任的跨窗口事件。 */
const native = vi.hoisted(() => ({
  invoke: vi.fn(),
  listen: vi.fn(),
  receive: (event: { payload: unknown }) => {
    void event;
  },
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: native.listen }));
beforeEach(() => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  native.invoke.mockReset();
  native.listen.mockImplementation(
    async (_name: string, receive: (event: { payload: unknown }) => void) => {
      native.receive = receive;
      return vi.fn();
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

it.each([null, 'false', 1, {}])('拒绝非布尔开关结果 %j', async (value) => {
  native.invoke.mockResolvedValue(value);
  await expect(readPetEnabled()).rejects.toThrow('返回格式无效');
  await expect(writePetEnabled(true)).rejects.toThrow('返回格式无效');
});

it('保留真实布尔值并忽略格式错误的窗口广播', async () => {
  /** update、stop 为消费方回调及实际注销方法。 */
  const update = vi.fn();
  const stop = await watchPetEnabled(update);
  for (const payload of [null, 'true', 1, {}, false, true]) native.receive({ payload });
  expect(update.mock.calls).toEqual([[false], [true]]);
  native.invoke.mockResolvedValue(false);
  await expect(readPetEnabled()).resolves.toBe(false);
  await expect(writePetEnabled(true)).resolves.toBe(false);
  stop();
});

it('形象写入必须返回受支持编号，异常结果按失败处理', async () => {
  native.invoke.mockResolvedValueOnce('missing').mockResolvedValueOnce('shiranui');
  await expect(writePetCharacter('shiranui')).rejects.toThrow('保存结果无效');
  await expect(writePetCharacter('shiranui')).resolves.toBe('shiranui');
});
