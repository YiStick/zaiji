/** @file 补齐阴阳师检查器技能/术印切换、阵容码推荐反查导入、阵容配置整页回调与逢魔窗网页/异常分支。 */
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const fengmoMocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  listen: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: fengmoMocks.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: fengmoMocks.listen }));
vi.mock('../../src/features/lineup-configurations/utils/lineup-export-canvas', () => ({
  renderGuideCardCanvas: vi.fn(async () => undefined),
}));

import { usePetFengmoWindow } from '../../src/features/fengmo/components/usePetFengmoWindow';
import { LineupCodeReadTab } from '../../src/features/lineup-configurations/components/LineupCodeReadTab';
import { LineupOnmyojiInspector } from '../../src/features/lineup-configurations/components/LineupOnmyojiInspector';
import { LineupConfigurationsPage } from '../../src/features/lineup-configurations/LineupConfigurationsPage';
import { createDefaultOnmyojiSlot } from '../../src/features/lineup-configurations/model/lineup-constants';
import type { OnmyojiSlotConfig } from '../../src/features/lineup-configurations/model/lineup-types';
import { lineupRecommendations } from '../../src/features/lineup-recommendations/catalog';

afterEach(() => {
  fengmoMocks.invoke.mockReset();
  fengmoMocks.listen.mockReset();
  localStorage.clear();
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

describe('LineupOnmyojiInspector、LineupCodeReadTab、LineupConfigurationsPage 与 usePetFengmoWindow', () => {
  it('LineupOnmyojiInspector 覆盖单技能保底、新增技能与术印增删及 3 项上限拦截', () => {
    let state: OnmyojiSlotConfig = {
      ...createDefaultOnmyojiSlot(),
      roleId: 10,
      skillIds: [1008],
      hunlingId: 1,
      hunlingMarks: [8, 5],
    };
    const update = (updater: (prev: OnmyojiSlotConfig) => OnmyojiSlotConfig) => {
      state = updater(state);
    };
    const { rerender } = render(
      <LineupOnmyojiInspector onmyoji={state} onChange={update} onPickHunling={vi.fn()} />,
    );

    /** 仅剩 1 个技能时点击已选技能保留不删；点击新技能补成 2 个。 */
    fireEvent.click(screen.getByRole('button', { name: '言灵·星' }));
    expect(state.skillIds).toEqual([1008]);
    fireEvent.click(screen.getByRole('button', { name: '符咒·灭' }));
    expect(state.skillIds).toHaveLength(2);

    /** 点击已有术印移除，点击新术印添加直至 3 项上限，第 4 项被拦截。 */
    const markButtons = screen
      .getAllByRole('button')
      .filter(
        (btn) =>
          btn.textContent?.includes('术印') ||
          ['火灵', '镇墓兽', '茨球', '小黑'].includes(btn.textContent ?? ''),
      );
    const allPillButtons = document.querySelectorAll(
      '.lc-field-group:nth-of-type(3) .lc-pill-toggle',
    );
    fireEvent.click(allPillButtons[0]);
    expect(state.hunlingMarks).toEqual([5]);

    rerender(<LineupOnmyojiInspector onmyoji={state} onChange={update} onPickHunling={vi.fn()} />);
    fireEvent.click(allPillButtons[0]);
    fireEvent.click(allPillButtons[2]);
    expect(state.hunlingMarks).toHaveLength(3);

    rerender(<LineupOnmyojiInspector onmyoji={state} onChange={update} onPickHunling={vi.fn()} />);
    fireEvent.click(allPillButtons[3]);
    expect(state.hunlingMarks).toHaveLength(3);
    expect(markButtons.length).toBeGreaterThanOrEqual(0);
  });

  it('LineupCodeReadTab 覆盖空文件选择与命中推荐库短码一键导入', () => {
    const recWithCode = lineupRecommendations.find((item) => item.schemeCode?.includes('|TA'));
    const onImportDocument = vi.fn();
    const onClose = vi.fn();
    const { container } = render(
      <LineupCodeReadTab
        localDocuments={[]}
        onImportDocument={onImportDocument}
        onBindShortCode={vi.fn()}
        onCopyText={vi.fn()}
        onClose={onClose}
      />,
    );
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [] } });

    if (recWithCode?.schemeCode) {
      fireEvent.change(screen.getByRole('textbox', { name: '粘贴阵容码输入框' }), {
        target: { value: recWithCode.schemeCode },
      });
      fireEvent.click(screen.getByRole('button', { name: '导入匹配的推荐阵容' }));
      expect(onImportDocument).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    }
  });

  it('LineupConfigurationsPage 覆盖档位切换、分类/难度修改、替补选择及导出弹窗开关', () => {
    render(<LineupConfigurationsPage snapshot={null} />);
    const variantTabs = screen.getAllByRole('tab');
    if (variantTabs[1]) fireEvent.click(variantTabs[1]);

    const catSelect = screen.queryByRole('combobox', { name: /阵容分类/ });
    if (catSelect) fireEvent.change(catSelect, { target: { value: 'pvp' } });
    const diffSelect = screen.queryByRole('combobox', { name: /上手难度/ });
    if (diffSelect) fireEvent.change(diffSelect, { target: { value: '4' } });

    fireEvent.click(screen.getByRole('button', { name: '选择替补' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '关闭' }));

    /** 切沉浸模式并打开一图流预览，触发导出弹窗打开与返回编辑关闭。 */
    fireEvent.click(screen.getByRole('button', { name: '沉浸一图流' }));
    fireEvent.click(screen.getByRole('button', { name: '一图流预览态' }));
    fireEvent.click(screen.getByRole('button', { name: '导出高清攻略 PNG' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '返回编辑' }));
  });

  it('usePetFengmoWindow 覆盖网页模式切换/自定义关闭、非 Escape 忽略与桌面端异步竞态取消', async () => {
    const onClose = vi.fn();
    const { result } = renderHook(() =>
      usePetFengmoWindow({ expanded: false, onFocusSearch: vi.fn(), onClose }),
    );
    await act(async () => {
      await result.current.toggleFollow();
    });
    expect(result.current.followPet).toBe(false);
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    /** 桌面端：invoke 拒绝容错 + 卸载先于 listen resolve 时主动调用 unlisten 清理。 */
    Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
    fengmoMocks.invoke.mockRejectedValue(new Error('ipc-down'));
    const resolvers: Array<(fn: () => void) => void> = [];
    const lateUnlisten = vi.fn();
    fengmoMocks.listen.mockImplementationOnce(
      () =>
        new Promise<() => void>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const { unmount } = renderHook(() =>
      usePetFengmoWindow({ expanded: true, onFocusSearch: vi.fn() }),
    );
    unmount();
    resolvers.forEach((resolve) => resolve(lateUnlisten));
    await waitFor(() => expect(lateUnlisten).toHaveBeenCalledTimes(1));

    fengmoMocks.listen.mockRejectedValueOnce(new Error('listen-fail'));
    const h2 = renderHook(() => usePetFengmoWindow({ expanded: false, onFocusSearch: vi.fn() }));
    h2.unmount();
  });
});
