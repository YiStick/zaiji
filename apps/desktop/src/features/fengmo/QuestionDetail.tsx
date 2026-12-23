/** @file 展示客户端题干、各组选项及其可复制的答案。 */
import { Badge, CopyButton, EmptyState, SectionHeader } from '@zaiji/ui';
import type { QuestionMatch } from './search-questions';

/** QuestionDetail 的输入与交互契约，各字段保留业务说明。 */
interface QuestionDetailProps {
  /** 当前选中的有效结果。 */ match: QuestionMatch | null;
}

/** 展示当前题目，同题多组选项时提示按游戏选项核对。
 * @param props 用户选择的题目及匹配依据。
 * @returns 题目详情，或无结果时的提示。
 */
export function QuestionDetail({ match }: QuestionDetailProps) {
  /** 主选项组提供单组选项题目的答案及原始顺序。 */
  const primary = match?.entry.variants[0];
  /** 多组选项的题干需要逐组核对答案。 */
  const hasVariants = (match?.entry.variants.length ?? 0) > 1;
  return (
    <aside className="panel quiz-detail" aria-label="答案核对">
      <SectionHeader title="答案核对" actions={match && <Badge tone="brand">{match.kind}</Badge>} />
      {match && primary ? (
        <>
          <span className="quiz-field-label">题目</span>
          <h3>{match.entry.question}</h3>
          <div className="quiz-answer">
            <span className="quiz-field-label">客户端题表答案</span>
            {hasVariants ? (
              <>
                <p>展开与游戏一致的选项组。</p>
                {match.entry.variants.map((variant) => (
                  <details
                    className="quiz-options"
                    key={variant.id}
                    name={match.entry.id}
                    open={match.answerVariant?.id === variant.id}
                  >
                    <summary>{variant.options.join(' / ')}</summary>
                    <span className="copy-value">
                      <b className="z-num">{variant.answer}</b>
                      <CopyButton
                        value={variant.answer}
                        label="复制答案"
                        size="xs"
                        variant="ghost"
                      />
                    </span>
                  </details>
                ))}
              </>
            ) : (
              <span className="copy-value">
                <b className="z-num">{primary.answer}</b>
                <CopyButton value={primary.answer} label="复制答案" size="xs" variant="ghost" />
              </span>
            )}
          </div>
          {!hasVariants && (
            <details className="quiz-options">
              <summary>查看客户端原始选项</summary>
              <p>游戏内选项可能重新排列，请按文字核对。</p>
              <ol>
                {primary.options.map((option, index) => (
                  <li key={index} className={index === primary.correctIndex ? 'is-correct' : ''}>
                    {option}
                    {index === primary.correctIndex && <small>题表正确选项</small>}
                  </li>
                ))}
              </ol>
            </details>
          )}
          {match.kind === '近似匹配' && <p>请核对游戏中的完整题干与选项。</p>}
        </>
      ) : (
        <EmptyState
          icon="book-open"
          title="暂无可核对的题目"
          description="试试更短的关键词，或切换检索方式。"
        />
      )}
    </aside>
  );
}
