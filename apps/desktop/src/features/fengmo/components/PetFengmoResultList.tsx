/** @file 逢魔透明悬浮小窗的极简结果列表：整张卡片可点击一键复制答案，顶部高亮答案、下方 2 行截断题干。 */
import { Button } from '@zaiji/ui';
import type { QuestionMatch } from '../search';
import '../styles/pet-fengmo-results.css';

/** 结果列表的展示与复制契约。 */
interface PetFengmoResultListProps {
  /** 已经过截断的当前展示结果集。 */
  readonly visible: readonly QuestionMatch[];
  /** 最近一次复制成功的题目标识，用于短暂展示「已复制」状态。 */
  readonly copiedId: string;
  /** 触发一键复制答案。 */
  readonly onCopy: (id: string, answer: string) => void;
}

/** 提取一条匹配结果用于展示和一键复制的答案文本。@param match 匹配记录。@returns 唯一去重答案。 */
function answerSummary(match: QuestionMatch): string {
  if (match.answerVariant) return match.answerVariant.answer;
  const answers = [...new Set(match.entry.variants.map((variant) => variant.answer))];
  return answers.join(' / ');
}

/**
 * 渲染极简紧凑的查题结果卡片列表，整张卡片点击即复制答案。
 * @param props 匹配结果、复制状态与复制回调。
 * @returns 可滚动结果列表。
 */
export function PetFengmoResultList({ visible, copiedId, onCopy }: PetFengmoResultListProps) {
  return (
    <ul className="pet-fengmo-list" aria-label="逢魔匹配结果">
      {visible.map((match) => {
        /** answer 聚合本条最优或唯一答案，copied 控制「已复制」视觉状态。 */
        const answer = answerSummary(match);
        const copied = copiedId === match.entry.id;
        return (
          <li key={match.entry.id}>
            <Button
              size="auto"
              variant="ghost"
              className={`pet-fengmo-card${copied ? ' is-copied' : ''}`}
              aria-label={`复制答案：${answer}`}
              onClick={() => onCopy(match.entry.id, answer)}
            >
              <span className="pet-fengmo-card-top">
                <strong className="pet-fengmo-answer">{answer}</strong>
                <span className={`pet-fengmo-copy-badge${copied ? ' is-copied' : ''}`}>
                  {copied ? '已复制' : '复制'}
                </span>
              </span>
              <span className="pet-fengmo-question">{match.entry.question}</span>
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
