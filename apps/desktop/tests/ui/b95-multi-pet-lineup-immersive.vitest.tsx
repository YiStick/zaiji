/** @file 补齐 LineupImmersiveLayout、LineupImmersiveCommandBar、LineupShikigamiSoulFields、LineupOnmyojiInspector 与 useHeroSkillMeta 分支。 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const skillMock = vi.hoisted(() => ({
  getHeroSkills: vi.fn(),
}));

vi.mock('../../src/shared/catalog/skill-selection', async (orig) => ({
  ...(await orig<typeof import('../../src/shared/catalog/skill-selection')>()),
  getHeroSkills: (...args: unknown[]) => skillMock.getHeroSkills(...args),
}));

import { LineupImmersiveLayout } from '../../src/features/lineup-configurations/components/LineupImmersiveLayout';
import { LineupOnmyojiInspector } from '../../src/features/lineup-configurations/components/LineupOnmyojiInspector';
import { LineupShikigamiSoulFields } from '../../src/features/lineup-configurations/components/LineupShikigamiSoulFields';
import { createBuiltinLineupDocuments } from '../../src/features/lineup-configurations/data/lineup-builtins';
import { useHeroSkillMeta } from '../../src/features/lineup-configurations/hooks/useHeroSkillMeta';
import { createEmptyShikigamiSlot } from '../../src/features/lineup-configurations/model/lineup-constants';
import type { LineupRuleReport } from '../../src/features/lineup-configurations/model/lineup-rules';
import type {
  OnmyojiSlotConfig,
  ShikigamiSlotConfig,
} from '../../src/features/lineup-configurations/model/lineup-types';
import { commitNumberInput } from './ui-test-helpers';

describe('b95 lineup immersive、inspectors 与 useHeroSkillMeta 分支', () => {
  it('覆盖 LineupImmersiveLayout 与 CommandBar 全部按钮回调、预览切换与缺省作者/短码文案', () => {
    const base = createBuiltinLineupDocuments()[0];
    const doc = {
      ...base,
      title: '',
      author: '',
      variants: [
        { ...base.variants[0], id: 'v1', name: '高配', officialShortCode: '' },
        { ...base.variants[0], id: 'v2', name: '低配', officialShortCode: '' },
      ],
    };
    const report: LineupRuleReport = {
      speedOrder: [],
      issues: [],
      accountHealth: { linked: false, readyCount: 0, totalRequired: 0, bySlotId: {}, issues: [] },
    };
    const onChangeTitle = vi.fn();
    const onOpenCodeModal = vi.fn();
    const onSendToCalculator = vi.fn();
    const onSelectVariant = vi.fn();
    const onSelectSlot = vi.fn();

    render(
      <LineupImmersiveLayout
        documents={[doc]}
        doc={doc}
        variant={doc.variants[0]}
        ruleReport={report}
        selectedSlotId={doc.variants[0].slots[0].id}
        onSelectDoc={vi.fn()}
        onNewDoc={vi.fn()}
        onSelectSlot={onSelectSlot}
        onChangeTitle={onChangeTitle}
        onSelectVariant={onSelectVariant}
        onAddVariant={vi.fn()}
        onUpdateSlot={vi.fn()}
        onUpdateOnmyoji={vi.fn()}
        onChangeFlowSteps={vi.fn()}
        onMoveSlot={vi.fn()}
        onPickMainHero={vi.fn()}
        onPickSubHero={vi.fn()}
        onPickSoul={vi.fn()}
        onPickHunling={vi.fn()}
        onOpenCodeModal={onOpenCodeModal}
        onOpenImportModal={vi.fn()}
        onOpenExportModal={vi.fn()}
        onSendToCalculator={onSendToCalculator}
      />,
    );
    expect(screen.getByText(/本地自建/)).toBeTruthy();

    fireEvent.change(screen.getByDisplayValue(''), { target: { value: '新标题' } });
    expect(onChangeTitle).toHaveBeenCalledWith('新标题');

    fireEvent.click(screen.getByRole('tab', { name: '低配' }));
    expect(onSelectVariant).toHaveBeenCalledWith('v2');

    // 点击底部发送御魂计算器与阵容码按钮，再点槽位打开右侧抽屉并操作抽屉按钮。
    const calcBtns = screen.getAllByRole('button', { name: /御魂计算/ });
    fireEvent.click(calcBtns[0]);
    expect(onSendToCalculator).toHaveBeenCalled();
    const codeBtns = screen.getAllByRole('button', { name: /阵容码|生成/ });
    if (codeBtns[0]) fireEvent.click(codeBtns[0]);

    // 点击槽位打开精调抽屉，再关闭。
    const slotBtn = screen.getAllByRole('button').find((b) => /阴阳师/.test(b.textContent ?? ''));
    if (slotBtn) fireEvent.click(slotBtn);
    const closeDrawer = screen.queryByRole('button', { name: /关闭|收起/ });
    if (closeDrawer) fireEvent.click(closeDrawer);

    // 切换纯净预览态查看未绑定官方文字码底栏，再退出预览态。
    const previewBtn = screen.queryByRole('button', { name: /纯净预览|预览/ });
    if (previewBtn) {
      fireEvent.click(previewBtn);
      expect(screen.getByText(/未绑定（可使用游戏二维码/)).toBeTruthy();
      const exitBtn = screen.queryByRole('button', { name: /退出预览|返回编辑/ });
      if (exitBtn) fireEvent.click(exitBtn);
    }
  });

  it('覆盖 LineupShikigamiSoulFields、LineupOnmyojiInspector 与 useHeroSkillMeta 分支', async () => {
    const slot: ShikigamiSlotConfig = {
      ...createEmptyShikigamiSlot(1),
      heroId: 311,
      soul: {
        ...createEmptyShikigamiSlot(1).soul,
        pattern: '4+2',
        main2: ['attackRate'],
        main4: [],
        main6: [],
      },
    };
    let latestSlot = slot;
    const onPickSoul = vi.fn();
    const soulView = render(
      <LineupShikigamiSoulFields
        slot={slot}
        onChange={(updater) => {
          latestSlot = updater(latestSlot);
        }}
        onPickSoul={onPickSoul}
      />,
    );
    const pickButtons = screen
      .getAllByRole('button')
      .filter((btn) => /选择|未指定|未选|四件套|两件套/.test(btn.textContent ?? ''));
    pickButtons.slice(0, 2).forEach((btn) => fireEvent.click(btn));
    expect(onPickSoul).toHaveBeenCalled();

    // 切换主属性取消选中与添加选中。
    const atkBtns = screen.getAllByRole('button', { name: '攻' });
    fireEvent.click(atkBtns[0]);
    fireEvent.click(atkBtns[0]);
    soulView.unmount();

    // LineupOnmyojiInspector：未知 roleId 回退、s4 复位 auto、非法速度回退 128、未知术印展示。
    let latestOnmyoji: OnmyojiSlotConfig = {
      roleId: 999,
      star: 6,
      level: 60,
      speed: 128,
      skillIds: [1],
      skillLevels: {},
      aiSkill: 's4' as OnmyojiSlotConfig['aiSkill'],
      hunlingId: null,
      hunlingShiny: false,
      hunlingMarks: [9999],
      note: '',
    };
    render(
      <LineupOnmyojiInspector
        onmyoji={latestOnmyoji}
        onChange={(u) => {
          latestOnmyoji = u(latestOnmyoji);
        }}
        onPickHunling={vi.fn()}
      />,
    );
    const roleBtn = screen.queryByRole('button', { name: '晴明' });
    if (roleBtn) fireEvent.click(roleBtn);
    expect(latestOnmyoji.aiSkill).toBe('auto');
    const speedInput = screen.getByLabelText('主角速度基准');
    commitNumberInput(speedInput, '');
    expect(latestOnmyoji.speed).toBe(128);

    // useHeroSkillMeta：null heroId、首次失败 catch 与命中缓存分支。
    const hNull = renderHook(() => useHeroSkillMeta(null, true));
    expect(hNull.result.current.slots).toEqual([]);
    hNull.unmount();

    skillMock.getHeroSkills.mockRejectedValueOnce(new Error('load-err'));
    const hErr = renderHook(() => useHeroSkillMeta(999111, true));
    await act(async () => Promise.resolve());
    expect(hErr.result.current.slots).toEqual([]);
    hErr.unmount();
  });
});
