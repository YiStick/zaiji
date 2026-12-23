/** @file 显示推荐步骤在已导入游戏方案中的对应位置与调整建议。 */
import type { GameSynthesisScheme } from '../model/game-synthesis-code';
import type { GameStepAdvice } from '../model/game-synthesis-optimization';
import { formatSynthesisSlots } from './game-synthesis-labels';

/** 现存的游戏方案及对库存排单的核对。 */
export interface SynthesisGameMatches {
  /** 原始导入清单。 */
  readonly schemes: readonly GameSynthesisScheme[];
  /** 每一步的游戏方案引用及必要的调整。 */
  readonly steps: readonly GameStepAdvice[];
}

/** 展示当前步骤对应的游戏内方案。@param props 核对结果与步骤索引。@returns 沿用、调整或新建提示。 */
export function SynthesisGameReference({
  game,
  index,
}: {
  /** 已导入的方案及核对结果。 */
  readonly game: SynthesisGameMatches;
  /** 当前推荐步骤索引（从零开始）。 */
  readonly index: number;
}) {
  /** advice 描述该步是否沿用一个游戏方案，并给出建议槽位。 */
  const advice = game.steps[index];
  const sourceIndex = advice?.sourceIndex;
  if (sourceIndex == null) return <>需新建游戏方案</>;
  /** source 是对应的游戏原方案。 */
  const source = game.schemes[sourceIndex];
  return (
    <>
      <span>
        {advice.targetSlots ? '改第' : '第'} {sourceIndex + 1} 条 · {source.name || '未命名方案'}
      </span>
      {advice.targetSlots && (
        <small className="synthesis-row-note">
          配置 {formatSynthesisSlots(advice.targetSlots)}
        </small>
      )}
    </>
  );
}
