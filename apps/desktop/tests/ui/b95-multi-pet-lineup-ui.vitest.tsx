/** @file 补齐 LineupImportPresetDialog、LineupOnmyojiCard、LineupLibrarySidebar、LineupSpeedBar 与 LineupRuleBar 分支。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LineupImportPresetDialog } from '../../src/features/lineup-configurations/components/LineupImportPresetDialog';
import { LineupLibrarySidebar } from '../../src/features/lineup-configurations/components/LineupLibrarySidebar';
import { LineupOnmyojiCard } from '../../src/features/lineup-configurations/components/LineupOnmyojiCard';
import { LineupRuleBar } from '../../src/features/lineup-configurations/components/LineupRuleBar';
import { LineupSpeedBar } from '../../src/features/lineup-configurations/components/LineupSpeedBar';
import { createBuiltinLineupDocuments } from '../../src/features/lineup-configurations/data/lineup-builtins';
import type { AccountSnapshot } from '../../src/shared/types/account-types';

describe('b95 lineup-configurations 弹窗与展示组件分支', () => {
  it('覆盖 LineupImportPresetDialog 空快照、页签切换、关键词过滤与空结果提示', () => {
    const onImport = vi.fn();
    const { rerender } = render(
      <LineupImportPresetDialog
        initialTab="presets"
        snapshot={null}
        onImportDocument={onImport}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText(/尚未读取角色快照|当前快照中未匹配到队伍预设/)).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /阵容推荐/ }));
    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: '完全不存在的关键词XYZ999' } });
    expect(screen.getByText('未找到匹配的推荐阵容。')).toBeTruthy();

    // 传入含队伍预设且部分未分组的快照，测试默认分组回退与关键词筛选。
    const team = (id: string, name: string) => ({
      id,
      name,
      onmyojiUid: null,
      heroUids: [null, null, null, null, null],
      loadouts: {},
    });
    const snap: AccountSnapshot = {
      heroes: [],
      souls: [],
      team_presets: {
        equipmentError: null,
        teams: [team('t1', '魂土队'), team('t2', '日常队')],
        groups: [
          { id: 'g1', name: '常用组', teamIds: ['t1'] },
          { id: 'g2', name: '次选组', teamIds: ['t1'] },
        ],
      },
    };
    rerender(
      <LineupImportPresetDialog
        initialTab="presets"
        snapshot={snap}
        onImportDocument={onImport}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: /我的预设/ }));
    expect(screen.getByText('当前快照中未匹配到队伍预设。')).toBeTruthy();
    fireEvent.change(input, { target: { value: '默认分组' } });
    expect(screen.getByText('日常队')).toBeTruthy();
    fireEvent.change(input, { target: { value: '魂土' } });
    expect(screen.getByText('魂土队')).toBeTruthy();
  });

  it('覆盖 LineupOnmyojiCard、LineupLibrarySidebar、LineupSpeedBar 与 LineupRuleBar 分支', () => {
    const onSelect = vi.fn();
    const baseOnmyoji = {
      roleId: 999,
      star: 6,
      level: 60,
      speed: 128,
      skillIds: [777],
      skillLevels: {},
      aiSkill: 'auto' as const,
      hunlingId: null,
      hunlingShiny: false,
      hunlingMarks: [888],
      note: '',
    };
    render(
      <LineupOnmyojiCard
        variant="studio"
        speedRank={6}
        selected={false}
        previewMode={false}
        onmyoji={baseOnmyoji}
        onSelect={onSelect}
      />,
    );
    const card = screen.getByRole('button', { name: /阴阳师/ });
    fireEvent.keyDown(card, { key: 'Enter' });
    fireEvent.keyDown(card, { key: ' ' });
    fireEvent.keyDown(card, { key: 'Escape' });
    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/#777/)).toBeTruthy();

    // 空技能走“默认技能”回退。
    render(
      <LineupOnmyojiCard
        variant="immersive"
        speedRank={6}
        selected={true}
        previewMode={true}
        onmyoji={{ ...baseOnmyoji, roleId: 10, skillIds: [], hunlingMarks: [] }}
        onSelect={onSelect}
      />,
    );
    expect(screen.getByText(/默认技能/)).toBeTruthy();

    // LineupLibrarySidebar 键盘选中、空标题回退与缺失 activeVariantId 回退。
    const docs = createBuiltinLineupDocuments();
    const untitled = { ...docs[0], id: 'u1', title: '', activeVariantId: 'missing-var' };
    const onSelectDoc = vi.fn();
    render(
      <LineupLibrarySidebar
        documents={[untitled]}
        activeDocId="other"
        onSelectDoc={onSelectDoc}
        onNewDoc={vi.fn()}
        onDuplicateDoc={vi.fn()}
        onDeleteDoc={vi.fn()}
        onOpenCodeImport={vi.fn()}
        onOpenPresetImport={vi.fn()}
        onOpenRecommendationImport={vi.fn()}
      />,
    );
    const item = screen.getByText('未命名阵容').closest('[role="button"]')!;
    fireEvent.click(item);
    fireEvent.keyDown(item, { key: 'Enter' });
    fireEvent.keyDown(item, { key: ' ' });
    expect(onSelectDoc).toHaveBeenCalledTimes(3);

    // LineupSpeedBar 仅上界速度、缺失 entityId、空标签约束与节点点击。
    const onSelectSlot = vi.fn();
    const node = (slotId: string, label: string, minSpeed: number | null, maxSpeed: number) => ({
      slotId,
      isOnmyoji: slotId === 'onmyoji',
      label,
      entityId: slotId === 'onmyoji' ? null : 311,
      minSpeed,
      maxSpeed,
      sortSpeed: maxSpeed,
      hasConflict: false,
    });
    render(
      <LineupSpeedBar
        speedOrder={[node('onmyoji', '晴明', 128, 128), node('s1', '式神1', null, 120)]}
        relations={[
          {
            id: 'r1',
            leftSlotId: 's1',
            stat: 'speed',
            operator: 'lt',
            rightSlotId: 'onmyoji',
            label: '',
          },
        ]}
        selectedSlotId="onmyoji"
        onSelectSlot={onSelectSlot}
      />,
    );
    expect(screen.getByText('≤120')).toBeTruthy();
    expect(screen.getByText(/s1 lt onmyoji/)).toBeTruthy();
    fireEvent.click(screen.getByText('式神1'));
    expect(onSelectSlot).toHaveBeenCalledWith('s1');

    // LineupRuleBar 展开/收起切换与无 slotId 问题点击。
    const onJump = vi.fn();
    render(
      <LineupRuleBar
        issues={[
          {
            id: 'i1',
            code: 'MISSING_ORB_PROVIDER',
            category: 'offline-rule',
            severity: 'warning',
            title: '全局告警',
            detail: '说明1',
            slotId: null,
          },
          {
            id: 'i2',
            code: 'SPEED_ORDER_OVERLAP',
            category: 'offline-rule',
            severity: 'error',
            title: '槽位告警',
            detail: '说明2',
            slotId: 's1',
          },
        ]}
        onJumpToSlot={onJump}
      />,
    );
    fireEvent.click(screen.getByText(/全局告警/));
    fireEvent.click(screen.getByText(/槽位告警/));
    expect(onJump).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '收起明细' }));
    expect(screen.getByRole('button', { name: /展开明细/ })).toBeTruthy();
  });
});
