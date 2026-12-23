/** @file 验证工具箱子菜单的展开、页面选择与当前状态。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Sidebar } from '../../src/app/components/Sidebar';

it('点击工具箱只展开分组，点击逢魔答题后保留子菜单选中状态', () => {
  /** navigation 记录实际页面跳转，父级菜单不应触发跳转。 */
  const navigation = vi.fn();
  const view = render(<Sidebar section="reading" setSection={navigation} />);
  expect(screen.queryByRole('button', { name: '逢魔答题' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '工具箱' }));
  expect(navigation).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: '工具箱' }).getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByRole('button', { name: '虚拟定位' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '阵容二维码回填' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '逢魔答题' }));
  expect(navigation).toHaveBeenCalledWith('fengmo');
  view.rerender(<Sidebar section="fengmo" setSection={navigation} />);
  expect(screen.getByRole('button', { name: '逢魔答题' }).getAttribute('aria-current')).toBe(
    'page',
  );
  fireEvent.click(screen.getByRole('button', { name: '工具箱' }));
  expect(screen.queryByRole('button', { name: '逢魔答题' })).toBeNull();
  view.rerender(<Sidebar section="game-assets" setSection={navigation} />);
  expect(screen.getByRole('button', { name: '游戏资产' }).getAttribute('aria-current')).toBe(
    'page',
  );
});

it('养成规划分组按御魂日历、结界卡合成、式神推荐顺序展示并支持切换选中', () => {
  /** navigation 记录子菜单点击目标。 */
  const navigation = vi.fn();
  const view = render(<Sidebar section="reading" setSection={navigation} />);
  fireEvent.click(screen.getByRole('button', { name: '养成规划' }));
  expect(navigation).not.toHaveBeenCalled();

  /** 校验三个子页面存在且式神推荐紧跟结界卡合成之后。 */
  const calendarButton = screen.getByRole('button', { name: '御魂日历' });
  const synthesisButton = screen.getByRole('button', { name: '结界卡合成' });
  const recommendButton = screen.getByRole('button', { name: '式神推荐' });
  expect(
    Boolean(
      synthesisButton.compareDocumentPosition(recommendButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ),
  ).toBe(true);
  expect(
    Boolean(
      calendarButton.compareDocumentPosition(synthesisButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ),
  ).toBe(true);

  fireEvent.click(recommendButton);
  expect(navigation).toHaveBeenCalledWith('shikigami-recommendations');
  view.rerender(<Sidebar section="shikigami-recommendations" setSection={navigation} />);
  const activeSub = screen.getByRole('button', { name: '式神推荐' });
  expect(activeSub.getAttribute('aria-current')).toBe('page');
  expect(activeSub.getAttribute('data-active')).toBe('true');
  expect(activeSub.classList.contains('z-nav-item')).toBe(true);
  expect(activeSub.classList.contains('z-nav-subitem')).toBe(true);
  expect(activeSub.classList.contains('z-btn')).toBe(false);

  const parentGroup = screen.getByRole('button', { name: '养成规划' });
  expect(parentGroup.classList.contains('z-nav-item')).toBe(true);
  expect(parentGroup.classList.contains('z-btn')).toBe(false);
  expect(parentGroup.classList.contains('nav-parent-active')).toBe(true);
  expect(parentGroup.getAttribute('aria-current')).toBeNull();

  // 收起包含激活子页的父分组时，父分组显示激活态但不误标 aria-current="page"
  fireEvent.click(parentGroup);
  expect(parentGroup.getAttribute('data-active')).toBe('true');
  expect(parentGroup.getAttribute('aria-expanded')).toBe('false');
  expect(parentGroup.getAttribute('aria-current')).toBeNull();
});

it('折叠态侧栏保留品牌图标无折叠按钮，叶子项禁用原生 title 并弹出 Portal Tooltip', () => {
  const navigation = vi.fn();
  const { container } = render(<Sidebar section="workbench" setSection={navigation} collapsed />);

  const brand = container.querySelector('.brand');
  expect(brand).not.toBeNull();
  expect(brand?.querySelector('.brand-mark.brand-icon img')).not.toBeNull();
  expect(brand?.querySelector('button')).toBeNull();

  const activeLeaf = screen.getByRole('button', { name: '工作台' });
  expect(activeLeaf.getAttribute('data-collapsed')).toBe('true');
  expect(activeLeaf.getAttribute('data-active')).toBe('true');
  expect(activeLeaf.getAttribute('aria-current')).toBe('page');
  expect(activeLeaf.getAttribute('title')).toBeNull();
  expect(activeLeaf.querySelector('.z-nav-item-label')).toBeNull();

  fireEvent.mouseEnter(activeLeaf.parentElement as HTMLElement);
  const tip = screen.getByRole('tooltip');
  expect(tip.textContent).toBe('工作台');
  expect(tip.parentElement).toBe(document.body);
});

it('折叠态分组不渲染内联子菜单，高亮父图标并通过 Portal 浮层 NavFlyoutMenu 切换子页面', () => {
  const navigation = vi.fn();
  const { container, rerender } = render(
    <Sidebar section="game-assets" setSection={navigation} collapsed />,
  );

  expect(container.querySelector('.nav-submenu')).toBeNull();
  expect(screen.queryByRole('button', { name: '游戏资产' })).toBeNull();

  const parentGroup = screen.getByRole('button', { name: '数据分析' });
  expect(parentGroup.getAttribute('data-collapsed')).toBe('true');
  expect(parentGroup.getAttribute('data-active')).toBe('true');
  expect(parentGroup.classList.contains('nav-parent-active')).toBe(true);
  expect(parentGroup.getAttribute('title')).toBeNull();
  expect(parentGroup.getAttribute('aria-expanded')).toBeNull();
  expect(parentGroup.getAttribute('aria-controls')).toBeNull();

  fireEvent.mouseEnter(parentGroup.parentElement as HTMLElement);
  const flyout = document.body.querySelector('[data-nav-flyout="true"]');
  expect(flyout).not.toBeNull();
  expect(flyout?.textContent).toContain('数据分析');
  expect(screen.getByRole('button', { name: '游戏资产' }).getAttribute('data-active')).toBe('true');

  fireEvent.click(screen.getByRole('button', { name: '御魂计算' }));
  expect(navigation).toHaveBeenCalledWith('soul-calculator');
  expect(document.body.querySelector('[data-nav-flyout="true"]')).toBeNull();

  rerender(<Sidebar section="soul-calculator" setSection={navigation} collapsed />);
  expect(screen.getByRole('button', { name: '数据分析' }).getAttribute('data-active')).toBe('true');

  fireEvent.click(screen.getByRole('button', { name: '工具箱' }));
  expect(document.body.querySelector('[data-nav-flyout="true"]')).not.toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '逢魔答题' }));
  expect(navigation).toHaveBeenCalledWith('fengmo');
  expect(document.body.querySelector('[data-nav-flyout="true"]')).toBeNull();
});
