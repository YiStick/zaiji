/** @file 验证图鉴卡片形象选择、关闭时保存、重启恢复与桌宠右键同步。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DesktopPet } from '../../src/features/desktop-pet/DesktopPet';
import { DesktopPetPage } from '../../src/features/desktop-pet/DesktopPetPage';
import { useDesktopPet } from '../../src/features/desktop-pet/hooks/useDesktopPet';
import type { PetCharacter } from '../../src/features/desktop-pet/model/pet-catalog';

vi.mock('../../src/features/desktop-pet/components/PetModel', () => ({
  /** 隔离 WebGL 渲染，保留真实设置、跨窗广播与互动回应。@param props 角色与首帧回调。@returns 占位画布。 */
  PetModel: ({ character, onReady }: { character: PetCharacter; onReady: () => void }) => {
    useEffect(onReady, [onReady]);
    return <canvas aria-label={`${character.skin}模型占位`} />;
  },
}));

/** 组合真实开关与图鉴页面。@returns 测试界面。 */
function Harness() {
  const pet = useDesktopPet();
  return (
    <>
      <DesktopPetPage pet={pet} />
      {pet.enabled && <DesktopPet preview />}
    </>
  );
}

/** 找到指定式神卡片内的「设为当前」按钮。@param heroName 式神名。@returns 按钮节点。 */
async function setCardActive(heroName: string): Promise<void> {
  const cardTrigger = await screen.findByRole('button', { name: `查看 ${heroName} 详情` });
  const card = cardTrigger.closest('article');
  if (!card) throw new Error(`未找到 ${heroName} 卡片`);
  const btn = within(card).getByRole('button', { name: '设为当前' });
  await waitFor(() => expect(btn.matches(':disabled')).toBe(false));
  fireEvent.click(btn);
}

describe('桌宠形象选择', () => {
  beforeEach(() => localStorage.clear());

  it('关闭时可在式神卡片保存不知火，开启和重启后仍恢复不知火', async () => {
    const first = render(<Harness />);
    await screen.findByText('已下载 3');
    await setCardActive('不知火');
    await waitFor(() =>
      expect(localStorage.getItem('yys-helper.desktop-pet-character')).toBe('shiranui'),
    );
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('switch'));
    await screen.findByRole('complementary', { name: '不知火桌宠' });
    fireEvent.click(screen.getByRole('button', { name: '和不知火互动' }));
    expect(screen.getByText('星火微明，与你作伴。')).toBeDefined();
    first.unmount();

    const second = render(<Harness />);
    await screen.findByRole('complementary', { name: '不知火桌宠' });
    await setCardActive('大天狗·高天铁羽');
    await screen.findByRole('complementary', { name: '大天狗桌宠' });
    expect(screen.queryByRole('complementary', { name: '不知火桌宠' })).toBeNull();
    second.unmount();
  });

  it('笼梦祸津神可在关闭时设为当前，开启与重启后恢复 SP 形象且仅一个桌崽', async () => {
    const first = render(<Harness />);
    await screen.findByText('已下载 3');
    await setCardActive('笼梦祸津神');
    await waitFor(() =>
      expect(localStorage.getItem('yys-helper.desktop-pet-character')).toBe('sp-huojinshen'),
    );
    fireEvent.click(screen.getByRole('switch'));
    await screen.findByRole('complementary', { name: '笼梦祸津神桌宠' });
    fireEvent.click(screen.getByRole('button', { name: '和笼梦祸津神互动' }));
    expect(screen.getByText('梦醒之前，我会陪在这里。')).toBeDefined();
    expect(screen.getAllByRole('complementary')).toHaveLength(1);
    first.unmount();

    const second = render(<Harness />);
    await screen.findByRole('complementary', { name: '笼梦祸津神桌宠' });
    expect(screen.getAllByRole('complementary')).toHaveLength(1);
    second.unmount();
  });

  it('从桌崽右键切换已下载形象会同步顶部当前胶囊，重启仍保留所选形象', async () => {
    localStorage.setItem('yys-helper.desktop-pet', 'true');
    localStorage.setItem('yys-helper.desktop-pet-character', 'ootengu');
    const first = render(<Harness />);
    fireEvent.contextMenu(await screen.findByRole('button', { name: '和大天狗互动' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '形象与模型' }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /不知火 · 蝶步韶华/ }));
    await screen.findByRole('complementary', { name: '不知火桌宠' });
    expect(screen.getByRole('button', { name: '查看当前桌崽 不知火 详情' })).toBeTruthy();
    first.unmount();

    render(<Harness />);
    await screen.findByRole('complementary', { name: '不知火桌宠' });
  });
});
