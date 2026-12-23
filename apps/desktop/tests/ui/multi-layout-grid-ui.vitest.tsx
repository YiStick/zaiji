/** @file 验证图三风格快捷版式胶囊（2×2/左主右二/三联/紧凑）、顺向控制区顺序、零改宽高与 IPC 透传。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import {
  defaultNewPresetLayout,
  sanitizeLayout,
} from '../../src/features/multi-launch/services/preset-persistence';
import {
  createPreset,
  readPresetsStore,
} from '../../src/features/multi-launch/services/preset-store';
import { initializeLayout } from './multi-layout-fixture';

const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: (command: string, args?: unknown) =>
    command === 'list_multi_accounts' ? Promise.resolve([]) : bridge.invoke(command, args),
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));

describe('整齐网格顺向控制区、图三快捷版式胶囊与 IPC 透传', () => {
  beforeEach(() => initializeLayout(bridge));

  it('新建方案默认启用均分列槽居中，老方案迁移缺省字段保持紧凑左上', () => {
    const store = readPresetsStore();
    expect(store.presets[0].layout.gridStyle).toBeUndefined();
    const created = createPreset({ name: '新均分方案' });
    expect(created.layout).toEqual(defaultNewPresetLayout);
    expect(
      sanitizeLayout({
        mode: 'grid',
        columns: 3,
        gap: 8,
        margin: 16,
        gridStyle: 'autofit',
        alignX: 'end',
        alignY: 'center',
        keepAspect: false,
      }),
    ).toEqual({
      mode: 'grid',
      columns: 3,
      gap: 8,
      margin: 16,
      gridStyle: 'autofit',
      alignX: 'end',
      alignY: 'center',
      keepAspect: false,
    });
  });

  it('顺向逻辑：先排「排列方式 → 列数/间距/留白 → 排布策略/对齐」，点击阴阳师场景快捷推荐均绝不改宽高并渲染显示器外观', async () => {
    render(<MultiLaunchPage />);
    const stage = await screen.findByRole('region', { name: '显示器窗口排列预览' });
    expect(document.querySelector('[data-monitor-bezel="true"]')).toBeTruthy();
    expect(document.querySelector('[data-monitor-stand="true"]')).toBeTruthy();

    // 验证顺向 DOM 顺序：列数输入框位于网格排布策略分段控件之前。
    const columnsInput = screen.getByLabelText('列数');
    const gridStyleGroup = screen.getByRole('radiogroup', { name: '网格排布' });
    expect(
      columnsInput.compareDocumentPosition(gridStyleGroup) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // 老数据默认紧凑左上，不含分列参考虚线。
    expect(stage.querySelectorAll('[data-monitor-guide-col]')).toHaveLength(0);

    // 点击「双开魂土」：2 列均分，1 条列参考虚线，不改宽高。
    fireEvent.click(screen.getByRole('button', { name: '双开魂土' }));
    await waitFor(() => expect(stage.querySelectorAll('[data-monitor-guide-col]')).toHaveLength(1));

    const arrangeBtn = screen.getByRole('button', { name: '排列勾选窗口' }) as HTMLButtonElement;
    await waitFor(() => expect(arrangeBtn.disabled).toBe(false));
    bridge.invoke.mockClear();
    fireEvent.click(arrangeBtn);
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith(
        'arrange_instances',
        expect.objectContaining({
          mode: 'grid',
          columns: 2,
          gridStyle: 'columns',
          alignX: 'center',
          alignY: 'start',
        }),
      ),
    );

    // 点击「三开横排」：3 列均分垂直居中，2 条列参考虚线。
    fireEvent.click(screen.getByRole('button', { name: '三开横排' }));
    await waitFor(() => expect(stage.querySelectorAll('[data-monitor-guide-col]')).toHaveLength(2));

    // 点击「侧边挂机」：靠右紧贴留出左侧桌面，绝不改窗口宽高。
    fireEvent.click(screen.getByRole('button', { name: '侧边挂机' }));
    bridge.invoke.mockClear();
    fireEvent.click(arrangeBtn);
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith(
        'arrange_instances',
        expect.objectContaining({
          mode: 'grid',
          gridStyle: 'compact',
          alignX: 'end',
          alignY: 'start',
        }),
      ),
    );

    // 点击「居中聚拢」：紧贴居中，绝不改窗口宽高。
    fireEvent.click(screen.getByRole('button', { name: '居中聚拢' }));
    bridge.invoke.mockClear();
    fireEvent.click(arrangeBtn);
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith(
        'arrange_instances',
        expect.objectContaining({
          mode: 'grid',
          gridStyle: 'compact',
          alignX: 'center',
          alignY: 'center',
        }),
      ),
    );
    expect(readPresetsStore().presets[0].profiles.map((p) => [p.width, p.height])).toEqual([
      [640, 360],
      [640, 360],
    ]);
  });

  it('切换自适应网格显示 16:9 勾选框并正确透传 keepAspect=false，不改动已保存窗口尺寸', async () => {
    render(<MultiLaunchPage />);
    await screen.findByRole('region', { name: '显示器窗口排列预览' });

    fireEvent.click(screen.getByRole('radio', { name: '自适应网格' }));
    const keepAspectBox = await screen.findByRole('checkbox', {
      name: /保持 16:9 画面比例/,
    });
    expect((keepAspectBox as HTMLInputElement).checked).toBe(true);
    fireEvent.click(keepAspectBox);
    expect((keepAspectBox as HTMLInputElement).checked).toBe(false);

    const arrangeBtn = screen.getByRole('button', { name: '排列勾选窗口' }) as HTMLButtonElement;
    await waitFor(() => expect(arrangeBtn.disabled).toBe(false));
    bridge.invoke.mockClear();
    fireEvent.click(arrangeBtn);

    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith(
        'arrange_instances',
        expect.objectContaining({
          gridStyle: 'autofit',
          keepAspect: false,
        }),
      ),
    );
    const persisted = readPresetsStore();
    expect(persisted.presets[0].profiles[0].width).toBe(640);
    expect(persisted.presets[0].profiles[0].height).toBe(360);

    // 左侧窗口卡片应实时同步展示自适应尺寸，并支持一键「同步为设定尺寸」写回持久化配置。
    expect(screen.getAllByText(/^自适应 \d+ × \d+$/)).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: '同步为设定尺寸' }));
    const synced = readPresetsStore();
    expect(synced.presets[0].profiles[0].width).toBeGreaterThan(640);
    expect(synced.presets[0].profiles[1].width).toBeGreaterThan(640);
  });

  it('在自适应网格下于放大编辑拖动 ⤡ 缩放手柄时自动退出自适应并保留新宽高，不反弹回自适应尺寸', async () => {
    vi.stubGlobal('PointerEvent', MouseEvent);
    try {
      render(<MultiLaunchPage />);
      await screen.findByRole('region', { name: '显示器窗口排列预览' });

      fireEvent.click(screen.getByRole('radio', { name: '自适应网格' }));
      fireEvent.click(screen.getByRole('button', { name: '放大编辑' }));
      const dialog = screen.getByRole('dialog', { name: '放大编辑排列' });
      const workArea = dialog.querySelector('[data-monitor-work-area="true"]')!;
      vi.spyOn(workArea, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        width: 768,
        height: 417.6,
        right: 768,
        bottom: 417.6,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
      const handle = dialog.querySelector('[data-mon-resize]') as HTMLElement;
      Object.defineProperty(handle, 'setPointerCapture', { value: vi.fn() });
      fireEvent.pointerDown(handle, { clientX: 300, clientY: 200, pointerId: 1 });
      fireEvent.pointerMove(handle, { clientX: 220, clientY: 160, pointerId: 1 });
      fireEvent.pointerUp(handle, { clientX: 220, clientY: 160, pointerId: 1 });

      // 拖完后自动退出自适应网格（切回均分列槽），新宽高同步至持久化配置且不再弹回自适应尺寸。
      expect(readPresetsStore().presets[0].layout.gridStyle).toBe('columns');
      expect(readPresetsStore().presets[0].profiles[0].width).not.toBe(640);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
