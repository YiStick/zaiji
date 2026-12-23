/** @file 验证博主推荐页面（版本 A）交互筛选、收藏、复制反馈、详情弹框、仓库联动与应用路由挂载。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { CreatorRecommendationsPage } from '../../src/features/creator-recommendations/CreatorRecommendationsPage';
import { clearCreatorFavorites } from '../../src/features/creator-recommendations/services/creator-favorites';
import { selectChoiceOption } from './ui-test-helpers';

/** 隔离原生命令，防止通过 App 挂载路由时触发真实后端调用。 */
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => []) }));

describe('博主推荐页面（版本 A）UI 集成验证', () => {
  beforeEach(() => {
    localStorage.clear();
    clearCreatorFavorites();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('默认展示 44 位活跃博主且剔除已移除/停更账号，支持分类、主攻开关与四平台筛选', () => {
    render(<CreatorRecommendationsPage />);
    expect(screen.getAllByRole('article')).toHaveLength(44);
    expect(screen.getAllByRole('img', { name: /头像$/ })).toHaveLength(43);
    expect(screen.queryByRole('img', { name: '抖音吊哥 头像' })).toBeNull();
    expect(screen.queryByText('小琨爱小蛊')).toBeNull();
    expect(screen.queryByText('招财日记阴阳师')).toBeNull();
    expect(screen.queryByText('老王道馆（lwdg）')).toBeNull();
    expect(screen.getByText('小店王二')).toBeTruthy();
    expect(screen.getByText('姝酱的小本本')).toBeTruthy();

    /** 切至道馆赛道后勾选「仅看主攻本赛道」，跨赛道兼顾博主会被过滤。 */
    const categoryGroup = screen.getByRole('group', { name: '博主一级赛道分类' });
    fireEvent.click(within(categoryGroup).getByRole('button', { name: /道馆类博主/ }));
    const withSecondaryCount = screen.getAllByRole('article').length;
    expect(withSecondaryCount).toBeGreaterThan(10);
    fireEvent.click(screen.getByRole('checkbox', { name: '仅看主攻本赛道' }));
    expect(screen.getAllByRole('article')).toHaveLength(10);

    /** 切回全部后验证四大平台筛选胶囊均可生效。 */
    fireEvent.click(within(categoryGroup).getByRole('button', { name: /^全部/ }));
    const platformGroup = screen.getByRole('group', { name: '按平台筛选' });
    fireEvent.click(within(platformGroup).getByRole('button', { name: /微博/ }));
    expect(screen.getAllByRole('article').length).toBeGreaterThan(0);
    fireEvent.click(within(platformGroup).getByRole('button', { name: /小红书/ }));
    expect(screen.getAllByRole('article').length).toBeGreaterThan(0);
    fireEvent.click(within(platformGroup).getByRole('button', { name: /抖音/ }));
    expect(screen.getAllByRole('article').length).toBeGreaterThan(0);
    fireEvent.click(within(platformGroup).getByRole('button', { name: /B站/ }));
    expect(screen.getAllByRole('article').length).toBeGreaterThan(0);
    fireEvent.click(within(platformGroup).getByRole('button', { name: /^全部/ }));
    expect(screen.getAllByRole('article')).toHaveLength(44);
  });

  it('支持场景热词、关键词搜索、排序、空状态一键重置与收藏过滤', () => {
    render(<CreatorRecommendationsPage />);

    /** 点击高频玩法热词并验证可再次点击取消。 */
    const sceneBtn = screen.getByRole('button', { name: '超鬼王' });
    fireEvent.click(sceneBtn);
    expect(sceneBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getAllByRole('article').length).toBeLessThan(44);
    fireEvent.click(sceneBtn);
    expect(screen.getAllByRole('article')).toHaveLength(44);

    /** 搜索无命中时展示空态并支持一键重置。 */
    const searchInput = screen.getByRole('textbox', { name: '搜索博主' });
    fireEvent.change(searchInput, { target: { value: '不存在的测试博主XYZ' } });
    expect(screen.getByText('没有匹配的博主')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '重置全部筛选' }));
    expect(screen.getAllByRole('article')).toHaveLength(44);

    /** 收藏大肾2023后切换排序与「仅看已收藏」。 */
    fireEvent.click(screen.getByRole('button', { name: '收藏 大肾2023' }));
    selectChoiceOption('博主列表排序', '已收藏优先');
    expect(screen.getAllByRole('article')[0].getAttribute('aria-label')).toBe('大肾2023');

    fireEvent.click(screen.getByRole('button', { name: /仅看已收藏/ }));
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.getByRole('article', { name: '大肾2023' })).toBeTruthy();

    fireEvent.change(searchInput, { target: { value: '大肾' } });
    fireEvent.click(screen.getByRole('button', { name: '清空搜索关键词' }));
    fireEvent.click(screen.getByRole('button', { name: '重置筛选' }));
    expect(screen.getAllByRole('article')).toHaveLength(44);
  });

  it('支持详情弹框核验明细、活跃依据、社区提示、复制反馈与仓库联动跳转', async () => {
    /** writeText 模拟系统剪贴板写入成功；onOpenSection 记录客户端内部跳转。 */
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const onOpenSection = vi.fn();

    render(<CreatorRecommendationsPage onOpenSection={onOpenSection} />);

    /** 打开大肾2023详情，校验直链、补充入口、弹框收藏、复制链接与跳转阵容推荐。 */
    const dashenCard = screen.getByRole('article', { name: '大肾2023' });
    fireEvent.click(within(dashenCard).getByRole('button', { name: '查看详情' }));
    const dialog = screen.getByRole('dialog', { name: '大肾2023' });
    expect(within(dialog).getByText('2024–2026 活跃核查依据')).toBeTruthy();
    const biliLink = within(dialog).getByRole('link', { name: /直达B站主页/ });
    expect(biliLink.getAttribute('href')).toBe('https://space.bilibili.com/500310511');
    expect(biliLink.getAttribute('target')).toBe('_blank');
    expect(biliLink.getAttribute('rel')).toBe('noreferrer');
    expect(within(dialog).getByRole('link', { name: /PVE 阵容公共合集/ })).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: '收藏该博主' }));
    expect(within(dialog).getByRole('button', { name: '已收藏该博主' })).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: '复制链接' }));
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith('https://space.bilibili.com/500310511');
    fireEvent.click(screen.getByRole('button', { name: '关闭提示' }));

    fireEvent.click(within(dialog).getByRole('button', { name: /134 条 PVE 阵容合集/ }));
    expect(onOpenSection).toHaveBeenCalledWith('lineup-recommendations');

    /** 打开含社区复核提示的道馆博主详情，并验证弹框内昵称复制与站内搜兜底链接。 */
    const xiaoJianCard = screen.getByRole('article', { name: '在下小贱哥哥' });
    fireEvent.click(within(xiaoJianCard).getByRole('button', { name: '查看详情' }));
    const noteDialog = screen.getByRole('dialog', { name: '在下小贱哥哥' });
    expect(within(noteDialog).getByRole('note')).toBeTruthy();
    const searchLink = within(noteDialog).getAllByRole('link', { name: /站内搜索/ })[0];
    expect(searchLink.getAttribute('href')).toContain('https://');
    expect(searchLink.getAttribute('target')).toBe('_blank');
    fireEvent.click(within(noteDialog).getAllByRole('button', { name: '复制昵称' })[0]);
    expect(await screen.findByText(/已复制.*昵称/)).toBeTruthy();

    /** 卡片底部仅展示已入驻平台的彩色图标外链，点击直接走浏览器新开页（主页或站内搜）。 */
    fireEvent.click(within(noteDialog).getByRole('button', { name: '关闭' }));
    const shuCard = screen.getByRole('article', { name: '姝酱的小本本' });
    const shuLinks = within(shuCard).getAllByRole('link');
    expect(shuLinks).toHaveLength(4);
    expect(shuLinks[0].getAttribute('href')).toBe('https://space.bilibili.com/687489264');
    expect(shuLinks[0].getAttribute('aria-label')).toBe('B站 · 姝酱的小本本（打开主页）');
    expect(shuLinks[1].getAttribute('href')).toContain('www.douyin.com/search/');
    expect(shuLinks[1].getAttribute('aria-label')).toBe('抖音 · 姝酱的小本本（站内搜索）');
    expect(shuLinks[2].getAttribute('href')).toContain('www.xiaohongshu.com/search_result');

    /** 抖音吊哥仅入驻抖音 1 平台，不渲染未入驻平台的灰色占位图标。 */
    const diaogeCard = screen.getByRole('article', { name: '抖音吊哥' });
    expect(within(diaogeCard).getAllByRole('link')).toHaveLength(1);
    expect(within(diaogeCard).queryByText(/复制昵称/)).toBeNull();

    /** 卡片上直接点击御魂整理联动按钮也应触发 onOpenSection。 */
    const fanghanCard = screen.getByRole('article', { name: 'yys方寒' });
    fireEvent.click(within(fanghanCard).getByRole('button', { name: /御魂整理/ }));
    expect(onOpenSection).toHaveBeenCalledWith('soul-discard');

    /** 详情弹框中模拟剪贴板异常时优雅展示手动复制提示。 */
    writeText.mockRejectedValueOnce(new Error('denied'));
    fireEvent.click(within(fanghanCard).getByRole('button', { name: '查看详情' }));
    const fanghanDialog = screen.getByRole('dialog', { name: 'yys方寒' });
    fireEvent.click(within(fanghanDialog).getAllByRole('button', { name: '复制昵称' })[0]);
    expect(await screen.findByText(/复制失败，请手动复制/)).toBeTruthy();
  });

  it('通过 App 侧边栏「阵容管理 → 博主推荐」正常按需挂载且无规划占位', async () => {
    localStorage.setItem('zaiji-startup-page-v1', 'reading');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '阵容管理' }));
    fireEvent.click(screen.getByRole('button', { name: '博主推荐' }));
    expect(await screen.findByRole('heading', { level: 1, name: '博主推荐' })).toBeTruthy();
    expect(screen.queryByText('此页面正在规划中，敬请期待。')).toBeNull();
    expect(screen.getAllByRole('article')).toHaveLength(44);
  });
});
