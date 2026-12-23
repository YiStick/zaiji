/** @file 覆盖近半年博主方案码四维筛选分页与规则 JSON 文件上传导入分支。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CreatorSchemes } from '../../src/features/soul-discard/components/CreatorSchemes';
import { RuleJsonDialog } from '../../src/features/soul-discard/components/RuleJsonDialog';
import type { RulePresetImportPreview } from '../../src/features/soul-discard/model/rule-preset-json';
import type { SoulRulePreset } from '../../src/features/soul-discard/model/rule-preset-types';

describe('CreatorSchemes 与 RuleJsonDialog 文件上传', () => {
  it('CreatorSchemes 覆盖平台、博主、分类、练度筛选与分页切换', () => {
    render(<CreatorSchemes />);
    expect(screen.getByLabelText('博主方案码（近半年）')).toBeTruthy();

    /** 切换平台筛选并切回全部平台。 */
    fireEvent.click(screen.getByRole('button', { name: '小红书' }));
    fireEvent.click(screen.getByRole('button', { name: '全部平台' }));

    /** 切换博主筛选并切回全部博主。 */
    const authorBtns = screen.getByRole('group', { name: '按博主筛选' }).querySelectorAll('button');
    if (authorBtns.length > 1) fireEvent.click(authorBtns[1]);
    fireEvent.click(screen.getByRole('button', { name: '全部博主' }));

    /** 切换方案分类与适用练度下拉框，触发空态与有结果态。 */
    fireEvent.change(screen.getByLabelText('方案分类'), { target: { value: 'discard' } });
    fireEvent.change(screen.getByLabelText('适用练度'), { target: { value: '新手' } });
    fireEvent.change(screen.getByLabelText('适用练度'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('方案分类'), { target: { value: '' } });

    /** 切换每页条数验证分页回调。 */
    const sizeSelect = screen.queryByLabelText(/每页/);
    if (sizeSelect) fireEvent.change(sizeSelect, { target: { value: '24' } });
  });

  it('RuleJsonDialog 覆盖本地 .json 文件上传与崽记标准格式预览', async () => {
    const fakePreset = { id: 'zj-1', name: '崽记自建' } as unknown as SoulRulePreset;
    const preview: RulePresetImportPreview = {
      sourceFormat: 'zaiji-soul-rule-preset',
      preset: fakePreset,
      summary: { name: '崽记自建', groupCount: 1, setCount: 3, warnings: [] },
    };
    const onPreview = vi.fn(() => preview);
    const onCommit = vi.fn(async () => fakePreset);
    const onClose = vi.fn();

    render(
      <RuleJsonDialog
        mode="import"
        exportText=""
        exportFileName="rules"
        onPreviewImport={onPreview}
        onCommitImport={onCommit}
        onClose={onClose}
      />,
    );

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const mockFile = {
      name: 'rule.json',
      text: async () => '{"format":"zaiji-v1"}',
    } as unknown as File;
    fireEvent.change(fileInput, { target: { files: [mockFile] } });
    await waitFor(() => expect(screen.getByText(/崽记规则格式/)).toBeTruthy());
    expect(onPreview).toHaveBeenCalledWith('{"format":"zaiji-v1"}');
  });
});
