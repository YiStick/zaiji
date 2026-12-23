/** @file 验证真实推荐页的筛选分页、无角色下拉的详情交互、御魂/契灵展示与官方 #TA# 二维码。 */
import { fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LineupRecommendationsPage } from '../../src/features/lineup-recommendations/LineupRecommendationsPage';

/** 每个用例清理剪贴板替身，不影响其他页面。 */
afterEach(() => vi.unstubAllGlobals());

it('默认全部阵容且固定十二项，分类标签改变返回首页，空结果隐藏分页', () => {
  render(<LineupRecommendationsPage />);
  expect(screen.getAllByRole('button', { name: '配置详情' })).toHaveLength(12);
  fireEvent.click(screen.getByRole('button', { name: '下一页' }));
  expect(screen.getByRole('navigation', { name: '分页导航' }).textContent).toContain(
    '共 143 条 · 第 2 / 12 页',
  );
  expect(screen.getByRole('button', { name: '全部阵容' }).getAttribute('aria-pressed')).toBe(
    'true',
  );
  fireEvent.click(screen.getByRole('button', { name: '日常副本' }));
  expect(screen.getByRole('navigation', { name: '分页导航' }).textContent).toContain(
    '共 15 条 · 第 1 / 2 页',
  );
  expect(screen.queryByRole('button', { name: '每页显示条数' })).toBeNull();
  expect(screen.getAllByRole('button', { name: '配置详情' })).toHaveLength(12);
  fireEvent.change(screen.getByLabelText('搜索阵容或式神'), { target: { value: '不存在的副本' } });
  expect(screen.queryAllByRole('button', { name: '配置详情' })).toHaveLength(0);
  expect(screen.queryByRole('button', { name: '下一页' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '清空筛选' }));
  expect(screen.getAllByRole('button', { name: '配置详情' })).toHaveLength(12);
  expect(screen.getByRole('navigation', { name: '分页导航' }).textContent).toContain(
    '共 143 条 · 第 1 / 12 页',
  );
});

it('卡片和详情不显示阴阳师下拉，保留内置原稿 #TA# 二维码、原码复制和焦点恢复', async () => {
  /** writeText 记录实际提交原文，navigator 只替换本用例。 */
  const writeText = vi.fn(async () => {});
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  render(<LineupRecommendationsPage />);
  /** firstCard 对应首条已补齐原生 #TA# 的魂十 9S 阵容（源赖光 + 契灵·火灵）。 */
  const firstCard = screen.getAllByRole('article')[0];
  const trigger = within(firstCard).getByRole('button', { name: '配置详情' });
  expect(screen.queryByRole('combobox', { name: '阴阳师' })).toBeNull();
  expect(within(firstCard).getByRole('heading', { name: '源赖光' })).toBeTruthy();
  trigger.focus();
  fireEvent.click(trigger);
  /** dialog 使用真实资料，code 与内置原稿 #TA# 二维码均正确呈现。 */
  const dialog = screen.getByRole('dialog', { name: '阵容详情' });
  const code = within(dialog).getByLabelText('阵容码') as HTMLTextAreaElement;
  expect(code.value).toBe('|TA|f2d5aa826bb22b8eafff978e04119c91');
  expect(within(dialog).queryByRole('combobox', { name: '阴阳师' })).toBeNull();
  expect(within(dialog).getByText('原稿 #TA# 二维码')).toBeTruthy();
  expect(within(dialog).getByRole('button', { name: '下载二维码 PNG' })).toBeTruthy();
  expect(within(dialog).queryByText(/阴阳师选择/)).toBeNull();
  fireEvent.click(within(dialog).getByRole('button', { name: '复制阵容码' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(code.value));
  expect(within(dialog).getByText('已复制')).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', { name: '关闭' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(trigger);
  expect(screen.queryByText(/平安志|参考入口|加入阵容配置/)).toBeNull();
});

it('已核实阵容展示式神御魂图标与阴阳师契灵，未注明契灵的阴阳师列留空不显示御魂框', () => {
  render(<LineupRecommendationsPage />);

  /** 检索无配装无契灵的镰鼬百战前百，验证阴阳师列不展示式神御魂占位框。 */
  fireEvent.change(screen.getByLabelText('搜索阵容或式神'), { target: { value: '镰鼬百战前百' } });
  const unconfiguredCard = screen.getByRole('article', { name: '镰鼬百战前百' });
  const emptyOnmyojiCell = within(unconfiguredCard).getByRole('article', { name: '任意阴阳师' });
  expect(within(emptyOnmyojiCell).queryByText(/御魂/)).toBeNull();
  expect(within(emptyOnmyojiCell).queryByText('技能未注明')).toBeNull();
  expect(within(emptyOnmyojiCell).queryByText('配速未注明')).toBeNull();

  /** 检索手工精校的「无蝴蝶」魂王阵容，验证式神御魂套装/主属性/配速、阴阳师契灵与生成 #TA# 二维码。 */
  fireEvent.change(screen.getByLabelText('搜索阵容或式神'), { target: { value: '无蝴蝶' } });
  const cards = screen.getAllByRole('article', { name: /魂王20-21S/ });
  expect(cards).toHaveLength(1);
  const targetCard = cards[0];
  const targetOnmyoji = within(targetCard).getByRole('article', { name: '源赖光 / 源博雅' });
  expect(within(targetOnmyoji).getByText('契灵·针女')).toBeTruthy();
  expect(within(targetOnmyoji).queryByText(/御魂/)).toBeNull();

  const xueCell = within(targetCard).getByRole('article', { name: '雪御前' });
  expect(within(xueCell).getByText('狂骨')).toBeTruthy();
  expect(within(xueCell).getByText('歌伎')).toBeTruthy();
  expect(within(xueCell).getByText('攻攻爆')).toBeTruthy();
  expect(within(xueCell).getByText('一速 >152')).toBeTruthy();

  fireEvent.click(within(targetCard).getByRole('button', { name: '配置详情' }));
  const dialog = screen.getByRole('dialog', { name: '阵容详情' });
  expect(within(dialog).getByRole('region', { name: '成员配装与契灵明细' })).toBeTruthy();
  expect(within(dialog).getByText(/契灵：针女/)).toBeTruthy();
  expect(within(dialog).getByText('御魂：狂骨·歌伎 · 主属性 攻攻爆')).toBeTruthy();
  expect(within(dialog).getByText('御魂：狂骨·歌伎 · 主属性 攻攻攻')).toBeTruthy();
  expect(within(dialog).getByText('核实配装生成 #TA#')).toBeTruthy();
  expect(within(dialog).getByRole('button', { name: '下载二维码 PNG' })).toBeTruthy();
  expect(within(dialog).getByRole('button', { name: '复制 #TA# 长码' })).toBeTruthy();
});

it('无配装的纯 |TA| 阵容不伪造二维码，提示可复制下方 |TA| 码导入', () => {
  render(<LineupRecommendationsPage />);
  fireEvent.change(screen.getByLabelText('搜索阵容或式神'), { target: { value: '镰鼬百战前百' } });
  const card = screen.getByRole('article', { name: '镰鼬百战前百' });
  fireEvent.click(within(card).getByRole('button', { name: '配置详情' }));
  const dialog = screen.getByRole('dialog', { name: '阵容详情' });
  expect(within(dialog).queryByRole('button', { name: '下载二维码 PNG' })).toBeNull();
  expect(within(dialog).queryByRole('button', { name: '去工具箱回填二维码' })).toBeNull();
  expect(
    within(dialog).getByText('当前暂无 #TA# 二维码，可复制下方 |TA| 码在游戏内导入。'),
  ).toBeTruthy();
});
