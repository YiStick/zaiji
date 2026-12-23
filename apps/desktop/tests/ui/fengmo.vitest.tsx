/** @file 验证逢魔答题的检索、分页、复制及停用旧版导入数据。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { FengmoPage } from '../../src/features/fengmo/FengmoPage';

beforeEach(() => {
  localStorage.clear();
});

it('离线查询问题和答案，切换模式清除旧选择，零结果不保留旧答案', async () => {
  /** 复制接口仅写入测试替身。 */
  const copy = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } });
  render(<FengmoPage />);
  expect(screen.getByText('全部 725 道题目')).toBeTruthy();
  expect(screen.getByText('492', { selector: 'strong' })).toBeTruthy();
  expect(screen.getAllByRole('button', { name: /^查看题目/ })).toHaveLength(12);
  fireEvent.click(screen.getByRole('button', { name: '下一页' }));
  fireEvent.change(screen.getByLabelText('问题关键词'), { target: { value: '阿修罗 理性' } });
  expect(screen.getAllByRole('button', { name: /^查看题目/ })).toHaveLength(1);
  expect(screen.queryByRole('button', { name: '下一页' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '复制答案' }));
  await waitFor(() => expect(copy).toHaveBeenCalledWith('9'));
  fireEvent.click(screen.getByLabelText('搜答案'));
  fireEvent.change(screen.getByLabelText('答案关键词'), { target: { value: '炼狱之门' } });
  expect(
    within(screen.getByRole('complementary', { name: '答案核对' })).getByRole('heading', {
      level: 3,
    }).textContent,
  ).toContain('阿修罗');
  fireEvent.change(screen.getByLabelText('答案关键词'), { target: { value: '未收录XYZ' } });
  expect(screen.getByText('没有找到匹配题目')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '复制答案' })).toBeNull();
});

it('列表只显示一次同题干，详情可展开原始选项，搜答案时展开匹配组', () => {
  /** 以有六组选项的客户端题目验证列表与详情。 */
  const question = '以下式神中，有兄弟或姐妹是谁？';
  const label = `查看题目：${question}`;
  render(<FengmoPage />);
  fireEvent.change(screen.getByLabelText('问题关键词'), { target: { value: question } });
  expect(screen.getAllByRole('button', { name: label })).toHaveLength(1);
  expect(within(screen.getByRole('button', { name: label })).getByText('6 组选项')).toBeTruthy();
  /** 选项组可按客户端的四个选项定位。 */
  const detail = screen.getByRole('complementary', { name: '答案核对' });
  const summary = within(detail).getByText('跳跳哥哥 / 雪女 / 荒川之主 / 独眼小僧');
  const variant = summary.closest('details');
  expect(variant?.open).toBe(false);
  fireEvent.click(summary);
  expect(variant?.open).toBe(true);
  expect(within(variant!).getByRole('button', { name: '复制答案' })).toBeTruthy();
  expect(within(variant!).getByText('跳跳哥哥', { selector: 'b' })).toBeTruthy();

  fireEvent.click(screen.getByLabelText('搜答案'));
  fireEvent.change(screen.getByLabelText('答案关键词'), { target: { value: '跳跳妹妹' } });
  expect(screen.getAllByRole('button', { name: label })).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: label }));
  /** 答案查询进入题目详情时，直接展开命中的选项组。 */
  const matchedDetail = within(screen.getByRole('complementary', { name: '答案核对' }));
  const matchedSummary = matchedDetail.getByText('跳跳妹妹 / 犬神 / 兵俑 / 古笼火');
  const matchedVariant = matchedSummary.closest('details');
  expect(matchedVariant?.open).toBe(true);
  expect(within(matchedVariant!).getByText('跳跳妹妹', { selector: 'b' })).toBeTruthy();
});

it('停用旧版导入题库，查询继续使用内置答案且不修改旧数据', () => {
  /** legacy 保存旧版导入的同题答案，用于确认新版不会隐式覆盖内置题库。 */
  const legacy = JSON.stringify([
    { question: '阿修罗「理性」印记的获得上限是?', answer: '旧版自定义答案' },
  ]);
  localStorage.setItem('zaiji-fengmo-questions-v1', legacy);
  render(<FengmoPage />);
  fireEvent.change(screen.getByLabelText('问题关键词'), { target: { value: '阿修罗 理性' } });
  expect(
    within(screen.getByRole('complementary', { name: '答案核对' })).getByText('9', {
      selector: 'b',
    }),
  ).toBeTruthy();
  expect(screen.queryByText('旧版自定义答案')).toBeNull();
  expect(screen.queryByText('题库来源与补充')).toBeNull();
  expect(screen.queryByRole('button', { name: '导入本地题库' })).toBeNull();
  expect(screen.queryByLabelText('选择题库文件')).toBeNull();
  expect(localStorage.getItem('zaiji-fengmo-questions-v1')).toBe(legacy);
});
