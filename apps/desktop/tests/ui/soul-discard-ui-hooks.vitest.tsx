/** @file 覆盖御魂套装多选图标网格与规则 JSON 导出导入弹框。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RuleJsonDialog } from '../../src/features/soul-discard/components/RuleJsonDialog';
import { SoulSetIconGrid } from '../../src/features/soul-discard/components/SoulSetIconGrid';
import type { RulePresetImportPreview } from '../../src/features/soul-discard/model/rule-preset-json';
import type { SoulRulePreset } from '../../src/features/soul-discard/model/rule-preset-types';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('soul-discard UI 与 Hook 边界覆盖', () => {
  it('SoulSetIconGrid 覆盖分组切换、搜索筛选、单选切换、全选本组、清空本组与禁用态', () => {
    const onChange = vi.fn();
    const { rerender } = render(<SoulSetIconGrid selected={['狂骨']} onChange={onChange} />);

    /** 切换首领分组、筛选套装并点击单套图标。 */
    fireEvent.click(screen.getByRole('button', { name: /首领/ }));
    fireEvent.change(screen.getByLabelText('筛选御魂套装'), { target: { value: '荒骷髅' } });
    fireEvent.click(screen.getByRole('button', { name: '荒骷髅' }));
    expect(onChange).toHaveBeenCalledWith(['狂骨', '荒骷髅']);

    /** 触发全选本组与清空本组。 */
    fireEvent.click(screen.getByRole('button', { name: '全选本组' }));
    expect(onChange).toHaveBeenCalledWith(['狂骨', '荒骷髅']);
    fireEvent.change(screen.getByLabelText('筛选御魂套装'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /全部/ }));
    fireEvent.click(screen.getByRole('button', { name: '狂骨' }));
    expect(onChange).toHaveBeenCalledWith([]);
    fireEvent.click(screen.getByRole('button', { name: '清空本组' }));

    /** 禁用态不触发更新。 */
    onChange.mockClear();
    rerender(<SoulSetIconGrid selected={['狂骨']} disabled onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: '狂骨' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('RuleJsonDialog 覆盖导出复制成功/失败、下载与导入校验、失败提示和确认落盘', async () => {
    const onClose = vi.fn();
    const fakePreset = { id: 'imp-1', name: '导入测试' } as unknown as SoulRulePreset;
    const fakePreview: RulePresetImportPreview = {
      sourceFormat: 'yys-rule-preset',
      preset: fakePreset,
      summary: { name: '导入测试', groupCount: 2, setCount: 5, warnings: ['含忽略项'] },
    };
    const onPreview = vi.fn((raw: string) => {
      if (raw === 'bad') throw new Error('格式无效');
      return fakePreview;
    });
    const onCommit = vi.fn<(_preset: SoulRulePreset) => Promise<SoulRulePreset | null>>(
      async () => fakePreset,
    );

    /** 导出模式：剪贴板可用复制、不可用降级提示与文件下载。 */
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:mock'), revokeObjectURL: vi.fn() });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    const { rerender } = render(
      <RuleJsonDialog
        mode="export"
        exportText='{"v":1}'
        exportFileName="rules"
        onPreviewImport={onPreview}
        onCommitImport={onCommit}
        onClose={onClose}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '一键复制 JSON' }));
    await waitFor(() => expect(screen.getByText(/已复制规则方案/)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: '下载 .json 文件' }));
    expect(clickSpy).toHaveBeenCalled();

    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    fireEvent.click(screen.getByRole('button', { name: '一键复制 JSON' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('复制失败'));

    /** 导入模式：先报错、再校验通过并确认导入关闭弹框。 */
    rerender(
      <RuleJsonDialog
        mode="import"
        exportText=""
        exportFileName="rules"
        onPreviewImport={onPreview}
        onCommitImport={onCommit}
        onClose={onClose}
      />,
    );
    const textarea = screen.getByLabelText('粘贴规则 JSON');
    fireEvent.change(textarea, { target: { value: 'bad' } });
    fireEvent.click(screen.getByRole('button', { name: '校验并预览' }));
    expect(screen.getByRole('alert').textContent).toContain('格式无效');

    fireEvent.change(textarea, { target: { value: '{"valid":true}' } });
    fireEvent.click(screen.getByRole('button', { name: '校验并预览' }));
    expect(screen.getByText(/平安志规则格式/)).toBeTruthy();
    expect(screen.getByText(/含忽略项/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '确认导入并启用' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));

    /** 保存返回 null 时显示失败提示。 */
    onCommit.mockResolvedValueOnce(null);
    fireEvent.click(screen.getByRole('button', { name: '确认导入并启用' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('导入保存失败'));
  });
});
