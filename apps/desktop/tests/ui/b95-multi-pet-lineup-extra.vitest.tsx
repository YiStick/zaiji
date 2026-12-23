/** @file 补齐 LineupConfigurationsPage、useLineupDialogs、LineupCodeGenerateTab 与 LineupExportCardDialog 分支。 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/features/lineup-configurations/utils/lineup-qr', () => ({
  drawQrToCanvas: vi.fn(),
  downloadCanvasPng: vi.fn(),
}));
vi.mock('../../src/features/lineup-configurations/utils/lineup-export-canvas', () => ({
  renderGuideCardCanvas: vi.fn(),
}));

import { LineupCodeGenerateTab } from '../../src/features/lineup-configurations/components/LineupCodeGenerateTab';
import { LineupExportCardDialog } from '../../src/features/lineup-configurations/components/LineupExportCardDialog';
import { createBuiltinLineupDocuments } from '../../src/features/lineup-configurations/data/lineup-builtins';
import { useLineupDialogs } from '../../src/features/lineup-configurations/hooks/useLineupDialogs';
import { LineupConfigurationsPage } from '../../src/features/lineup-configurations/LineupConfigurationsPage';
import { selectChoiceOption } from './ui-test-helpers';

beforeEach(() => {
  localStorage.clear();
});

describe('b95 lineup-configurations 剩余高密度分支与函数', () => {
  it('覆盖 LineupConfigurationsPage 分类与难度修改回调及 LineupStudioLayout 操作入口', () => {
    render(<LineupConfigurationsPage snapshot={null} onOpenSection={vi.fn()} />);
    selectChoiceOption('副本分类', '斗技');
    selectChoiceOption('阵容难度', '5★');
    const codeBtns = screen.getAllByRole('button', { name: /阵容码|生成/ });
    if (codeBtns[0]) fireEvent.click(codeBtns[0]);
  });

  it('覆盖 useLineupDialogs 契灵清空、空 slotId 保护、清空式神与替补清空分支', () => {
    const doc = createBuiltinLineupDocuments()[0];
    const variant = doc.variants[0];
    const updateSlot = vi.fn();
    const updateOnmyoji = vi.fn();
    const { result } = renderHook(() =>
      useLineupDialogs({
        activeVariant: variant,
        updateSlot,
        updateOnmyoji,
        updateActiveVariant: vi.fn(),
        showToast: vi.fn(),
      }),
    );

    // 契灵选择空值 -> hunlingId: null。
    act(() => result.current.openHunlingPicker());
    act(() => result.current.applyPickedAsset(''));
    expect(updateOnmyoji).toHaveBeenCalled();
    const onmyojiFn = updateOnmyoji.mock.calls[0][0] as (
      prev: typeof variant.onmyoji,
    ) => typeof variant.onmyoji;
    expect(onmyojiFn(variant.onmyoji).hunlingId).toBeNull();

    // 空 slotId 的 hero 选择器状态安全返回。
    act(() =>
      result.current.setPickerState({
        kind: 'shikigami',
        title: '选择式神',
        currentValue: null,
        target: 'mainHero',
        slotId: undefined,
      }),
    );
    act(() => result.current.applyPickedAsset('311'));
    expect(updateSlot).not.toHaveBeenCalled();

    // 清空式神与清空替补分支。
    const slotId = variant.slots[0].id;
    act(() => result.current.openHeroPicker(slotId, 'mainHero'));
    act(() => result.current.applyPickedAsset(''));
    expect(updateSlot).toHaveBeenCalled();
    act(() =>
      result.current.setPickerState({
        kind: 'shikigami',
        title: '选择替补',
        currentValue: null,
        target: 'subHero',
        slotId,
      }),
    );
    act(() => result.current.applyPickedAsset(''));
    const subFn = updateSlot.mock.calls.at(-1)?.[1] as (
      prev: (typeof variant.slots)[0],
    ) => (typeof variant.slots)[0];
    expect(subFn(variant.slots[0]).substitutes).toEqual([]);
  });

  it('覆盖 LineupCodeGenerateTab 绑定空/自定义短码与 LineupExportCardDialog 空作者/空标题导出分支', () => {
    const base = createBuiltinLineupDocuments()[0];
    const doc = { ...base, title: '', author: '' };
    const variant = doc.variants[0];
    const onBind = vi.fn();
    const onCopyText = vi.fn();
    render(
      <LineupCodeGenerateTab
        doc={doc}
        variant={variant}
        onBindShortCode={onBind}
        onCopyText={onCopyText}
      />,
    );
    const input = screen.getByPlaceholderText(/\|TA\|/);
    fireEvent.change(input, { target: { value: 'custom-short' } });
    fireEvent.click(screen.getByRole('button', { name: '保存绑定' }));
    expect(onBind).toHaveBeenCalledWith('custom-short');
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: '保存绑定' }));
    expect(onBind).toHaveBeenCalledWith('');
    fireEvent.click(screen.getByRole('button', { name: '下载二维码 PNG' }));

    const onExported = vi.fn();
    const rExp = render(
      <LineupExportCardDialog
        doc={doc}
        variant={variant}
        speedOrder={[]}
        theme="dream"
        onExported={onExported}
        onClose={vi.fn()}
      />,
    );
    const dlBtn = screen.getByRole('button', { name: '下载高清攻略 PNG' });
    fireEvent.click(dlBtn);
    expect(onExported).toHaveBeenCalledTimes(1);
    rExp.unmount();
  });
});
