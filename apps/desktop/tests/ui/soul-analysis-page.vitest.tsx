/** @file 「御魂分析」主页面 UI 集成测试：覆盖无缓存手动触发、三板块串联、缓存秒开与进度弹框。 */
import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SoulAnalysisPage } from '../../src/features/soul-analysis/SoulAnalysisPage';
import {
  createDefaultPveAssistOptions,
  createDefaultPveMatrixOptions,
} from '../../src/features/soul-analysis/model/pve-options';
import { DEFAULT_SPEED_MODES } from '../../src/features/soul-analysis/model/speed-groups';
import { clearFullAnalysisCache } from '../../src/features/soul-analysis/services/full-analysis-cache';
import { createFullAnalysisRunner } from '../../src/features/soul-analysis/services/analysis-runner';
import { makeAnalysisTestSnapshot, makeMockAccountState } from './soul-analysis-ui-fixture';
import { createPendingWorkerClass } from './soul-analysis-worker-mock';

describe('SoulAnalysisPage 集成交互', () => {
  beforeEach(async () => {
    await clearFullAnalysisCache();
  });

  it('未读取账号时展示空态引导并可前往数据档案', () => {
    const { account } = makeMockAccountState(null);
    const goToReading = vi.fn();
    render(
      <SoulAnalysisPage account={account} goToReading={goToReading} onOpenSection={vi.fn()} />,
    );
    expect(screen.getByText('还没有可分析的御魂数据')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '前往数据档案读取' }));
    expect(goToReading).toHaveBeenCalledOnce();
  });

  it('进页不自动卡顿计算，手动点击「开始分析」串联三板块、抽屉与弹窗，重进页面秒开缓存', async () => {
    const baseSnapshot = makeAnalysisTestSnapshot();
    const gjSub = {
      critRateAdditionVal: 0.03,
      attackAdditionRate: 0.03,
      speedAdditionVal: 2.8,
      critPowerAdditionVal: 0.04,
    };
    const snapshot = {
      ...baseSnapshot,
      souls: [
        ...(baseSnapshot.souls ?? []),
        {
          uid: 'embryo-gj-6-cdmg',
          equipId: 160006,
          suitId: 300077,
          strongLevel: 0,
          baseAttrs: { critPowerAdditionVal: 0.14 },
          randomAttrs: gjSub,
          randomAttrRolls: Object.entries(gjSub) as [string, number][],
          singleAttr: 1,
        },
      ],
    };
    const { account, spies } = makeMockAccountState(snapshot);
    const onOpenSection = vi.fn();

    const firstView = render(
      <SoulAnalysisPage account={account} goToReading={vi.fn()} onOpenSection={onOpenSection} />,
    );

    // 0. 进页默认展示手动分析引导，不渲染重复的页内账号概览条
    expect(await screen.findByText('尚未生成当前角色的分析报告')).toBeTruthy();
    expect(screen.queryByText('当前账号')).toBeNull();
    const startButtons = screen.getAllByRole('button', { name: '开始分析' });
    fireEvent.click(startButtons[startButtons.length - 1]);

    // 1. 全板块分析完成后默认展示一速御魂：直出满速头/命中尾/抵抗尾、不再渲染冗余满速统计与门槛切换
    const headTailCard = await screen.findByLabelText('头与命中抵抗满速概览', undefined, {
      timeout: 5000,
    });
    expect(within(headTailCard).getByText('头 / 命中尾 / 抵抗尾（满速）')).toBeTruthy();
    expect(within(headTailCard).getByText(/5 手全中速/)).toBeTruthy();
    expect(within(headTailCard).getByRole('button', { name: /招财猫.*\+17\.2/ })).toBeTruthy();
    expect(within(headTailCard).getByRole('button', { name: /火灵.*\+16\.645/ })).toBeTruthy();
    expect(within(headTailCard).getByRole('button', { name: /返魂香.*\+16\.312/ })).toBeTruthy();
    expect(screen.getByText('假 17（16.5~16.999）')).toBeTruthy();
    expect(screen.queryByText(/面板显 17/)).toBeNull();
    expect(screen.queryByText('满速御魂统计（六星 +15）')).toBeNull();
    expect(screen.queryByRole('group', { name: '头尾速度门槛' })).toBeNull();

    // 校验抵抗套装一速严格按共潜、轮入道、恶楼、木魅、返魂香共 5 项排列，再点击招财猫打开抽屉并跳御魂库
    const resistRegion = screen.getByRole('region', { name: '抵抗套装一速' });
    expect(within(resistRegion).getByText('5 项')).toBeTruthy();
    const resistLabels = Array.from(resistRegion.querySelectorAll('.sa-speed-card-label')).map(
      (node) => node.textContent,
    );
    expect(resistLabels).toEqual(['共潜', '轮入道', '恶楼', '木魅', '返魂香']);
    const basicRegion = screen.getByRole('region', { name: '基础与功能一速' });
    fireEvent.click(within(basicRegion).getByRole('button', { name: /招财猫/ }));
    expect(await screen.findByText(/短板归因/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /短板胚子/ }));
    const jumpBtn = await screen.findByRole('button', { name: '去御魂库' });
    expect(screen.getAllByText(/^主：/).length).toBeGreaterThan(0);
    fireEvent.click(jumpBtn);
    expect(spies.selectTab).toHaveBeenCalledWith('souls');
    expect(spies.setSoulSuit).toHaveBeenCalledWith('300010');
    expect(spies.setPosition).toHaveBeenCalledWith('3号位');
    expect(spies.setSoulLevel).toHaveBeenCalledWith('0');
    expect(onOpenSection).toHaveBeenCalledWith('game-assets');

    // 2. 切换板块二（PVE 御魂），直接复用已算出的矩阵、雪御前 8 项速度输出、传家宝与 18 辅助
    fireEvent.click(screen.getByRole('button', { name: 'PVE 御魂' }));
    expect(await screen.findByText(/雪御前/)).toBeTruthy();
    expect(screen.getByText('共 8 项高速预设')).toBeTruthy();
    expect(screen.getByText('首领输出御魂传家宝')).toBeTruthy();
    expect(screen.getAllByText(/4腿\+5手/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/9 手满收益/)).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /常规辅助式神/ }));
    expect(await screen.findByText('因幡辉夜姬')).toBeTruthy();

    // 3. 切换板块三（御魂雷达），点击专家模式切换 11 维
    fireEvent.click(screen.getByRole('button', { name: '御魂雷达' }));
    expect(screen.getByText(/分套装动态多维雷达/)).toBeTruthy();
    const expertBtn = screen.getByRole('button', { name: /动态有效轴/ });
    fireEvent.click(expertBtn);
    expect(screen.getByRole('button', { name: /专家模式：全部 11 维/ })).toBeTruthy();

    // 4. 打开顶栏「一键提升筛选」三标签切换与精准跳转，再验证「分享摘要预览」弹窗
    fireEvent.click(screen.getByRole('button', { name: /一键提升筛选/ }));
    expect(await screen.findByText(/分方向待强胚子/)).toBeTruthy();
    const speedTab = screen.getByRole('tab', { name: /^速度 \(/ });
    const pveTab = screen.getByRole('tab', { name: /^PVE \(/ });
    const multiTab = screen.getByRole('tab', { name: /^满属性多有效胚子 \(/ });
    expect(speedTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getAllByText(/^主：/).length).toBeGreaterThan(0);

    fireEvent.click(pveTab);
    expect(pveTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('button', { name: /一石多鸟 ≥2 项/ })).toBeTruthy();
    expect(screen.getAllByText(/^固有：/).length).toBeGreaterThan(0);

    fireEvent.click(multiTab);
    expect(multiTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getAllByText(/满4腿·4有效（攻暴爆速）/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', { name: '去御魂库强化' })[0]);
    expect(spies.selectTab).toHaveBeenCalledWith('souls');
    expect(onOpenSection).toHaveBeenCalledWith('game-assets');

    fireEvent.click(screen.getByRole('button', { name: '分享摘要预览' }));
    expect(await screen.findByText(/纯文本战报预览/)).toBeTruthy();
    expect(screen.getByText(/【崽记 · 御魂分析战报】晴明测试号/)).toBeTruthy();
    expect(screen.getByText(/须佐之男矩阵：达标/)).toBeTruthy();
    firstView.unmount();

    // 5. 重新挂载页面时直接秒开上次缓存结果，并在口径变更后保留结果且提示可重算
    render(
      <SoulAnalysisPage account={account} goToReading={vi.fn()} onOpenSection={onOpenSection} />,
    );
    expect(await screen.findByText(/上次分析缓存/)).toBeTruthy();
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: /招财猫/ }).length).toBeGreaterThan(0),
    );
    fireEvent.click(screen.getByRole('button', { name: '命中 ≥150%' }));
    expect(await screen.findByText(/当前角色快照或分析条件已变更/)).toBeTruthy();
  });

  it('重新分析时弹出进度弹框，点击「取消分析」中止后台线程并保留上次缓存结果', async () => {
    const snapshot = makeAnalysisTestSnapshot();
    const seedRunner = createFullAnalysisRunner();
    await seedRunner.run({
      accountKey: '10001:888888',
      capturedAt: snapshot.captured_at ?? '',
      souls: snapshot.souls ?? [],
      speedModes: DEFAULT_SPEED_MODES,
      matrixOptions: createDefaultPveMatrixOptions('389'),
      assistOptions: createDefaultPveAssistOptions(),
    });
    seedRunner.dispose();

    const terminateSpy = vi.fn();
    const originalWorker = globalThis.Worker;
    Object.defineProperty(globalThis, 'Worker', {
      value: createPendingWorkerClass(terminateSpy),
      configurable: true,
    });
    try {
      const { account } = makeMockAccountState(snapshot);
      render(<SoulAnalysisPage account={account} goToReading={vi.fn()} onOpenSection={vi.fn()} />);
      expect(await screen.findByText(/上次分析缓存/)).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: '重新分析' }));
      expect(await screen.findByText('正在分析御魂数据')).toBeTruthy();
      expect(screen.getByText('42%')).toBeTruthy();
      expect(screen.getByText('正在求解 狂骨 × 荒骷髅')).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: '取消分析' }));
      await waitFor(() => expect(screen.queryByText('正在分析御魂数据')).toBeNull());
      expect(terminateSpy).toHaveBeenCalledOnce();
      expect(screen.getByText(/上次分析缓存/)).toBeTruthy();
      expect(screen.getAllByRole('button', { name: /招财猫/ }).length).toBeGreaterThan(0);
    } finally {
      Object.defineProperty(globalThis, 'Worker', { value: originalWorker, configurable: true });
    }
  });
});
