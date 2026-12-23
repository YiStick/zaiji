/** @file 按游戏原顺序展示已导入的方案，提供清爽的左列表右详情双栏核对视图。 */
import { useEffect, useRef, useState } from 'react';
import { Button } from '@zaiji/ui';
import { auditGameSynthesisScheme } from '../model/game-synthesis-audit';
import type { GameSynthesisOptimization } from '../model/game-synthesis-optimization';
import type { SynthesisStock } from '../model/synthesis-inventory';
import type { SynthesisPreferences } from '../model/synthesis-preferences';
import type { SavedGameSynthesis } from '../services/game-synthesis-storage';
import { formatSynthesisSlots, GAME_SCHEME_ACTION_LABELS } from './game-synthesis-labels';
import { GameSynthesisSchemeDetail } from './GameSynthesisSchemeDetail';

/** 已导入方案与同角色的现有快照。 */
interface GameSynthesisPlansProps {
  /** 游戏分享中的原始顺序及导入时刻。 */
  readonly saved: SavedGameSynthesis;
  /** 当前角色的处置建议，库存未读取时为空。 */
  readonly optimization: GameSynthesisOptimization | null;
  /** 无库存时仍需按当前偏好检查游戏槽位中的留用卡。 */
  readonly preferences: SynthesisPreferences;
  /** 用实际库存为槽位选择代表图标。 */
  readonly stock: SynthesisStock | null;
  /** 可选外部受控选中索引，供缺失方案与顺序冲突弹框直达定位。 */
  readonly selectedIndex?: number;
  /** 外部受控时的索引变更回调。 */
  readonly onSelectIndex?: (index: number) => void;
  /** 递增时将焦点与视口滚动定位到右侧详情区。 */
  readonly focusToken?: number;
}

/** 展示游戏方案清单。@param props 导入记录、当前库存与可选外部定位控制。@returns 左列表与右侧选中方案详情。 */
export function GameSynthesisPlans({
  saved,
  optimization,
  preferences,
  stock,
  selectedIndex,
  onSelectIndex,
  focusToken = 0,
}: GameSynthesisPlansProps) {
  /** localIndex 供独立渲染时维护内部选中态，detailRef 用于弹框跳转定位。 */
  const [localIndex, setLocalIndex] = useState(0);
  const detailRef = useRef<HTMLDivElement>(null);
  const rawIndex = selectedIndex ?? localIndex;
  const activeIndex = rawIndex >= 0 && rawIndex < saved.schemes.length ? rawIndex : 0;
  const selectIndex = onSelectIndex ?? setLocalIndex;
  /** scheme 保留游戏原名称和槽位，advice 缺失时只显示可确定的勾选风险。 */
  const scheme = saved.schemes[activeIndex];
  const advice = optimization?.schemes[activeIndex] ?? null;
  const audit = advice?.audit ?? auditGameSynthesisScheme(scheme, null, preferences);
  /** importedAt 是本机导入时间。 */
  const importedAt = new Date(saved.importedAt).toLocaleString('zh-CN');

  /** 外部通过缺失方案或顺序冲突弹框定位时，在弹框卸载后将焦点与滚动落到右侧详情区。 */
  useEffect(() => {
    if (focusToken <= 0) return;
    detailRef.current?.focus({ preventScroll: true });
    detailRef.current?.scrollIntoView?.({ block: 'start' });
  }, [focusToken]);

  return (
    <div className="synthesis-game-view">
      <div className="synthesis-game-meta">
        <p className="synthesis-game-source">
          {saved.schemes.length} 条游戏方案 · 导入于 {importedAt}
        </p>
      </div>
      <div className="synthesis-game-layout">
        <ol className="synthesis-scheme-list" aria-label="游戏内方案顺序">
          {saved.schemes.map((entry, index) => {
            /** entryAdvice 让原清单也能直接读到处置建议与调序提示。 */
            const entryAdvice = optimization?.schemes[index];
            const action = entryAdvice?.action;
            const hasOrderHint = Boolean(entryAdvice?.orderHint);
            return (
              <li key={index}>
                <Button
                  size="auto"
                  variant="ghost"
                  active={index === activeIndex}
                  onClick={() => selectIndex(index)}
                >
                  <span className="synthesis-scheme-order">{index + 1}</span>
                  <span>
                    <b>{entry.name || '未命名方案'}</b>
                    <small className="synthesis-row-note">
                      {formatSynthesisSlots(entry.slots)}
                      {action && (
                        <span className="synthesis-list-action" data-action={action}>
                          {GAME_SCHEME_ACTION_LABELS[action]}
                        </span>
                      )}
                      {hasOrderHint && <span className="synthesis-list-order-tag">建议调序</span>}
                    </small>
                  </span>
                </Button>
              </li>
            );
          })}
        </ol>
        <div className="synthesis-detail-target" ref={detailRef} tabIndex={-1}>
          <GameSynthesisSchemeDetail
            scheme={scheme}
            audit={audit}
            advice={advice}
            stock={stock}
            preferences={preferences}
          />
        </div>
      </div>
      {!optimization && (
        <p className="synthesis-note">读取当前角色的结界卡库存后可查看优化清单。</p>
      )}
    </div>
  );
}
