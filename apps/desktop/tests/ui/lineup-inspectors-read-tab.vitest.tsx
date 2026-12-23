/** @file 验证阵容码读取页签、式神检查器与面板指标子表单交互分支。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const qrMocks = vi.hoisted(() => ({
  decodeQrFromImageFile: vi.fn(),
}));

vi.mock('../../src/features/lineup-configurations/utils/lineup-qr', () => ({
  decodeQrFromImageFile: qrMocks.decodeQrFromImageFile,
}));

import { LineupCodeReadTab } from '../../src/features/lineup-configurations/components/LineupCodeReadTab';
import { LineupShikigamiInspector } from '../../src/features/lineup-configurations/components/LineupShikigamiInspector';
import { createBuiltinLineupDocuments } from '../../src/features/lineup-configurations/data/lineup-builtins';
import { encodeTaLongCode } from '../../src/features/lineup-configurations/model/lineup-code';
import { createEmptyShikigamiSlot } from '../../src/features/lineup-configurations/model/lineup-constants';
import type { ShikigamiSlotConfig } from '../../src/features/lineup-configurations/model/lineup-types';
import { commitNumberInput, selectChoiceOption } from './ui-test-helpers';

afterEach(() => {
  qrMocks.decodeQrFromImageFile.mockReset();
});

describe('LineupCodeReadTab 与 LineupShikigamiInspector', () => {
  it('LineupCodeReadTab 覆盖二维码上传（无码/成功/异常）、非官方码拒绝、文字码绑定与复制', async () => {
    const builtinDocs = createBuiltinLineupDocuments();
    const taCode = encodeTaLongCode(builtinDocs[0]).code;
    const onImportDocument = vi.fn();
    const onBindShortCode = vi.fn();
    const onCopyText = vi.fn();
    const onClose = vi.fn();

    const { container } = render(
      <LineupCodeReadTab
        localDocuments={builtinDocs}
        onImportDocument={onImportDocument}
        onBindShortCode={onBindShortCode}
        onCopyText={onCopyText}
        onClose={onClose}
      />,
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const png = new File(['abc'], 'qr.png', { type: 'image/png' });

    qrMocks.decodeQrFromImageFile.mockResolvedValueOnce(null);
    fireEvent.change(fileInput, { target: { files: [png] } });
    await waitFor(() => expect(screen.getByText(/未在图片中识别到有效二维码/)).toBeTruthy());

    qrMocks.decodeQrFromImageFile.mockRejectedValueOnce(new Error('decode error'));
    fireEvent.change(fileInput, { target: { files: [png] } });
    await waitFor(() => expect(screen.getByText(/读取二维码图片失败/)).toBeTruthy());

    qrMocks.decodeQrFromImageFile.mockResolvedValueOnce(taCode);
    fireEvent.change(fileInput, { target: { files: [png] } });
    await waitFor(() => expect(screen.getByText(/已成功离线解析游戏阵容二维码/)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: '立即导入工作台编辑' }));
    expect(onImportDocument).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    const textarea = screen.getByRole('textbox', { name: '粘贴阵容码输入框' });
    fireEvent.change(textarea, { target: { value: 'ZJ1:eJxLSS0uUQAA' } });
    expect(screen.getByText(/无法识别该内容/)).toBeTruthy();

    const shortCode = '|TA|ca2a4e7eef2000160591a6f556778122';
    fireEvent.change(textarea, { target: { value: shortCode } });
    expect(screen.getByText(/清洗后游戏文字码/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '仅复制纯码' }));
    expect(onCopyText).toHaveBeenCalledWith(shortCode, '清洗后的官方短码');
    fireEvent.click(screen.getByRole('button', { name: '绑定到当前档位' }));
    expect(onBindShortCode).toHaveBeenCalledWith(shortCode);
  });

  it('LineupShikigamiInspector 与 LineupShikigamiStatFields 覆盖练度、技能锁、指标/速暴/备注及替补清理', () => {
    let current: ShikigamiSlotConfig = {
      ...createEmptyShikigamiSlot(1),
      heroId: 330,
      substitutes: [219],
    };
    const onChange = vi.fn((updater: (prev: ShikigamiSlotConfig) => ShikigamiSlotConfig) => {
      current = updater(current);
    });
    const onPickSoul = vi.fn();
    const onPickSubstitute = vi.fn();
    const onSendSingleCalc = vi.fn();

    render(
      <LineupShikigamiInspector
        slot={current}
        onChange={onChange}
        onPickSoul={onPickSoul}
        onPickSubstitute={onPickSubstitute}
        onSendSingleCalc={onSendSingleCalc}
      />,
    );

    selectChoiceOption('多号机标识', '2号机');
    expect(current.alias).toBe('2号机');

    commitNumberInput(screen.getByLabelText('普攻技能等级'), 1);
    expect(current.skills).toEqual([1, 5, 5]);

    fireEvent.click(screen.getByRole('button', { name: /^锁二/ }));
    expect(current.aiSkill).toBe('s2');

    selectChoiceOption('计算优化指标', '生命输出');
    expect(current.soul.metricId).toBe(2);
    commitNumberInput(screen.getByLabelText('速度下限'), 128);
    commitNumberInput(screen.getByLabelText('速度上限'), 135);
    commitNumberInput(screen.getByLabelText('暴击下限'), 100);
    commitNumberInput(screen.getByLabelText('额外暴击%'), 15);
    expect(current.soul.extra.crit).toBe(15);

    fireEvent.click(screen.getByRole('button', { name: '清除' }));
    expect(current.substitutes).toEqual([]);
    fireEvent.change(screen.getByRole('textbox', { name: '单卡备注' }), {
      target: { value: '尾速收尾' },
    });
    expect(current.note).toBe('尾速收尾');
    fireEvent.click(screen.getByRole('button', { name: '发送本槽位条件到御魂计算器' }));
    expect(onSendSingleCalc).toHaveBeenCalledTimes(1);
  });
});
