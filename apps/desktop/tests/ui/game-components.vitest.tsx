/** @file 验证玩家可见的技能、御魂和复制交互。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SoulIdentity, SoulStats } from '../../src/features/souls/display';
import type { DisplaySkill } from '../../src/shared/catalog/skill-model';
import { ShikigamiAvatar, SkillList } from '@zaiji/game-assets';
import { CopyButton, CopyText } from '@zaiji/ui';
import { waitForTooltipClosed } from './ui-test-helpers';

/** skill 是包含各等级说明的测试技能，不依赖线上资料。 */
const skill: DisplaySkill = {
  id: '1',
  level: 1,
  detail: {
    name: '测试技能',
    type: '普攻',
    icon: '/skill.png',
    levels: [
      { level: 1, description: '造成伤害', cost: 0 },
      { level: 2, upgrade: '伤害提升' },
    ],
  },
};

describe('游戏资产组件', () => {
  it('技能悬浮显示未升级效果，键盘可关闭浮层', async () => {
    render(
      <div className="app-shell">
        <SkillList skills={[skill]} />
      </div>,
    );
    /** button 是实际等级为一级的技能。 */
    const button = screen.getByRole('button', { name: '测试技能，1级' });
    fireEvent.mouseEnter(button);
    expect(screen.getByRole('tooltip').textContent).toContain('伤害提升');
    expect(screen.getByRole('tooltip').textContent).toContain('鬼火 0');
    fireEvent.keyDown(button, { key: 'Escape' });
    await waitForTooltipClosed();
    fireEvent.focus(button);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.blur(button);
    await waitForTooltipClosed();
  });

  it('未持有和联结技能不伪造等级，缺失图标明确提示', async () => {
    render(
      <SkillList
        skills={[
          { id: '2', level: null, unowned: true },
          { id: '3', level: null, link: true, targets: '大天狗' },
        ]}
      />,
    );
    const skill2 = screen.getByRole('button', { name: '技能 2，等级未知' });
    fireEvent.mouseEnter(skill2);
    expect(screen.getByRole('tooltip').textContent).toContain('未持有 · 1级资料');
    expect(screen.getByRole('tooltip').textContent).toContain('技能图标资料暂缺');
    fireEvent.keyDown(skill2, { key: 'Escape' });
    await waitForTooltipClosed();
    fireEvent.mouseEnter(screen.getByRole('button', { name: '技能 3，联结技能，无等级' }));
    expect(screen.getByRole('tooltip').textContent).toContain('可联结形态：大天狗');
  });

  it('头像加载失败后显示占位，切换地址可再次加载', () => {
    /** rerender 用于模拟切换到另一张头像。 */
    const { rerender } = render(<ShikigamiAvatar name="测试式神" src="/bad.png" />);
    fireEvent.error(screen.getByAltText('测试式神头像'));
    expect(screen.getByLabelText('测试式神头像不可用')).toBeTruthy();
    rerender(<ShikigamiAvatar name="测试式神" src="/good.png" />);
    expect(screen.getByAltText('测试式神头像').getAttribute('src')).toBe('/good.png');
  });

  it('御魂显示位置、主属性和已核对的强化次数', () => {
    render(
      <>
        <SoulIdentity row={{ name: '测试御魂', equipId: 120006, soulIcon: '/soul.png' }} />
        <SoulStats main attrs={{ attackAdditionVal: 486 }} />
        <SoulStats
          attrs={{ speedAdditionVal: 5 }}
          rolls={[
            ['speedAdditionVal', 2],
            ['speedAdditionVal', 3],
          ]}
        />
      </>,
    );
    expect(document.querySelector('.soul-position-frame')?.getAttribute('src')).toContain(
      'frame-2.png',
    );
    expect(screen.getByText('+486')).toBeTruthy();
    expect(screen.getByLabelText('强化 1 次').textContent).toBe('+1');
  });

  it('复制成功与失败均有可见反馈', async () => {
    /** writeText 模拟系统剪贴板先成功后失败。 */
    const writeText = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('不可用'));
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(
      <>
        <CopyText label="角色编号" value="123" />
        <CopyButton label="复制编号" value="123" />
      </>,
    );
    expect(screen.getByText('123')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '复制编号' }));
    expect(await screen.findByText('已复制')).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith('123');
    fireEvent.click(screen.getByRole('button', { name: '复制编号' }));
    expect(await screen.findByText('复制失败，请手动复制')).toBeTruthy();
  });
});
