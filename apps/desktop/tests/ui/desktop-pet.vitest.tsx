/** @file 验证桌崽页面入口、开关恢复、零模型引导、失败反馈与重复操作防护。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { DesktopPet } from '../../src/features/desktop-pet/DesktopPet';
import { DesktopPetPage } from '../../src/features/desktop-pet/DesktopPetPage';
import { useDesktopPet } from '../../src/features/desktop-pet/hooks/useDesktopPet';

/** 原生命令与事件的替身；按命令名分发以便与本地模型查询解耦。 */
const native = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  listen: vi.fn(async () => () => {}),
  drag: vi.fn(async () => {}),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: native.listen }));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ startDragging: native.drag }),
}));
vi.mock('../../src/features/desktop-pet/components/PetModel', () => ({
  /** 模拟首帧完成回调。@param props 首帧回调。@returns 占位画布。 */
  PetModel: ({ onReady }: { onReady: () => void }) => {
    useEffect(onReady, [onReady]);
    return <canvas aria-label="三维模型测试占位" />;
  },
}));
vi.mock('../../src/features/desktop-pet/services/pet-character-bridge', () => ({
  readPetCharacter: async () => 'ootengu',
  writePetCharacter: async (id: string | null) => id,
  watchPetCharacter: async () => () => {},
}));

/** 默认模拟一条已安装的桌面模型记录。 */
const sampleInstalled = [
  {
    id: 'ootengu',
    version: '1.0.0',
    sizeBytes: 12_000_000,
    sha256: '',
    source: 'local-dev',
    installedAt: '2026-01-01T00:00:00Z',
  },
];

/** 组合真实设置状态与桌宠，检查收起后的开关是否同步。@returns 测试界面。 */
function Harness() {
  const pet = useDesktopPet();
  return (
    <>
      <DesktopPetPage pet={pet} />
      {pet.enabled && <DesktopPet preview />}
    </>
  );
}

/** 等待启动读取完成再取可操作开关。@returns 已就绪的开关节点。 */
async function readySwitch(): Promise<HTMLElement> {
  const toggle = screen.getByRole('switch', { name: '桌宠开关' });
  await waitFor(() => expect(toggle.matches(':disabled')).toBe(false));
  return toggle;
}

describe('桌宠生命周期', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('zaiji-startup-page-v1', 'reading');
    native.invoke.mockReset();
    native.listen.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('桌崽在设置上方，切换页面和重新打开应用后仍恢复偏好', async () => {
    const first = render(<App />);
    const menu = within(screen.getByRole('navigation', { name: '主菜单' }));
    const petEntry = menu.getByRole('button', { name: '桌崽' });
    const settingsEntry = menu.getByRole('button', { name: '设置' });
    expect(petEntry.nextElementSibling).toBe(settingsEntry);
    fireEvent.click(petEntry);
    expect(await screen.findByRole('heading', { name: '桌崽', level: 1 })).toBeTruthy();
    await screen.findByText('已下载 3');
    fireEvent.click(await readySwitch());
    await screen.findByRole('complementary', { name: '大天狗桌宠' });
    expect(localStorage.getItem('yys-helper.desktop-pet')).toBe('true');
    fireEvent.click(settingsEntry);
    expect(await screen.findByRole('heading', { name: '设置', level: 1 })).toBeTruthy();
    expect(screen.queryByRole('switch', { name: '桌宠开关' })).toBeNull();
    expect(screen.getByRole('complementary', { name: '大天狗桌宠' })).toBeTruthy();
    first.unmount();
    const second = render(<App />);
    await screen.findByRole('complementary', { name: '大天狗桌宠' });
    fireEvent.click(screen.getByRole('button', { name: '桌崽' }));
    await screen.findByRole('switch', { name: '桌宠开关' });
    expect((await readySwitch()).getAttribute('aria-checked')).toBe('true');
    fireEvent.contextMenu(screen.getByRole('button', { name: '和大天狗互动' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '暂时收起桌宠' }));
    await waitFor(() =>
      expect(screen.queryByRole('complementary', { name: '大天狗桌宠' })).toBeNull(),
    );
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false');
    expect(localStorage.getItem('yys-helper.desktop-pet')).toBe('false');
    second.unmount();
  });

  it('桌面启动恢复开启状态，设置关闭时调用原生窗口命令', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    native.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'list_installed_pet_models') return sampleInstalled;
      if (cmd === 'get_pet_model_storage_dir')
        return { currentDir: 'C:\\default', defaultDir: 'C:\\default', isCustom: false };
      if (cmd === 'get_desktop_pet_enabled') return true;
      if (cmd === 'set_desktop_pet_enabled') return false;
      return undefined;
    });
    render(<Harness />);
    await screen.findByRole('complementary');
    expect(native.invoke).toHaveBeenCalledWith('get_desktop_pet_enabled');
    fireEvent.click(await readySwitch());
    await waitFor(() => expect(screen.queryByRole('complementary')).toBeNull());
    expect(native.invoke).toHaveBeenCalledWith('set_desktop_pet_enabled', { enabled: false });
  });

  it('原生创建失败时不把开关显示成已开启，并允许重试', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    let attempts = 0;
    native.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'list_installed_pet_models') return sampleInstalled;
      if (cmd === 'get_pet_model_storage_dir')
        return { currentDir: 'C:\\default', defaultDir: 'C:\\default', isCustom: false };
      if (cmd === 'get_desktop_pet_enabled') return false;
      if (cmd === 'set_desktop_pet_enabled') {
        attempts += 1;
        if (attempts === 1) throw '窗口创建失败';
        return true;
      }
      return undefined;
    });
    render(<Harness />);
    await screen.findByText('已下载 1');
    fireEvent.click(await readySwitch());
    expect((await screen.findByRole('alert')).textContent).toContain('窗口创建失败');
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false');
    fireEvent.click(await readySwitch());
    await screen.findByRole('complementary');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('本地 0 个已下载模型时开启桌宠会给出明确引导而不报错', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    native.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'list_installed_pet_models') return [];
      if (cmd === 'get_pet_model_storage_dir')
        return { currentDir: 'C:\\default', defaultDir: 'C:\\default', isCustom: false };
      if (cmd === 'get_desktop_pet_enabled') return false;
      return undefined;
    });
    render(<Harness />);
    await screen.findByText('已下载 0');
    fireEvent.click(await readySwitch());
    expect(await screen.findByText(/尚无已下载的 3D 桌崽模型/)).toBeTruthy();
    expect(native.invoke).not.toHaveBeenCalledWith('set_desktop_pet_enabled', expect.anything());
  });

  it('点击角色显示回应，右键按默认配置展示完整菜单项', async () => {
    localStorage.setItem('yys-helper.desktop-pet', 'true');
    render(<Harness />);
    fireEvent.click(await screen.findByRole('button', { name: '和大天狗互动' }));
    expect(screen.getByText('风在这里，我也在。')).toBeDefined();
    fireEvent.contextMenu(screen.getByRole('button', { name: '和大天狗互动' }));
    await screen.findByRole('menuitem', { name: '多开 · 前往配置目录' });
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      '打开工作台',
      '逢魔答题小窗',
      '形象与模型',
      '多开 · 前往配置目录',
      '前置窗口（未启动）',
      '暂时收起桌宠',
      '退出崽记',
    ]);
  });
});
