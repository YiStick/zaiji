/** @file 验证契灵卡片术印顺序、角色图标和外观映射。 */
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HunlingGrid } from '../../src/features/account-read/components/HunlingGrid';
import { markIcon, markRole } from '../../src/features/assets/hunling-mark-icons';

describe('契灵卡片', () => {
  it('按编号合并同一实例的重复术印，显示数量、角色及绮彩图片', () => {
    render(
      <HunlingGrid
        rows={[
          {
            uid: 'a',
            id: 103,
            name: '小黑',
            star: 6,
            level: 0,
            mark_gid: 1,
            shiny: true,
            shinyText: '绮彩',
            marks: [2, 4, 2],
          },
        ]}
      />,
    );
    /** card 是用户当前持有的契灵实例。 */
    const card = screen.getByRole('article');
    expect(
      Array.from(card.querySelectorAll('.hunling-details div'), (item) => item.textContent),
    ).toEqual(['品质绮彩', '星级6星', '等级0级', '阴阳师／英杰晴明']);
    expect(within(card).getByText('2 × 术印·缚')).toBeTruthy();
    expect(within(card).getByText('1 × 术印·一式')).toBeTruthy();
    expect(card.querySelectorAll('.hunling-mark')).toHaveLength(2);
    expect(card.querySelector('img')?.getAttribute('src')).toMatch(
      /103-shiny-transparent\.(webp|png)$/,
    );
  });
  it('名称相同但效果不同的术印不合并，重复的未知编号仍计数', () => {
    render(<HunlingGrid rows={[{ uid: 'a', marks: [29, 30, 29, 999, 999] }]} />);
    /** card 保留不同占卜效果及未知术印数量。 */
    const card = screen.getByRole('article');
    expect(within(card).getByText('2 × 术印·占卜')).toBeTruthy();
    expect(within(card).getByText('1 × 术印·占卜')).toBeTruthy();
    expect(within(card).getByText('2 × 未知术印（999）')).toBeTruthy();
    expect(card.querySelectorAll('.hunling-mark')).toHaveLength(3);
  });
  it('普通契灵使用图鉴中的完整形象作为卡片背景', () => {
    render(<HunlingGrid rows={[{ uid: 'a', id: 103, shiny: false, marks: [] }]} />);
    /** artwork 为游戏图鉴完整形象，作为装饰性卡片背景。 */
    const artwork = screen.getByRole('article').querySelector('.hunling-art img');
    expect(artwork?.getAttribute('src')).toContain('103-game.png');
  });
  it('已核实的术印返回对应技能图标，未识别的组和编号不猜测', () => {
    expect(markRole(3)).toBe('源博雅');
    expect(markRole(999)).toBe('角色未识别');
    expect(markIcon(2)).toContain('/assets/skills/');
    expect(markIcon('2')).toBe(markIcon(2));
    expect(markIcon(40)).toBe(
      '/assets/skills/game-ef2d9057eb63d2a5c3bd3c82a50036d7a0924c0343339762dbe539e5fe4f3f85.png',
    );
    expect(markIcon(0)).toBeNull();
    expect(markIcon(999)).toBeNull();
  });
});
