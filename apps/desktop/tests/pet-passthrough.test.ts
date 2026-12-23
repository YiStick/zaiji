/** @file 验证透明区穿透、模型与扇形菜单安全边界命中、静置退避零延迟唤醒及卸载清理。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PetScene } from '../src/features/desktop-pet/renderer/pet-scene';
import {
  MENU_HIT_PADDING_PX,
  overMenu,
  startPetPassthrough,
} from '../src/features/desktop-pet/services/pet-passthrough';

/** native 与 bridge 记录并控制原生穿透命令与桌面环境判定。 */
const native = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  isPetDesktop: vi.fn<() => boolean>(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('../src/features/desktop-pet/services/pet-bridge', () => ({
  isPetDesktop: () => native.isPetDesktop(),
}));

/** 构造模拟画布与矩形边界。@param rect 画布边界。@returns 画布节点。 */
function makeCanvas(rect: { left: number; top: number; right: number; bottom: number }) {
  const canvas = document.createElement('canvas');
  canvas.getBoundingClientRect = () => rect as DOMRect;
  return canvas;
}

/** 构造带固定包围盒的菜单节点。@param className 类名。@param rect 矩形。@param role ARIA 角色。@returns 菜单节点。 */
function makeMenu(
  className: string,
  rect: { left: number; top: number; right: number; bottom: number },
  role = 'menu',
) {
  const menu = document.createElement('div');
  if (className) menu.className = className;
  if (role) menu.setAttribute('role', role);
  menu.getBoundingClientRect = () => rect as DOMRect;
  return menu;
}

/** 仅筛选原生穿透切换调用记录。@returns `set_pet_passthrough` 调用列表。 */
function passthroughCalls() {
  return native.invoke.mock.calls.filter((call) => call[0] === 'set_pet_passthrough');
}

describe('透明桌宠输入恢复', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    native.invoke.mockReset();
    native.isPetDesktop.mockReset().mockReturnValue(true);
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it('透明时穿透，模型像素与旧菜单恢复输入，拖拽按键保持状态，关闭后停止轮询', async () => {
    let pointer = { x: 20, y: 20, pressed: false };
    let visible = false;
    native.invoke.mockImplementation(async (command) =>
      command === 'get_pet_pointer' ? pointer : undefined,
    );
    const canvas = makeCanvas({ left: 0, top: 0, right: 100, bottom: 100 });
    const scene = {
      hitTest: (_x: number, _y: number, reply: (hit: boolean) => void) => reply(visible),
    } as PetScene;
    const stop = startPetPassthrough(canvas, scene, vi.fn());
    await vi.advanceTimersByTimeAsync(1);
    expect(native.invoke).toHaveBeenLastCalledWith('set_pet_passthrough', { ignore: true });
    visible = true;
    await vi.advanceTimersByTimeAsync(40);
    expect(native.invoke).toHaveBeenLastCalledWith('set_pet_passthrough', { ignore: false });
    pointer = { x: 20, y: 20, pressed: true };
    visible = false;
    await vi.advanceTimersByTimeAsync(40);
    expect(passthroughCalls()).toHaveLength(2);
    pointer = { x: 200, y: 20, pressed: false };
    const menu = makeMenu('pet-context-menu', { left: 150, top: 0, right: 300, bottom: 100 }, '');
    document.body.append(menu);
    await vi.advanceTimersByTimeAsync(40);
    expect(passthroughCalls()).toHaveLength(2);
    menu.remove();
    await vi.advanceTimersByTimeAsync(40);
    expect(native.invoke).toHaveBeenLastCalledWith('set_pet_passthrough', { ignore: true });
    stop();
    const count = native.invoke.mock.calls.length;
    await vi.advanceTimersByTimeAsync(200);
    expect(native.invoke).toHaveBeenCalledTimes(count);

    pointer = { x: 20, y: 20, pressed: false };
    visible = true;
    const stopAfterSwitch = startPetPassthrough(canvas, scene, vi.fn());
    await vi.advanceTimersByTimeAsync(1);
    expect(native.invoke).toHaveBeenLastCalledWith('set_pet_passthrough', { ignore: false });
    stopAfterSwitch();
  });

  it('移入 .z-fan-menu 安全边缘（含外环 8px 边距）解除穿透，移出后恢复穿透并忽略零尺寸菜单', async () => {
    let pointer = { x: 10, y: 10, pressed: false };
    native.invoke.mockImplementation(async (command) =>
      command === 'get_pet_pointer' ? pointer : undefined,
    );
    const canvas = makeCanvas({ left: 0, top: 0, right: 100, bottom: 100 });
    const scene = {
      hitTest: (_x: number, _y: number, reply: (hit: boolean) => void) => reply(false),
    } as PetScene;
    const zeroMenu = makeMenu('z-fan-menu', { left: 10, top: 10, right: 10, bottom: 10 });
    const fanMenu = makeMenu('z-fan-menu', { left: 160, top: 40, right: 360, bottom: 240 });
    document.body.append(zeroMenu, fanMenu);

    expect(MENU_HIT_PADDING_PX).toBe(10);
    expect(overMenu({ x: 10, y: 10 })).toBe(false);
    expect(overMenu({ x: 152, y: 40 })).toBe(true);

    const stop = startPetPassthrough(canvas, scene, vi.fn());
    await vi.advanceTimersByTimeAsync(1);
    expect(native.invoke).toHaveBeenLastCalledWith('set_pet_passthrough', { ignore: true });

    /** 移入 .z-fan-menu 左侧外环 8px 安全边距（160 - 8 = 152），位于画布透明区外且 hitTest 恒为 false。 */
    pointer = { x: 152, y: 120, pressed: false };
    await vi.advanceTimersByTimeAsync(40);
    expect(native.invoke).toHaveBeenLastCalledWith('set_pet_passthrough', { ignore: false });

    /** 移出菜单安全边界（360 + 25 = 385）且不在模型实体上时，恢复鼠标穿透。 */
    pointer = { x: 385, y: 120, pressed: false };
    await vi.advanceTimersByTimeAsync(40);
    expect(native.invoke).toHaveBeenLastCalledWith('set_pet_passthrough', { ignore: true });

    /** 仅具 [role="menu"] 语义属性的浮层菜单同样纳入命中检测。 */
    fanMenu.remove();
    const ariaMenu = makeMenu('', { left: 200, top: 200, right: 320, bottom: 320 }, 'menu');
    pointer = { x: 200, y: 192, pressed: false };
    document.body.append(ariaMenu);
    await vi.advanceTimersByTimeAsync(40);
    expect(passthroughCalls().at(-1)).toEqual(['set_pet_passthrough', { ignore: false }]);
    stop();
  });

  it('轮询处于静置退避期新挂载 .z-fan-menu 时，MutationObserver 立即唤醒解除穿透且停止后不再响应', async () => {
    const pointer = { x: 240, y: 240, pressed: false };
    native.invoke.mockImplementation(async (command) =>
      command === 'get_pet_pointer' ? pointer : undefined,
    );
    const canvas = makeCanvas({ left: 0, top: 0, right: 100, bottom: 100 });
    const scene = {
      hitTest: (_x: number, _y: number, reply: (hit: boolean) => void) => reply(false),
    } as PetScene;
    const stop = startPetPassthrough(canvas, scene, vi.fn());

    /** 推进多轮窗外静置采样，使轮询进入 240ms 静置退避周期（当前为穿透态）。 */
    await vi.advanceTimersByTimeAsync(500);
    expect(passthroughCalls().at(-1)).toEqual(['set_pet_passthrough', { ignore: true }]);
    const beforeMount = passthroughCalls().length;

    /** 退避计时尚未到期时挂载 .z-fan-menu，无需等待 240ms 即刻唤醒解除穿透。 */
    const fanMenu = makeMenu('z-fan-menu', { left: 200, top: 200, right: 340, bottom: 340 });
    document.body.append(fanMenu);
    await vi.advanceTimersByTimeAsync(5);
    expect(passthroughCalls().length).toBeGreaterThan(beforeMount);
    expect(passthroughCalls().at(-1)).toEqual(['set_pet_passthrough', { ignore: false }]);

    /** 停止监听后应断开 MutationObserver，后续挂载新菜单不再触发任何原生调用。 */
    stop();
    const afterStop = native.invoke.mock.calls.length;
    document.body.append(makeMenu('z-fan-menu', { left: 20, top: 20, right: 120, bottom: 120 }));
    await vi.advanceTimersByTimeAsync(50);
    expect(native.invoke).toHaveBeenCalledTimes(afterStop);
  });
});
