/** @file 核对注意事项在卡片默认两行截断、超长悬停浮层全文展示、短文无冗余提示以及详情完整直出。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RecommendationNotes } from '../../src/features/lineup-recommendations/components/RecommendationNotes';
import { LineupRecommendationsPage } from '../../src/features/lineup-recommendations/LineupRecommendationsPage';

/** 标题与注意事项来自用户提供的当前契灵文档截图，保留 X4X 和 06 原始写法。 */
const noteCases = [
  ['探查 6S', '卑弥呼记得开3'],
  ['镇墓兽 7S 卡技能', '需要X4X卑弥呼，且式神需要卡攻击'],
  ['镇墓兽 8S 卡技能', '需要X4X06 X4X卑弥呼'],
  ['镇墓兽 9S', '06记得普攻'],
  ['薙魂 9S 不觉醒石', '石长姬需要不觉醒'],
] as const;

afterEach(() => {
  vi.restoreAllMocks();
});

it.each(noteCases)(
  '“%s”的短注意事项在卡片不触发多余浮层，且完整显示在配置详情中',
  (title, note) => {
    render(<LineupRecommendationsPage />);
    fireEvent.click(screen.getByRole('button', { name: '契灵副本' }));
    fireEvent.change(screen.getByLabelText('搜索阵容或式神'), { target: { value: title } });
    /** card 按完整标题选择对应方案，防止同名或相近耗时阵容串用说明。 */
    const card = screen.getByRole('article', { name: title });
    const notesRegion = within(card).getByRole('region', { name: '注意事项' });
    expect(notesRegion.getAttribute('data-clamped')).toBe('true');
    expect(notesRegion.getAttribute('data-overflowing')).toBe('false');
    expect(notesRegion.getAttribute('tabindex')).toBeNull();
    expect(within(notesRegion).queryByText('悬停查看全部')).toBeNull();
    expect(within(notesRegion).queryByRole('tooltip')).toBeNull();
    expect(within(notesRegion).getByText(note, { exact: true })).toBeTruthy();

    fireEvent.click(within(card).getByRole('button', { name: '配置详情' }));
    /** dialog 必须显示本条原文；此用例验证渲染链路而非仅检查 JSON 字段。 */
    const dialog = screen.getByRole('dialog', { name: '阵容详情' });
    expect(within(dialog).getByRole('heading', { name: '配置与操作说明' })).toBeTruthy();
    expect(within(dialog).getByText(note, { exact: true })).toBeTruthy();
  },
);

it('超长注意事项在卡片默认两行截断并由浮层渲染全文，详情弹框保持直接展示', () => {
  render(<LineupRecommendationsPage />);
  fireEvent.change(screen.getByLabelText('搜索阵容或式神'), { target: { value: '魂王20-21S' } });
  const card = screen.getByRole('article', { name: /魂王20-21S/ });
  const notesRegion = within(card).getByRole('region', { name: '注意事项' });

  expect(notesRegion.getAttribute('data-clamped')).toBe('true');
  expect(notesRegion.getAttribute('data-overflowing')).toBe('true');
  expect(notesRegion.getAttribute('tabindex')).toBe('0');
  expect(within(notesRegion).getByText('悬停查看全部')).toBeTruthy();

  const tooltip = within(notesRegion).getByRole('tooltip');
  expect(tooltip.textContent).toContain('雪御前狂骨歌姬');
  expect(tooltip.textContent).toContain('实测SP玉藻前可换阿修罗稳20S');

  fireEvent.click(within(card).getByRole('button', { name: '配置详情' }));
  const dialog = screen.getByRole('dialog', { name: '阵容详情' });
  const detailNotes = within(dialog).getByRole('region', { name: '配置与操作说明' });
  expect(detailNotes.getAttribute('data-clamped')).toBe('false');
  expect(detailNotes.getAttribute('data-overflowing')).toBe('false');
  expect(within(detailNotes).queryByText('悬停查看全部')).toBeNull();
  expect(within(detailNotes).queryByRole('tooltip')).toBeNull();
  expect(detailNotes.textContent).toContain('雪御前狂骨歌姬');
});

it('短于两行的注意事项不显示截断提示与浮层，真实 DOM 高度溢出时正确开启浮层并支持贴底翻转', () => {
  /** 先模拟真实布局未溢出：clientHeight 与 scrollHeight 相等。 */
  const clientHeightSpy = vi
    .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
    .mockReturnValue(40);
  const scrollHeightSpy = vi
    .spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
    .mockReturnValue(40);

  const { rerender } = render(
    <RecommendationNotes notes="面板不够白蛋可换无先机增伤" clampLines={2} />,
  );
  const shortRegion = screen.getByRole('region', { name: '注意事项' });
  expect(shortRegion.getAttribute('data-overflowing')).toBe('false');
  expect(within(shortRegion).queryByText('悬停查看全部')).toBeNull();
  expect(within(shortRegion).queryByRole('tooltip')).toBeNull();

  /** 再模拟真实布局超出两行高度，且容器临近视口底部时自动向上弹出浮层。 */
  clientHeightSpy.mockReturnValue(40);
  scrollHeightSpy.mockReturnValue(112);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    top: 720,
    bottom: 840,
    left: 20,
    right: 480,
    width: 460,
    height: 120,
    x: 20,
    y: 720,
    toJSON: () => ({}),
  });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });

  rerender(
    <RecommendationNotes
      notes="第一段详细配置要求，说明速度阈值与御魂替换关系，需要悬停展开阅读完整文本。"
      clampLines={2}
    />,
  );
  const longRegion = screen.getByRole('region', { name: '注意事项' });
  expect(longRegion.getAttribute('data-overflowing')).toBe('true');
  expect(within(longRegion).getByText('悬停查看全部')).toBeTruthy();

  fireEvent.mouseEnter(longRegion);
  const tooltip = within(longRegion).getByRole('tooltip');
  expect(tooltip.getAttribute('data-placement')).toBe('top');
  expect(tooltip.textContent).toContain('第一段详细配置要求');
});
