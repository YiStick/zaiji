/**
 * @file 覆盖阵容配置检查器（阴阳师/式神/御魂/额外属性）、战斗流程编辑、官方阵容码生成与读取弹窗及侧栏库管理。
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LineupConfigurationsPage } from '../../src/features/lineup-configurations/LineupConfigurationsPage';
import { encodeTaLongCode } from '../../src/features/lineup-configurations/model/lineup-code';
import { createBuiltinLineupDocuments } from '../../src/features/lineup-configurations/data/lineup-builtins';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('LineupConfigurationsPage 检查器、流程与官方阵容码交互', () => {
  it('覆盖阴阳师/契灵检查器、式神御魂多模式、额外属性与战斗流程增删改', () => {
    render(<LineupConfigurationsPage snapshot={null} theme="dream" />);

    // 1. 编辑式神御魂模式（4+属性2 / 2+2+2 / 2/4/6主属性 / 额外属性与过滤）
    fireEvent.click(screen.getByRole('button', { name: '4+属性2' }));
    fireEvent.change(screen.getByLabelText('两件套属性方向'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: '2+2+2' }));
    fireEvent.click(screen.getByRole('button', { name: /第三组两件套/ }));
    const soulDlg = screen.getByRole('dialog');
    fireEvent.change(within(soulDlg).getByRole('searchbox'), { target: { value: '破势' } });
    fireEvent.click(within(soulDlg).getByRole('button', { name: /破势/ }));

    fireEvent.click(screen.getByRole('button', { name: '速' }));
    fireEvent.change(screen.getByLabelText('额外固定攻击'), { target: { value: '840' } });
    fireEvent.change(screen.getByLabelText('额外暴伤%'), { target: { value: '120' } });
    fireEvent.change(screen.getByLabelText('额外固定攻击'), { target: { value: '0' } });
    fireEvent.click(screen.getByLabelText('仅六星'));
    fireEvent.click(screen.getByLabelText('仅+15'));
    fireEvent.click(screen.getByLabelText('仅未装备'));
    fireEvent.click(screen.getByLabelText('排除预设占用'));

    // 2. 切换至阴阳师槽位并操作角色、技能、契灵、速度、绮彩、术印与备注
    const onmyojiCard = document.querySelector('.lc-slot-card.is-onmyoji');
    expect(onmyojiCard).not.toBeNull();
    fireEvent.click(onmyojiCard as HTMLElement);
    expect(screen.getByText('选择阴阳师 / 英杰')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '神乐' }));
    fireEvent.click(screen.getByRole('button', { name: '通灵·疾风' }));
    fireEvent.click(screen.getByRole('button', { name: /^锁二/ }));
    fireEvent.click(screen.getByRole('button', { name: '选择契灵' }));
    const hunDlg = screen.getByRole('dialog');
    fireEvent.click(within(hunDlg).getAllByRole('button')[1]);
    fireEvent.change(screen.getByLabelText('主角速度基准'), { target: { value: '128' } });
    fireEvent.click(screen.getByLabelText('绮彩外观偏好'));
    fireEvent.change(screen.getByLabelText('主角槽位备注'), { target: { value: '疾风拉主C' } });
    const clearHun = screen.queryByRole('button', { name: '清除' });
    if (clearHun) fireEvent.click(clearHun);

    // 3. 战斗流程节点新增、编辑、完成与删除
    fireEvent.click(screen.getByRole('button', { name: '+ 添加流程节点' }));
    fireEvent.change(screen.getByLabelText('波次标题'), { target: { value: 'P3 收尾' } });
    fireEvent.change(screen.getByLabelText('行动单位'), { target: { value: 'onmyoji' } });
    fireEvent.change(screen.getByLabelText('动作说明'), { target: { value: '疾风收尾' } });
    fireEvent.change(screen.getByLabelText('标记要求'), { target: { value: '绿标主C' } });
    fireEvent.change(screen.getByLabelText('流程节点详情'), { target: { value: '三回合秒杀' } });
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    fireEvent.click(screen.getByRole('button', { name: '删除流程节点 P3 收尾' }));
  });

  it('覆盖官方阵容码生成页签、文字码绑定、读取页签校验及本地库复制删除', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AA');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(<LineupConfigurationsPage snapshot={null} theme="fox" />);

    // 侧栏搜索、分类筛选、复制与删除
    fireEvent.change(screen.getByPlaceholderText(/搜索阵容名/), { target: { value: '魂王' } });
    fireEvent.change(screen.getByPlaceholderText(/搜索阵容名/), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '复制' }));
    const deleteBtns = screen.getAllByRole('button', { name: /^删除 / });
    fireEvent.click(deleteBtns[0]);

    // 切到沉浸一图流以覆盖命令栏动作按钮并打开「生成阵容码」弹窗
    fireEvent.click(screen.getByRole('button', { name: '沉浸一图流' }));
    fireEvent.click(screen.getByRole('button', { name: '生成阵容码' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '复制二维码载荷' }));
    fireEvent.click(within(dialog).getByRole('button', { name: '下载二维码 PNG' }));
    fireEvent.change(within(dialog).getByLabelText('绑定官方短码'), {
      target: { value: '|TA|a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '保存绑定' }));
    fireEvent.click(within(dialog).getByRole('button', { name: '复制绑定文字码' }));

    // 切换至读取页签：先测试无效码与短码，再测试真实 #TA# 长码导入
    fireEvent.click(within(dialog).getByRole('tab', { name: /读取/ }));
    const input = within(dialog).getByLabelText('粘贴阵容码输入框');
    fireEvent.change(input, { target: { value: 'INVALID_CODE_XYZ' } });
    expect(within(dialog).getByText(/无法识别|格式/)).toBeTruthy();

    fireEvent.change(input, { target: { value: '|TA|1234567890abcdef1234567890abcdef' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '仅复制纯码' }));

    const sampleDoc = createBuiltinLineupDocuments()[0];
    const taLong = encodeTaLongCode(sampleDoc, sampleDoc.activeVariantId).code;
    fireEvent.change(input, { target: { value: taLong } });
    fireEvent.click(within(dialog).getByRole('button', { name: '立即导入工作台编辑' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    vi.unstubAllGlobals();
  });
});
