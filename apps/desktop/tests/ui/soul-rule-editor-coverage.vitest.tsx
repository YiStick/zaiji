/** @file 覆盖御魂规则 v2 双视图、策略表单、精细编辑弹框、流派批量开关、JSON 弹框异常与码内解压弹框。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { RuleJsonDialog } from '../../src/features/soul-discard/components/RuleJsonDialog';
import { SchemeRulesDialog } from '../../src/features/soul-discard/components/SchemeRulesDialog';
import { creatorSchemes } from '../../src/features/soul-discard/model/creator-schemes';
import { parseImportedRulePreset } from '../../src/features/soul-discard/model/rule-preset-json';
import { SoulDiscardPage } from '../../src/features/soul-discard/SoulDiscardPage';
import { discardSnapshot } from '../soul-discard-fixture';

const account = {
  data: discardSnapshot(),
  snapshots: {},
  activePid: 1,
  selectAccount: vi.fn(),
} as unknown as AccountReadState;

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('御魂规则 v2 双视图编辑器与弹框完整交互覆盖', () => {
  it('覆盖核心参数表单、流派开关、新增与精细编辑弹框、批量启停与恢复默认', async () => {
    render(<SoulDiscardPage account={account} goToReading={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '御魂规则' }));

    const sidebar = screen.getByRole('complementary', { name: '御魂规则方案列表' });
    fireEvent.click(within(sidebar).getByText('高练度 · 仅满4腿'));
    await waitFor(() =>
      expect(within(sidebar).getAllByRole('button', { name: '复制' })[0].matches(':disabled')).toBe(
        false,
      ),
    );
    fireEvent.click(within(sidebar).getAllByRole('button', { name: '复制' })[0]);
    expect(await within(sidebar).findByText(/副本/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('方案名称'), { target: { value: '微调档位' } });
    fireEvent.change(screen.getByLabelText('强弃线强化命中次数'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('优秀线强化命中次数'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('极速独立保护阈值'), { target: { value: '16' } });
    fireEvent.click(screen.getByLabelText('独立保护真 17 速（≥17）'));
    fireEvent.click(screen.getByLabelText('独立保护 2 号速头 / 4 号命抗尾'));
    fireEvent.click(screen.getByLabelText('助势御魂默认 P0 独立保护'));

    /** 切换回中练度并验证恢复默认。 */
    fireEvent.click(within(sidebar).getByText('中练度 · 均衡推荐'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '恢复默认' }).matches(':disabled')).toBe(false),
    );
    fireEvent.click(screen.getByRole('button', { name: '恢复默认' }));
    expect(await screen.findByText('已恢复该内置档位的默认配置。')).toBeTruthy();

    /** 行内开关 + 新增流派 + 打开精细编辑弹框（修改流派、代表式神、78套网格、固有与芯片）。 */
    const firstCard = screen.getAllByRole('article')[0];
    fireEvent.click(within(firstCard).getByRole('switch'));
    fireEvent.click(screen.getByRole('button', { name: '+ 新增流派' }));

    const editDialog = screen.getByRole('dialog', { name: /编辑流派规则/ });
    fireEvent.change(within(editDialog).getByLabelText('流派规则名称'), {
      target: { value: '自定义测试流派' },
    });
    fireEvent.change(within(editDialog).getByLabelText('所属式神流派（A1–A14）'), {
      target: { value: 'A9' },
    });
    fireEvent.change(within(editDialog).getByLabelText('代表式神（空格或顿号分隔）'), {
      target: { value: 'SP阎魔、帝释天' },
    });
    fireEvent.click(within(editDialog).getByLabelText('单属性极限流派（仅单条核心生效）'));
    fireEvent.change(within(editDialog).getByPlaceholderText('说明该流派适用的式神或副本用途…'), {
      target: { value: '斗技抢速控场' },
    });
    fireEvent.click(within(editDialog).getByRole('button', { name: '首领 (13)' }));
    fireEvent.click(within(editDialog).getByRole('button', { name: '全选本组' }));
    fireEvent.click(within(editDialog).getByRole('button', { name: '清空本组' }));
    fireEvent.click(
      within(within(editDialog).getByRole('group', { name: '首领固有属性' })).getByRole('button', {
        name: '暴击 +8%',
      }),
    );
    fireEvent.click(within(editDialog).getAllByRole('button', { name: '固定攻击' })[0]);
    fireEvent.click(within(editDialog).getByRole('button', { name: '复制规则' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    /** 再次打开编辑弹框并删除自定义流派，再验证按流派批量启停。 */
    fireEvent.click(
      within(screen.getAllByRole('article')[0]).getByRole('button', { name: '编辑' }),
    );
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '删除规则' }));
    fireEvent.click(screen.getByRole('button', { name: '按式神流派' }));
    const a1Card = screen.getByRole('article', { name: 'A1 攻暴输出' });
    fireEvent.click(within(a1Card).getByRole('button', { name: '全部停用' }));
    expect(within(a1Card).getByRole('button', { name: '全部启用' })).toBeTruthy();
  });

  it('覆盖 JSON 弹框下载/剪贴板报错/非法输入，以及满级页筛选与清空选择交互', async () => {
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });

    const { rerender } = render(
      <RuleJsonDialog
        mode="export"
        exportText='{"format":"zaiji-soul-rule-preset"}'
        exportFileName="demo"
        onPreviewImport={parseImportedRulePreset}
        onCommitImport={vi.fn(async () => null)}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '下载 .json 文件' }));
    expect(createUrl).toHaveBeenCalledOnce();
    expect(revokeUrl).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: '一键复制 JSON' }));
    expect(await screen.findByRole('alert')).toBeTruthy();

    rerender(
      <RuleJsonDialog
        mode="import"
        exportText=""
        exportFileName="demo"
        onPreviewImport={parseImportedRulePreset}
        onCommitImport={vi.fn(async () => null)}
        onClose={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText('粘贴规则 JSON'), { target: { value: '{bad json' } });
    fireEvent.click(screen.getByRole('button', { name: '校验并预览' }));
    expect(screen.getByRole('alert').textContent).toContain('JSON 语法无效');

    rerender(<SoulDiscardPage account={account} goToReading={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
    fireEvent.change(screen.getByLabelText('主属性'), { target: { value: 'attackAdditionVal' } });
    fireEvent.change(screen.getByLabelText('首领固有'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('式神流派'), { target: { value: '' } });
    fireEvent.click(screen.getByLabelText('选择第1件破势1号位御魂'));
    fireEvent.click(screen.getByRole('button', { name: '清空选择' }));
    expect(screen.getByText(/已选 0 件/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '调整规则' }));
    expect(screen.getByRole('heading', { name: /御魂规则 · 可视化方案配置/ })).toBeTruthy();
  });

  it('SchemeRulesDialog 无缓存时自动解压载荷并在载荷损坏时展示清晰报错', async () => {
    const valid = creatorSchemes[0];
    const { rerender } = render(<SchemeRulesDialog entry={valid} onClose={vi.fn()} />);
    expect(await screen.findByText(/共解析出/)).toBeTruthy();

    rerender(
      <SchemeRulesDialog entry={{ ...valid, payload: 'invalid-payload' }} onClose={vi.fn()} />,
    );
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
