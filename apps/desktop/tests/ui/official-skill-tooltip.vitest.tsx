/** @file 验证官网正文与升级分开呈现，并覆盖实际遗漏条文和变化技能。 */
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { SkillTooltip } from '@zaiji/game-assets';
import { getHeroSkills } from '../../src/shared/catalog/skill-details';

it('孔雀五级技能显示命中转攻击，一级技能仍将该效果标为未达到', async () => {
  /** skills 按账号真实一级选择，仍保留完整的升级参考。 */
  const skills = await getHeroSkills({
    heroId: 550,
    count: 1,
    awake: 1,
    skills: [{ skill_id: 5502, level: 1 }],
  });
  /** skill、container 和 rerender 用于核对同一技能从一级到五级的状态。 */
  const skill = skills?.[0];
  expect(skill).toBeTruthy();
  const { container, rerender } = render(<SkillTooltip skill={skill!} />);
  expect(screen.getByText('基础效果 · 等级变化见下方升级说明')).toBeTruthy();
  /** upgrade 是不能从基础正文中遗漏的五级命中转换。 */
  const upgrade = [...container.querySelectorAll('.skill-upgrade-row')].find((row) =>
    row.textContent?.includes('每拥有1%效果命中'),
  );
  expect(upgrade?.getAttribute('data-status')).toBe('未达到');
  rerender(<SkillTooltip skill={{ ...skill!, level: 5 }} />);
  expect(
    container.querySelector('.skill-upgrade-row[data-status="当前等级"]')?.textContent,
  ).toContain('每拥有1%效果命中');
});

it('大天狗补入行动条条文，孔雀的变化技能保留独立升级参考', async () => {
  /** skills 与 unmount 核对官网新增正文并在切换前移除旧浮层。 */
  const skills = await getHeroSkills({
    heroId: 217,
    count: 1,
    awake: 1,
    skills: [{ skill_id: 2173, level: 5 }],
  });
  const { unmount } = render(<SkillTooltip skill={skills![0]} />);
  expect(screen.getByText(/每命中1名敌方目标/)).toBeTruthy();
  unmount();
  /** peacock 检查未持有时也能阅读变化技能的升级参考。 */
  const peacock = await getHeroSkills({ heroId: 550, count: 0 });
  render(<SkillTooltip skill={peacock!.find((skill) => skill.id === '5503')!} />);
  expect(screen.getByText(/追加的斩击无视240点防御（关联技能升级参考）/)).toBeTruthy();
});

it('鬼使黑的变化技能不会因旧资料逐级展开而重复展示五份', async () => {
  /** skills 来自真实数据，核对旧引用与官网变化技能合并后的展示。 */
  const skills = await getHeroSkills({ heroId: 211, count: 0 });
  const { container } = render(
    <SkillTooltip skill={skills!.find((item) => item.id === '2111')!} />,
  );
  expect(
    [...container.querySelectorAll('p > b')].filter((item) => item.textContent === '追魂：'),
  ).toHaveLength(1);
});
