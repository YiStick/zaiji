/** @file 验证结界卡工作区键盘切换、损坏本地方案告警、缺失方案弹框跳转及 4+4+4 试升开关交互。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameSynthesisMissingRecipes } from '../../src/features/realm-card-synthesis/components/GameSynthesisMissingRecipes';
import { RealmCardStockPlan } from '../../src/features/realm-card-synthesis/components/RealmCardStockPlan';
import { RealmCardSynthesisWorkspace } from '../../src/features/realm-card-synthesis/components/RealmCardSynthesisWorkspace';
import { saveGameSynthesis } from '../../src/features/realm-card-synthesis/services/game-synthesis-storage';
import { buildSynthesisInventory } from '../../src/features/realm-card-synthesis/model/synthesis-inventory';
import { buildSynthesisPlan } from '../../src/features/realm-card-synthesis/model/synthesis-plan';
import { DEFAULT_SYNTHESIS_PREFERENCES } from '../../src/features/realm-card-synthesis/model/synthesis-preferences';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('结界卡工作区、缺失方案弹框与试升开关边界', () => {
  it('RealmCardSynthesisWorkspace 覆盖键盘切换页签、损坏本地方案告警及读取失败态', () => {
    localStorage.setItem('yys-helper.realm-card-synthesis.v1.1:100', '{corrupt');
    const onPrefChange = vi.fn();
    render(
      <RealmCardSynthesisWorkspace
        role="1:100"
        snapshot={{ name: '晴明' }}
        inventory={null}
        plan={null}
        readError
        preferences={DEFAULT_SYNTHESIS_PREFERENCES}
        onPreferencesChange={onPrefChange}
      />,
    );
    expect(screen.getByRole('heading', { name: '结界卡读取失败' })).toBeTruthy();

    const stockTab = screen.getByRole('tab', { name: '库存推荐' });
    fireEvent.keyDown(stockTab, { key: 'ArrowRight' });
    expect(screen.getByRole('heading', { name: '本地方案无法读取' })).toBeTruthy();

    const gameTab = screen.getByRole('tab', { name: '游戏内方案' });
    fireEvent.keyDown(gameTab, { key: 'Home' });
    expect(stockTab.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(stockTab, { key: 'End' });
    expect(gameTab.getAttribute('aria-selected')).toBe('true');
  });

  it('工作区顶栏缺失方案按钮打开弹框，点击修改旧方案自动关闭弹框并定位目标方案', () => {
    /** 导入两条重复的 5+1+1 非太阴方案，库存需要 6+1+1 时第 2 条重复方案会被建议改写补缺。 */
    const records = btoa(
      String.fromCharCode(0x15, 0x11, 0x04, 0x0c, 0x0c, 0x15, 0x11, 0x04, 0x0c, 0x0c),
    );
    const names = btoa(
      String.fromCharCode(...new TextEncoder().encode('保留五星方案&重复五星方案')),
    );
    saveGameSynthesis('1:200', `${records}|${names}`);
    const stock = buildSynthesisInventory(
      [
        { uid: 'v6', itemId: 200016 },
        { uid: 'v1a', itemId: 200011 },
        { uid: 'v1b', itemId: 200011 },
      ],
      DEFAULT_SYNTHESIS_PREFERENCES,
    )!;
    const plan = buildSynthesisPlan(stock, DEFAULT_SYNTHESIS_PREFERENCES);
    render(
      <RealmCardSynthesisWorkspace
        role="1:200"
        snapshot={{ name: '神乐' }}
        inventory={stock}
        plan={plan}
        readError={false}
        preferences={DEFAULT_SYNTHESIS_PREFERENCES}
        onPreferencesChange={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: '游戏内方案' }));
    const missingBtn = screen.getByRole('button', { name: /缺失方案\s*1/ });
    fireEvent.click(missingBtn);

    const dialog = screen.getByRole('dialog', { name: '缺失方案' });
    expect(within(dialog).getByText(/需新建 0 条 \/ 需修改 1 条/)).toBeTruthy();
    expect(within(dialog).getByRole('list', { name: '第 1 步建议槽位' })).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: '改第 2 条 · 重复五星方案' }));
    expect(screen.queryByRole('dialog', { name: '缺失方案' })).toBeNull();
    expect(screen.getByRole('heading', { name: '重复五星方案' })).toBeTruthy();
  });

  it('RealmCardStockPlan 覆盖无常规配方时勾选 4+4+4 试升与 GameSynthesisMissingRecipes 弹框跳转', () => {
    const stock = buildSynthesisInventory(
      [
        { uid: 't1', itemId: 200004 },
        { uid: 't2', itemId: 200004 },
        { uid: 't3', itemId: 200004 },
      ],
      DEFAULT_SYNTHESIS_PREFERENCES,
    )!;
    const emptyPlan = {
      preferences: DEFAULT_SYNTHESIS_PREFERENCES,
      steps: [],
      total: 0,
      remaining: { taiyin: stock.taiyin, variant: stock.variant },
    };
    render(<RealmCardStockPlan stock={stock} plan={emptyPlan} active={false} game={null} />);
    const trialBox = screen.getByRole('checkbox', { name: /^试一手 4 \+ 4 \+ 4/ });
    fireEvent.click(trialBox);
    expect(screen.getByText('试升一手')).toBeTruthy();

    const realPlan = buildSynthesisPlan(
      buildSynthesisInventory(
        [
          { uid: 'v1', itemId: 200016 },
          { uid: 'v2', itemId: 200011 },
          { uid: 'v3', itemId: 200011 },
        ],
        DEFAULT_SYNTHESIS_PREFERENCES,
      )!,
      DEFAULT_SYNTHESIS_PREFERENCES,
    );
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(
      <GameSynthesisMissingRecipes
        hasPlan
        stock={stock}
        target="taiko"
        schemes={[
          {
            name: '旧洗卡方案',
            slots: [
              { star: 5, types: [2] },
              { star: 1, types: [2] },
              { star: 1, types: [2] },
            ],
          },
        ]}
        onSelect={onSelect}
        onClose={onClose}
        missing={[
          {
            order: 1,
            step: realPlan.steps[0],
            sourceIndex: 0,
            targetSlots: [
              { star: 6, types: [2] },
              { star: 1, types: [2] },
              { star: 1, types: [2] },
            ],
            originallyMissing: true,
          },
          {
            order: 2,
            step: realPlan.steps[0],
            sourceIndex: null,
            targetSlots: [
              { star: 6, types: [2] },
              { star: 1, types: [2] },
              { star: 1, types: [2] },
            ],
            originallyMissing: true,
          },
        ]}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: '缺失方案' });
    expect(within(dialog).getByText(/需新建 1 条 \/ 需修改 1 条/)).toBeTruthy();
    expect(within(dialog).getByText('新建方案')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '改第 1 条 · 旧洗卡方案' }));
    expect(onSelect).toHaveBeenCalledWith(0);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
