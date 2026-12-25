/** @file 验证右键菜单和风图标统一、式神小头像形象切换、图鉴跳转、键盘导航与失败后的原形象保留。 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useWorkbenchRequest } from '../../src/app/useWorkbenchRequest';
import { PetCompanion } from '../../src/features/desktop-pet/components/PetCompanion';
import { DesktopPet } from '../../src/features/desktop-pet/DesktopPet';
import { petCharacters } from '../../src/features/desktop-pet/model/pet-catalog';

/** native 替换跨进程命令与事件监听，菜单与页面导航使用真实组件。 */
const native = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  listen: vi.fn(async () => () => {}),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: native.listen }));
vi.mock('../../src/features/desktop-pet/components/PetModel', () => ({
  PetModel: () => <canvas />,
}));

/** 模拟三款已下载的桌面模型。 */
const installedList = [
  {
    id: 'ootengu',
    version: '1.0.0',
    sizeBytes: 1000,
    sha256: '',
    source: 'local-dev',
    installedAt: '',
  },
  {
    id: 'shiranui',
    version: '1.0.0',
    sizeBytes: 1000,
    sha256: '',
    source: 'local-dev',
    installedAt: '',
  },
  {
    id: 'sp-huojinshen',
    version: '1.0.0',
    sizeBytes: 1000,
    sha256: '',
    source: 'local-dev',
    installedAt: '',
  },
];

/** 打开角色右键菜单。@returns 无返回值。 */
function openMenu(): void {
  fireEvent.contextMenu(screen.getByRole('button', { name: '和不知火互动' }), {
    clientX: 379,
    clientY: 459,
  });
}

/** 挂载工作台与图鉴跳转监听。@param props 页面回调。@returns 空节点。 */
function Workbench({ select }: { select: (page: string) => void }) {
  useWorkbenchRequest(select);
  return null;
}

describe('崽记右键菜单', () => {
  beforeEach(() => {
    localStorage.clear();
    native.invoke.mockReset();
    native.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'list_installed_pet_models') return installedList;
      return undefined;
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('主菜单动作分别触发工作台、逢魔答题、形象子扇面图鉴入口、隐藏桌宠与退出崽记', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    render(<PetCompanion character={petCharacters.shiranui} onSelectCharacter={vi.fn()} />);
    for (const [label, command] of [
      ['打开工作台', 'open_pet_workbench'],
      ['逢魔答题小窗', 'open_pet_fengmo'],
      ['暂时收起桌宠', 'set_desktop_pet_enabled'],
      ['退出崽记', 'quit_pingan_pet'],
    ]) {
      openMenu();
      fireEvent.click(screen.getByRole('menuitem', { name: label }));
      await waitFor(() =>
        expect(native.invoke).toHaveBeenCalledWith(
          command,
          ...(command === 'set_desktop_pet_enabled' ? [{ enabled: false }] : []),
        ),
      );
      expect(screen.queryByRole('menu')).toBeNull();
    }
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: '形象与模型' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: '模型管理 / 图鉴' }));
    await waitFor(() => expect(native.invoke).toHaveBeenCalledWith('open_pet_gallery'));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('主扇面统一使用精修和风图标，形象子扇面展示式神小头像并支持破图回退与方向键钻取', async () => {
    const selectPage = vi.fn();
    render(
      <>
        <Workbench select={selectPage} />
        <PetCompanion character={petCharacters.shiranui} onSelectCharacter={vi.fn()} preview />
      </>,
    );
    openMenu();
    const menu = screen.getByRole('menu', { name: '崽记右键菜单' });
    expect(menu.className).toContain('z-fan-menu');
    expect(menu.style.transform).toContain('translate3d(');
    expect(document.activeElement).toBe(menu);
    expect(menu.querySelector('.z-fan-hub')?.getAttribute('data-has-avatar')).toBe('true');
    expect(menu.querySelectorAll('button.z-fan-node svg.z-icon')).toHaveLength(0);
    expect(
      Array.from(menu.querySelectorAll('button.z-fan-node svg[data-pet-icon]')).map((n) =>
        n.getAttribute('data-pet-icon'),
      ),
    ).toEqual(['workbench', 'fengmo', 'switch', 'multi-launch', 'multi-front', 'hide', 'quit']);

    fireEvent.keyDown(menu, { key: 'ArrowRight' });
    fireEvent.keyDown(menu, { key: 'ArrowRight' });
    fireEvent.keyDown(menu, { key: 'Enter' });

    const shiranuiItem = await screen.findByRole('menuitemradio', {
      name: /不知火 · 蝶步韶华/,
      checked: true,
    });
    expect(shiranuiItem.querySelector('[data-pet-avatar="true"] img')).toBeTruthy();
    const galleryItem = screen.getByRole('menuitem', { name: '模型管理 / 图鉴' });
    expect(galleryItem.querySelector('svg[data-pet-icon="gallery"]')).toBeTruthy();
    fireEvent.click(galleryItem);
    expect(selectPage).toHaveBeenCalledWith('desktop-pet');
  });

  it('从键盘打开扇形菜单后能按 Escape 关闭并回到角色', () => {
    render(<PetCompanion character={petCharacters.shiranui} onSelectCharacter={vi.fn()} />);
    const character = screen.getByRole('button', { name: '和不知火互动' });
    character.focus();
    fireEvent.keyDown(character, { key: 'F10', shiftKey: true });
    const menu = screen.getByRole('menu', { name: '崽记右键菜单' });
    expect(document.activeElement).toBe(menu);
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(character);
  });

  it('原生保存期间阻止重复切换，失败时保留原模型并允许重试', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    let rejectSave: (reason: Error) => void = () => {};
    let saveAttempts = 0;
    native.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'list_installed_pet_models') return installedList;
      if (cmd === 'get_desktop_pet_character') return 'shiranui';
      if (cmd === 'set_desktop_pet_character') {
        saveAttempts += 1;
        if (saveAttempts === 1) {
          return new Promise<never>((_r, reject) => {
            rejectSave = reject;
          });
        }
        return 'sp-huojinshen';
      }
      return undefined;
    });
    render(<DesktopPet />);
    const original = await screen.findByRole('button', { name: '和不知火互动' });
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: '形象与模型' }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /笼梦祸津神 · 初始/ }));
    openMenu();
    expect(screen.getByRole('menuitem', { name: '形象与模型' }).matches(':disabled')).toBe(true);
    await act(async () => rejectSave(new Error('形象偏好无法写入')));
    expect((await screen.findByRole('alert')).textContent).toContain('形象偏好无法写入');
    expect(screen.getByRole('button', { name: '和不知火互动' })).toBe(original);
    fireEvent.click(screen.getByRole('menuitem', { name: '形象与模型' }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /笼梦祸津神 · 初始/ }));
    await screen.findByRole('button', { name: '和笼梦祸津神互动' });
    expect(native.invoke).toHaveBeenCalledWith('set_desktop_pet_character', {
      character: 'sp-huojinshen',
    });
  });

  it('网页工作台与桌崽图鉴请求保留明确导航目标', async () => {
    const select = vi.fn();
    render(
      <>
        <Workbench select={select} />
        <PetCompanion character={petCharacters.shiranui} onSelectCharacter={vi.fn()} preview />
      </>,
    );
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: '打开工作台' }));
    expect(select).toHaveBeenCalledWith('workbench');
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: '形象与模型' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: '模型管理 / 图鉴' }));
    expect(select).toHaveBeenCalledWith('desktop-pet');
  });
});
