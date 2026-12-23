/** @file 覆盖结界卡方案列表、工作区顶栏、导入弹框、方案引用与槽位图标组件边界分支。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameSynthesisImport } from '../../src/features/realm-card-synthesis/components/GameSynthesisImport';
import { GameSynthesisPlans } from '../../src/features/realm-card-synthesis/components/GameSynthesisPlans';
import { RealmCardSynthesisWorkspace } from '../../src/features/realm-card-synthesis/components/RealmCardSynthesisWorkspace';
import { SynthesisGameReference } from '../../src/features/realm-card-synthesis/components/SynthesisGameReference';
import { SynthesisWorkspaceBar } from '../../src/features/realm-card-synthesis/components/SynthesisWorkspaceBar';
import { DEFAULT_SYNTHESIS_PREFERENCES } from '../../src/features/realm-card-synthesis/model/synthesis-preferences';
import { RealmCardIcon, RealmCardRecipeDisplay } from '@zaiji/game-assets';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('结界卡方案列表、顶栏与槽位组件边界分支', () => {
  it('GameSynthesisPlans 与 SynthesisWorkspaceBar 覆盖无库存、未命名方案、越界索引与修饰键忽略', () => {
    render(
      <GameSynthesisPlans
        saved={{
          importedAt: '2026-12-01T00:00:00Z',
          schemes: [
            {
              name: '',
              slots: [
                { star: 5, types: [1] },
                { star: 1, types: [1] },
                { star: 1, types: [1] },
              ],
            },
            {
              name: '方案二',
              slots: [
                { star: 4, types: [1] },
                { star: 1, types: [1] },
                { star: 1, types: [1] },
              ],
            },
          ],
        }}
        optimization={null}
        preferences={DEFAULT_SYNTHESIS_PREFERENCES}
        stock={null}
        selectedIndex={99}
      />,
    );
    expect(screen.getByText('读取当前角色的结界卡库存后可查看优化清单。')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /方案二/ }));

    const onViewChange = vi.fn();
    render(
      <SynthesisWorkspaceBar
        tabId="t"
        view="game"
        hasRole
        hasOptimization
        orderConflictCount={0}
        missingCount={0}
        hasPlan={false}
        onViewChange={onViewChange}
        onOpenConflicts={vi.fn()}
        onOpenMissing={vi.fn()}
        onOpenImport={vi.fn()}
      />,
    );
    const gameTab = screen.getByRole('tab', { name: '游戏内方案' });
    fireEvent.keyDown(gameTab, { key: 'ArrowLeft', ctrlKey: true });
    fireEvent.keyDown(gameTab, { key: 'Escape' });
    expect(onViewChange).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '无缺失方案' }).hasAttribute('disabled')).toBe(true);
  });

  it('GameSynthesisImport、Workspace 无角色态、SynthesisGameReference 与槽位/图标组件边界', () => {
    render(
      <GameSynthesisImport
        replacing
        onSave={() => {
          throw 'raw-error';
        }}
        onClose={vi.fn()}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: '导入游戏方案' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: '方案码' }), {
      target: { value: 'abc' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '更新本地方案' }));
    expect(within(dialog).getByRole('alert').textContent).toContain('无法导入此方案码');

    render(
      <RealmCardSynthesisWorkspace
        role={null}
        snapshot={null}
        inventory={null}
        plan={null}
        readError={false}
        preferences={DEFAULT_SYNTHESIS_PREFERENCES}
        onPreferencesChange={vi.fn()}
      />,
    );
    render(
      <>
        <SynthesisGameReference
          game={{
            schemes: [
              {
                name: '',
                slots: [
                  { star: 5, types: [1] },
                  { star: 1, types: [1] },
                  { star: 1, types: [1] },
                ],
              },
            ],
            steps: [
              {
                order: 1,
                step: {} as never,
                sourceIndex: null,
                targetSlots: null,
                originallyMissing: true,
              },
            ],
          }}
          index={0}
        />
        <RealmCardRecipeDisplay
          label="自定义槽位"
          variant="detailed"
          showDetailsToggle
          slots={[
            {
              star: 6,
              previewNames: ['太鼓'],
              candidateNames: ['太鼓', '斗鱼'],
              caption: '自定义说明',
            },
            { star: 1, previewNames: [], candidateNames: [] },
          ]}
        />
        <RealmCardIcon name="太鼓" decorative={false} />
      </>,
    );
    expect(screen.getByText('需新建游戏方案')).toBeTruthy();
    expect(screen.getByText('自定义说明')).toBeTruthy();
    expect(screen.getByAltText('太鼓')).toBeTruthy();
  });
});
