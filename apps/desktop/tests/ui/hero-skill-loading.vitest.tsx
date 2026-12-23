/** @file 验证技能资料的加载提示、失败重试和快速切换式神时的旧请求隔离。 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { HeroSkillCell } from '../../src/features/account-read/components/HeroSkillCell';
import type { DisplaySkill } from '../../src/shared/catalog/skill-model';

/** details 替代异步资料加载，仅验证界面状态和真实等级的保留。 */
const details = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('../../src/shared/catalog/skill-details', () => ({ getHeroSkills: details.load }));

beforeEach(() => details.load.mockReset());

it('失败与没有技能分开提示，并允许用户重试加载', async () => {
  details.load
    .mockRejectedValueOnce(new Error('导入失败'))
    .mockResolvedValueOnce([{ id: '11', name: '测试技能', level: 3 }]);
  render(<HeroSkillCell row={{ heroId: 1, count: 1 }} />);
  expect(screen.getByRole('status').textContent).toContain('加载技能资料');
  expect((await screen.findByRole('alert')).textContent).toContain('加载失败');
  expect(screen.queryByText('无技能记录')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '重试加载技能资料' }));
  expect(await screen.findByRole('button', { name: '测试技能，3级' })).toBeTruthy();
  expect(details.load).toHaveBeenCalledTimes(2);
});

it('快速切换式神后不展示旧请求返回的技能', async () => {
  /** finishOld 控制旧请求返回；old 保持旧式神尚未完成的加载。 */
  let finishOld: (skills: DisplaySkill[]) => void = () => {};
  const old = new Promise<DisplaySkill[]>((resolve) => {
    finishOld = resolve;
  });
  details.load
    .mockReturnValueOnce(old)
    .mockResolvedValueOnce([{ id: '21', name: '当前技能', level: 5 }]);
  const { rerender } = render(<HeroSkillCell row={{ heroId: 1, count: 1 }} />);
  rerender(<HeroSkillCell row={{ heroId: 2, count: 1 }} />);
  expect(await screen.findByRole('button', { name: '当前技能，5级' })).toBeTruthy();
  await act(async () => {
    finishOld([{ id: '11', name: '过期技能', level: 1 }]);
    await old;
  });
  expect(screen.queryByRole('button', { name: '过期技能，1级' })).toBeNull();
  expect(screen.getByRole('button', { name: '当前技能，5级' })).toBeTruthy();
});

it('同一式神改变实际等级和觉醒条件后重新选择，普通渲染不重复请求', async () => {
  /** row 是同一账号的技能记录，rerender 分别模拟普通渲染和真实读取条件变化。 */
  const row = { heroId: 1, count: 1, awake: 0, skills: [{ skill_id: 11, level: 1 }] };
  details.load
    .mockResolvedValueOnce([{ id: '11', name: '技能', level: 1 }])
    .mockResolvedValueOnce([{ id: '11', name: '觉醒技能', level: 5 }]);
  const { rerender } = render(<HeroSkillCell row={row} />);
  await screen.findByRole('button', { name: '技能，1级' });
  rerender(<HeroSkillCell row={{ ...row }} />);
  expect(details.load).toHaveBeenCalledOnce();
  rerender(<HeroSkillCell row={{ ...row, awake: 1, skills: [{ skill_id: 11, level: 5 }] }} />);
  expect(await screen.findByRole('button', { name: '觉醒技能，5级' })).toBeTruthy();
  expect(details.load).toHaveBeenCalledTimes(2);
});

it('成功读取的空结果继续区分素材、未持有和没有技能记录', async () => {
  details.load.mockResolvedValue([]);
  const { rerender } = render(<HeroSkillCell row={{ heroId: 499, rarity: '素材' }} />);
  await screen.findByText('无技能');
  rerender(<HeroSkillCell row={{ heroId: 999, count: 0 }} />);
  await screen.findByText('资料缺失');
  rerender(<HeroSkillCell row={{ heroId: 999, count: 1 }} />);
  await screen.findByText('无技能记录');
});
