/** @file 验证策略默认值、明确技能说明及达摩占位，不把任意成员当作真实达摩上阵。 */
import { expect, it } from 'vitest';
import { lineupRecommendations } from '../src/features/lineup-recommendations/model/recommendation-catalog';
import { recommendationMembers } from '../src/features/lineup-recommendations/model/recommendation-members';
import { filterRecommendations } from '../src/features/lineup-recommendations/model/recommendation-filter';

it('任意式神使用奉为达摩头像，阴阳师和未知成员保持各自身份', () => {
  /** entry、members 使用真实魂十方案验证两个自由位置。 */
  const entry = lineupRecommendations[0];
  const members = recommendationMembers(entry);
  expect(members.every((member) => member.action === '妖术')).toBe(true);
  expect(
    members
      .filter((member) => member.role === 'flexible')
      .map((member) => [member.name, member.avatar]),
  ).toEqual([
    ['任意式神', '/assets/shikigami/412.png'],
    ['任意式神', '/assets/shikigami/412.png'],
  ]);
  expect(members[0].avatar).toBe('/assets/roles/15.png');
  const noLoadout = lineupRecommendations.find((item) => item.id === 'lineup-2260ec4c')!;
  expect(recommendationMembers(noLoadout)[0]?.avatar).toBeNull();
  expect(
    recommendationMembers({ ...noLoadout, composition: '石长姬' }).find(
      (member) => member.role === 'unknown',
    )?.avatar,
  ).toBeNull();
});

it('技能策略和等级分别使用原文，否定锁二的说明不会误显示锁二', () => {
  /** membersFor 只按稳定编号选择已核对资料，name 为完整成员名。 */
  const memberFor = (id: string, name: string) => {
    const entry = lineupRecommendations.find((row) => row.id === id);
    if (!entry) throw new Error('测试阵容缺失');
    return recommendationMembers(entry).find((member) => member.name === name);
  };
  expect(memberFor('lineup-2883a41c', '雪御前')?.action).toBe('锁三技能');
  expect(memberFor('lineup-f2c67903', '卑弥呼')?.action).toBe('开三技能');
  expect(memberFor('lineup-9c5edcc5', '龙吟铃鹿御前')?.action).toBe('普攻');
  expect(memberFor('lineup-99faec3a', '卑弥呼')?.skills).toBe('技能 X/4/X');
  expect(memberFor('lineup-99faec3a', '卑弥呼')?.action).toBe('妖术');
  expect(memberFor('lineup-fb815af8', '鬼王酒吞童子')?.skills).toBe('技能 1/1/1');
  expect(memberFor('lineup-d9dbb5a9', '伊邪那美')?.action).toBe('锁普攻');
  expect(memberFor('lineup-6682995e', '帝释天')?.action).toBe('妖术');
});

it('原作者和整理者分别保留，未知作者不伪造为整理者，并可按作者检索', () => {
  expect(lineupRecommendations.filter((entry) => entry.originalAuthor !== null)).toHaveLength(112);
  expect(lineupRecommendations[0].originalAuthor).toBeNull();
  expect(lineupRecommendations[0].curator).toBe('大肾2023');
  expect(
    lineupRecommendations.find((entry) => entry.id === 'lineup-2883a41c')?.originalAuthor,
  ).toBe('TheresaTheEterna');
  expect(lineupRecommendations.find((entry) => entry.id === 'lineup-2883a41c')?.curator).toBeNull();
  expect(lineupRecommendations.find((entry) => entry.title === '魂王18-19S')?.originalAuthor).toBe(
    '山风保护协会会长',
  );
  expect(
    lineupRecommendations.find((entry) => entry.title === '月魔兔 14S 卡技能')?.originalAuthor,
  ).toBe('苍穹鸣');
  expect(
    filterRecommendations(lineupRecommendations, {
      query: '山风保护协会会长',
      category: '',
      difficulty: 0,
    }).map((entry) => entry.title),
  ).toEqual(['魂王18-19S']);
});
