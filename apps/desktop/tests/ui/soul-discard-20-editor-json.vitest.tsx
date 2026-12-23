/** @file 验证御魂整理 2.0：SplitPane 双栏、草稿实时命中预览及追加/覆盖双模式 JSON 导入。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { defaultRulePresetsStore } from '../../src/features/soul-discard/model/rule-preset-builtins';
import { exportRulePresetJson } from '../../src/features/soul-discard/model/rule-preset-json';
import { SoulDiscardPage } from '../../src/features/soul-discard/SoulDiscardPage';
import { discardSnapshot } from '../soul-discard-fixture';

const account = {
  data: discardSnapshot(),
  snapshots: {},
  activePid: 1,
  selectAccount: vi.fn(),
} as unknown as AccountReadState;

describe('W2.4 御魂整理 2.0 命中预览与追加/覆盖导入', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('挂载 SplitPane sidebar-240、展示实时命中预览，并支持「合并追加」与「覆盖当前档位」导入', async () => {
    const { container } = render(<SoulDiscardPage account={account} goToReading={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '御魂规则' }));

    expect(container.querySelector('.z-split-pane[data-preset="sidebar-240"]')).not.toBeNull();
    const previewRegion = screen.getByRole('region', { name: '规则草稿实时命中预览' });
    expect(within(previewRegion).getByText('已评估 +15 御魂')).toBeTruthy();
    expect(within(previewRegion).getByText('当前草稿命中保留')).toBeTruthy();

    const sidebar = screen.getByRole('complementary', { name: '御魂规则方案列表' });
    fireEvent.click(within(sidebar).getByRole('button', { name: '+ 复制当前档位新建' }));
    expect(await within(sidebar).findByText('自定义档位 4')).toBeTruthy();

    const samplePreset = {
      ...defaultRulePresetsStore().presets[0]!,
      id: 'ext-preset-1',
      name: '平安志外部导入档',
    };
    const sampleJson = exportRulePresetJson(samplePreset);

    // 1. 默认「合并追加新档位」
    fireEvent.click(screen.getByRole('button', { name: '导入 JSON' }));
    expect(screen.getByRole('radio', { name: '合并追加新档位' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    fireEvent.change(screen.getByLabelText('粘贴规则 JSON'), { target: { value: sampleJson } });
    fireEvent.click(screen.getByRole('button', { name: '校验并预览' }));
    fireEvent.click(screen.getByRole('button', { name: '确认导入并启用' }));
    expect(await within(sidebar).findByText('平安志外部导入档')).toBeTruthy();

    // 2. 显式切换「覆盖当前档位」
    const overwriteJson = exportRulePresetJson({ ...samplePreset, name: '覆盖后新名称' });
    fireEvent.click(screen.getByRole('button', { name: '导入 JSON' }));
    fireEvent.click(screen.getByRole('radio', { name: '覆盖当前档位' }));
    fireEvent.change(screen.getByLabelText('粘贴规则 JSON'), {
      target: { value: overwriteJson },
    });
    fireEvent.click(screen.getByRole('button', { name: '校验并预览' }));
    fireEvent.click(screen.getByRole('button', { name: '确认导入并启用' }));
    await waitFor(() => {
      expect(within(sidebar).getByText('覆盖后新名称')).toBeTruthy();
      expect(within(sidebar).queryByText('平安志外部导入档')).toBeNull();
    });
  });
});
