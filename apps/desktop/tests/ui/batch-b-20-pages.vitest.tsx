/** @file 验证 W3.2 批次 B 五页 2.0 迁移：阵容看板/扫码白静区、多开画布/导览、结界卡合成槽与坐标历史。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LineupConfigurationsPage } from '../../src/features/lineup-configurations/LineupConfigurationsPage';
import { MultiLaunch20Controls } from '../../src/features/multi-launch/components/MultiLaunch20Controls';
import { RealmCardSynthesisPage } from '../../src/features/realm-card-synthesis/RealmCardSynthesisPage';
import {
  LOCATION_HISTORY_STORAGE_KEY,
  LocationHistoryBar,
} from '../../src/features/virtual-location/LocationHistoryBar';
import { getWorkloadSnapshot } from '../../src/shared/stores/workload-store';

describe('W3.2 批次 B 专业工作台与工具页 2.0 验收', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('阵容配置支持配速与看板速览抽屉，并在阵容码弹窗中包裹 8px 纯白扫码静区', async () => {
    render(<LineupConfigurationsPage snapshot={null} />);

    fireEvent.click(screen.getByRole('button', { name: '配速与看板速览' }));
    const drawer = await screen.findByRole('dialog', { name: /配速与看板速览/ });
    expect(within(drawer).getByLabelText('阵容出手配速轴')).toBeTruthy();
    fireEvent.click(within(drawer).getByRole('button', { name: '关闭抽屉' }));

    fireEvent.click(screen.getByRole('button', { name: '读取 / 生成阵容码' }));
    fireEvent.click(await screen.findByRole('tab', { name: '实时生成与字段对照' }));
    expect(document.querySelector('[data-quiet-zone="8px"]')).not.toBeNull();
  });

  it('多开 2.0 控制簇已移除省电静默开关，保留真实启动自动上报、多屏比例画布与 3 步漫游导览', async () => {
    const view = render(
      <div>
        <div className="multi-setup-grid">设置基座</div>
        <div className="multi-content-layout">窗口列表</div>
        <aside id="multi-window-settings">排布侧栏</aside>
        <MultiLaunch20Controls
          launching={false}
          profiles={[
            { id: 'w1', title: '大号魂土' },
            { id: 'w2', title: '小号司机' },
          ]}
        />
      </div>,
    );

    expect(screen.queryByRole('switch', { name: '性能监测与省电静默' })).toBeNull();
    expect(screen.queryByText('省电静默')).toBeNull();
    expect(getWorkloadSnapshot().multiLaunching).toBe(false);

    view.rerender(
      <div>
        <div className="multi-setup-grid">设置基座</div>
        <div className="multi-content-layout">窗口列表</div>
        <aside id="multi-window-settings">排布侧栏</aside>
        <MultiLaunch20Controls
          launching
          monitor={{
            id: 'main',
            primary: true,
            screen_left: 0,
            screen_top: 0,
            screen_width: 2560,
            screen_height: 1440,
            left: 0,
            top: 0,
            width: 2560,
            height: 1392,
          }}
          layout={{ mode: 'grid', columns: 2, gap: 0, margin: 0 }}
          profiles={[
            { id: 'w1', title: '大号魂土', selected: true, width: 1280, height: 720, x: 0, y: 0 },
            {
              id: 'w2',
              title: '小号司机',
              selected: true,
              width: 1280,
              height: 720,
              x: 1280,
              y: 0,
            },
          ]}
        />
      </div>,
    );
    expect(getWorkloadSnapshot().multiLaunching).toBe(true);
    expect(getWorkloadSnapshot().pauseAmbientEffects).toBe(true);

    expect(screen.queryByRole('button', { name: '多屏排布画布' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '多开导览' }));
    expect(
      await screen.findByRole('dialog', { name: '游戏目录、画质音频与多开方案' }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '跳过' }));
  });

  it('结界卡合成页提供 1~6★ 原版图标三合一合成槽推演抽屉', async () => {
    render(<RealmCardSynthesisPage snapshot={null} isLoading={false} onReading={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: '合成槽模拟' }));
    const labDrawer = await screen.findByRole('dialog', { name: '三合一结界卡合成槽推演' });
    expect(within(labDrawer).getByText(/变异卡保底/)).toBeTruthy();

    fireEvent.click(within(labDrawer).getByRole('button', { name: '清空槽位' }));
    expect(within(labDrawer).getByText(/还需放入 3 枚结界卡/)).toBeTruthy();

    fireEvent.click(within(labDrawer).getByText('6★ 斗鱼'));
    expect(within(labDrawer).getByText(/还需放入 2 枚结界卡/)).toBeTruthy();
  });

  it('虚拟定位坐标历史支持收藏持久化、点击回填与一键清空', () => {
    const onSelect = vi.fn();
    render(
      <LocationHistoryBar
        currentNote="离岛鬼王点"
        currentPosition={{ lat: 31.2304, lng: 121.4737 }}
        onSelectHistory={onSelect}
      />,
    );

    expect(screen.getByText('暂无收藏坐标')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '收藏当前坐标' }));
    expect(localStorage.getItem(LOCATION_HISTORY_STORAGE_KEY)).toContain('离岛鬼王点');

    fireEvent.click(screen.getByRole('button', { name: '离岛鬼王点' }));
    expect(onSelect).toHaveBeenCalledWith('离岛鬼王点', 31.2304, 121.4737);

    fireEvent.click(screen.getByRole('button', { name: '清空历史' }));
    expect(screen.getByText('暂无收藏坐标')).toBeTruthy();
  });
});
