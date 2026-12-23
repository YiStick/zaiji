/** @file 覆盖 LineupAssetPickerDialog、LineupShikigamiSkillFields、SynthesisStepItem 与 GameSynthesisSchemeDetail 剩余分支。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LineupAssetPickerDialog } from '../../src/features/lineup-configurations/components/LineupAssetPickerDialog';
import { LineupShikigamiSkillFields } from '../../src/features/lineup-configurations/components/LineupShikigamiSkillFields';
import { createEmptyShikigamiSlot } from '../../src/features/lineup-configurations/model/lineup-constants';
import type { ShikigamiSlotConfig } from '../../src/features/lineup-configurations/model/lineup-types';
import { GameSynthesisSchemeDetail } from '../../src/features/realm-card-synthesis/components/GameSynthesisSchemeDetail';
import { SynthesisStepItem } from '../../src/features/realm-card-synthesis/components/SynthesisStepItem';
import { CARD_TYPE } from '../../src/features/realm-card-synthesis/model/synthesis-card-types';
import type { SynthesisStep } from '../../src/features/realm-card-synthesis/model/synthesis-plan';

describe('资产选择器、技能微格与结界卡步骤/方案详情分支覆盖', () => {
  it('LineupAssetPickerDialog 覆盖常规四件套/首领两件套切换与契灵描述搜索', () => {
    const onSelect = vi.fn();
    const { unmount } = render(
      <LineupAssetPickerDialog
        kind="soul"
        title="选御魂"
        currentValue={null}
        onSelect={onSelect}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: '常规四件套' }));
    fireEvent.click(screen.getByRole('tab', { name: '首领两件套' }));
    unmount();

    render(
      <LineupAssetPickerDialog
        kind="hunling"
        title="选契灵"
        currentValue={null}
        onSelect={onSelect}
        onClose={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '暴击' } });
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('LineupShikigamiSkillFields 覆盖 UR 固定联结技、空 skills 回退与点击妖术', async () => {
    let slot: ShikigamiSlotConfig = {
      ...createEmptyShikigamiSlot(1),
      heroId: 611,
      awake: true,
      skills: [],
      aiSkill: 's3',
    };
    render(
      <LineupShikigamiSkillFields
        slot={slot}
        onChange={(u) => {
          slot = u(slot);
        }}
      />,
    );
    await waitFor(() => expect(screen.getByText('固定')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: '妖术' }));
    expect(slot.aiSkill).toBe('auto');
  });

  it('SynthesisStepItem 与 GameSynthesisSchemeDetail 覆盖多试升、留用区间、未命名方案与勾选提示', () => {
    const step: SynthesisStep = {
      order: 1,
      stage: 'upgrade',
      pool: 'variant',
      stars: [4, 4, 4],
      times: 1,
      maxTimes: 3,
      purposeLabel: '冲 5/6 星',
      expectation: {
        starRange: [4, 5],
        variantNote: '继续洗卡',
        targetHitRange: [5, 5],
        otherKeptHitRange: [5, 6],
      },
      slots: [
        { index: 1, role: 'upgrade', star: 4, allowedTypes: [], ownedTypes: [], previewTypes: [] },
        {
          index: 2,
          role: 'upgrade',
          star: 4,
          allowedTypes: [CARD_TYPE.umbrella],
          ownedTypes: [],
          previewTypes: [CARD_TYPE.umbrella],
        },
        {
          index: 3,
          role: 'upgrade',
          star: 4,
          allowedTypes: [CARD_TYPE.umbrella],
          ownedTypes: [],
          previewTypes: [CARD_TYPE.umbrella],
        },
      ],
    } as unknown as SynthesisStep;
    render(<SynthesisStepItem step={step} target="taiko" isFirst game={null} gameIndex={null} />);
    expect(screen.getByText(/建议先试 · 最多 3 次/)).toBeTruthy();

    render(
      <GameSynthesisSchemeDetail
        scheme={{
          name: '',
          slots: [
            { star: 6, types: [CARD_TYPE.umbrella] },
            { star: 1, types: [CARD_TYPE.umbrella] },
            { star: 1, types: [CARD_TYPE.umbrella] },
          ],
        }}
        audit={{ pool: 'variant', available: null, issues: ['槽位 1 混入了高星太鼓'] }}
        advice={null}
        stock={null}
      />,
    );
    expect(screen.getByText('未命名方案')).toBeTruthy();
    expect(screen.getByText('勾选提示')).toBeTruthy();
    expect(screen.getByText('槽位 1 混入了高星太鼓')).toBeTruthy();
  });
});
