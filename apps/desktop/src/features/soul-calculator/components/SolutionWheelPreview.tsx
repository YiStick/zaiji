/** @file 单式神配装结果六号位御魂轮盘预览（左弧 1→2→3，右弧自下而上 4→5→6）。 */
import { memo, useMemo, useState } from 'react';
import type { SoulSetComposeMode, SoulWheelSlotData } from '@zaiji/game-assets';
import { SoulSlotWheel } from '@zaiji/game-assets';
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import type { SearchResult } from '../model/search-types';
import { summarizeActiveSets } from '../model/set-groups';

const soulNames: Readonly<Record<string, string>> = soulCatalog;

const MAIN_STAT_SHORT: Readonly<Record<string, string>> = {
  attackAdditionVal: '攻',
  attackAdditionRate: '攻击%',
  maxHpAdditionVal: '生',
  maxHpAdditionRate: '生命%',
  defenseAdditionVal: '防',
  defenseAdditionRate: '防御%',
  speedAdditionVal: '速度',
  critRateAdditionVal: '暴击',
  critPowerAdditionVal: '爆伤',
  debuffEnhance: '命中',
  debuffResist: '抵抗',
};

function resolveMainShort(baseAttrs: Record<string, unknown> | null | undefined): string {
  if (!baseAttrs) return '已装';
  const firstKey = Object.keys(baseAttrs)[0];
  return firstKey ? (MAIN_STAT_SHORT[firstKey] ?? '主属') : '已装';
}

function inferComposeMode(result: SearchResult): {
  readonly mode: SoulSetComposeMode;
  readonly primarySuitName?: string;
} {
  const active = summarizeActiveSets(result.pieces);
  const top = active[0];
  if (!top) return { mode: 'rainbow' };
  if (top.count >= 6) return { mode: '6-piece', primarySuitName: top.name };
  if (top.fourPieceActive) {
    const second = active[1];
    return {
      mode: second?.isBoss ? '4+boss2' : '4+2',
      primarySuitName: second ? `${top.name}+${second.name}` : top.name,
    };
  }
  if (active.length >= 3) {
    return { mode: '2+2+2', primarySuitName: active.map((s) => s.name).join('·') };
  }
  return { mode: 'rainbow', primarySuitName: top.name };
}

/** SolutionWheelPreview 组件属性。 */
export interface SolutionWheelPreviewProps {
  readonly result: SearchResult;
}

/** 渲染候选配装方案的游戏原生六号位御魂轮盘。 */
export const SolutionWheelPreview = memo(function SolutionWheelPreview({
  result,
}: SolutionWheelPreviewProps) {
  const [activeSlot, setActiveSlot] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);

  const { slots, mode, primarySuitName } = useMemo(() => {
    const slotItems: SoulWheelSlotData[] = ([1, 2, 3, 4, 5, 6] as const).map((slotNo) => {
      const piece = result.pieces[slotNo - 1];
      const suitKey = String(piece?.suitId ?? '');
      const suitName = piece?.name || soulNames[suitKey];
      return {
        slot: slotNo,
        suitName: suitName ?? undefined,
        mainStat: piece ? resolveMainShort(piece.baseAttrs) : undefined,
        level: piece?.strongLevel ?? undefined,
      };
    });
    const inferred = inferComposeMode(result);
    return { slots: slotItems, ...inferred };
  }, [result]);

  return (
    <SoulSlotWheel
      slots={slots}
      activeSlot={activeSlot}
      onSelectSlot={setActiveSlot}
      primarySuitName={primarySuitName}
      composeMode={mode}
    />
  );
});
