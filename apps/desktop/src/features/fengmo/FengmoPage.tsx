/** @file 工具箱中的逢魔答题查询页，提供内置题库的离线检索与答案核对。 */
import { useMemo, useState } from 'react';
import {
  Badge,
  Button,
  EmptyState,
  Input,
  ListPagination,
  RadioGroup,
  SectionHeader,
} from '@zaiji/ui';
import { PageFrame } from '../../shared/components/PageFrame';
import { pageDefinitions } from '../../shared/page-definitions';
import { paginationRange } from '../../shared/pagination';
import { FengmoMiniPreviewDrawer } from './components/FengmoMiniPreviewDrawer';
import './fengmo.css';
import './styles/fengmo-20.css';
import { builtinQuestions } from './question-bank';
import { QuestionDetail } from './QuestionDetail';
import type { SearchField } from './search-questions';
import { searchQuestions } from './search-questions';

/** 卡片分页支持的数量档位与默认值。 */
const CARD_PAGE_SIZES = [8, 9, 12] as const;
type CardPageSize = (typeof CARD_PAGE_SIZES)[number];
const DEFAULT_CARD_PAGE_SIZE: CardPageSize = 12;

/** 检索方式单选项。 */
const SEARCH_MODE_OPTIONS = [
  { value: 'question', label: '搜问题' },
  { value: 'answer', label: '搜答案' },
] as const;

/** 客户端各组选项中的唯一答案数，供题库统计使用。 */
const answerCount = new Set(
  builtinQuestions.flatMap((entry) => entry.variants.map((variant) => variant.answer)),
).size;

/** 提供题目与答案两种检索方式；题库随应用打包，查询不请求网络。
 * @returns 本地题库查询界面。
 */
export function FengmoPage() {
  /** 关键词和模式变化时回到第一页，避免保留无效分页。 */
  const [query, setQuery] = useState('');
  const [field, setField] = useState<SearchField>('question');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState<CardPageSize>(DEFAULT_CARD_PAGE_SIZE);
  /** selectedId 指向用户选中的结果；筛选后不存在时使用当前页第一条。 */
  const [selectedId, setSelectedId] = useState('');
  const [miniPreviewOpen, setMiniPreviewOpen] = useState(false);
  const matches = useMemo(() => searchQuestions(builtinQuestions, query, field), [query, field]);
  const { current } = paginationRange(matches.length, size, page);
  const visible = matches.slice(current * size, (current + 1) * size);
  const active = visible.find((match) => match.entry.id === selectedId) ?? visible[0] ?? null;
  return (
    <PageFrame
      page={pageDefinitions['fengmo']}
      className="quiz-page"
      skeleton="utility"
      headerVariant="integrated"
      actions={
        <Button size="sm" variant="secondary" onClick={() => setMiniPreviewOpen(true)}>
          悬浮微窗预览
        </Button>
      }
    >
      <section className="panel quiz-search" aria-label="题库检索">
        <SectionHeader
          title="查找题目与答案"
          description="收录游戏客户端逢魔题表中的题目与答案。"
          actions={
            <div className="quiz-counts">
              <span>
                <strong>{builtinQuestions.length}</strong> 道题目
              </span>
              <span>
                <strong>{answerCount}</strong> 个答案
              </span>
            </div>
          }
        />
        <div className="quiz-search-row">
          <RadioGroup<SearchField>
            className="quiz-modes"
            ariaLabel="检索方式"
            value={field}
            options={SEARCH_MODE_OPTIONS}
            onChange={(next) => {
              setField(next);
              setPage(0);
              setSelectedId('');
            }}
          />
          <label className="quiz-keyword">
            <span className="quiz-sr-only">
              {field === 'question' ? '问题关键词' : '答案关键词'}
            </span>
            <Input
              controlSize="lg"
              type="search"
              value={query}
              placeholder={
                field === 'question'
                  ? '输入题目关键词，例如：阿修罗 理性'
                  : '输入答案关键词，例如：炼狱之门'
              }
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(0);
                setSelectedId('');
              }}
            />
          </label>
          <Button
            size="sm"
            variant="secondary"
            disabled={!query}
            onClick={() => {
              setQuery('');
              setPage(0);
              setSelectedId('');
            }}
          >
            清空搜索
          </Button>
        </div>
      </section>
      <div className="quiz-content">
        <section className="panel quiz-results" aria-label="题目结果">
          <SectionHeader
            title="题库内容"
            actions={
              <span role="status" aria-live="polite">
                {query.trim() ? `找到 ${matches.length} 条结果` : `全部 ${matches.length} 道题目`}
              </span>
            }
          />
          {visible.length ? (
            <ul className="quiz-result-list">
              {visible.map((match) => (
                <li key={match.entry.id}>
                  <Button
                    size="auto"
                    variant="ghost"
                    className={`quiz-result${active?.entry.id === match.entry.id ? ' is-active' : ''}`}
                    active={active?.entry.id === match.entry.id}
                    aria-label={`查看题目：${match.entry.question}`}
                    onClick={() => setSelectedId(match.entry.id)}
                  >
                    <span className="quiz-result-title">{match.entry.question}</span>
                    <span className="quiz-result-answer">
                      {match.answerVariant?.answer ??
                        (match.entry.variants.length > 1
                          ? `${match.entry.variants.length} 组选项`
                          : match.entry.variants[0].answer)}
                    </span>
                    <Badge tone="neutral">{match.kind}</Badge>
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon="search"
              title="没有找到匹配题目"
              description="试试更短的关键词，或切换“搜问题 / 搜答案”。"
            />
          )}
          <ListPagination
            total={matches.length}
            page={current + 1}
            pageSize={size}
            hideOnSinglePage
            pageSizeOptions={CARD_PAGE_SIZES}
            onPageChange={(next) => {
              setPage(next - 1);
              setSelectedId('');
            }}
            onPageSizeChange={(next) => {
              const valid = CARD_PAGE_SIZES.find((item) => item === next);
              if (valid != null) {
                setSize(valid);
                setPage(0);
                setSelectedId('');
              }
            }}
          />
        </section>
        <QuestionDetail key={active?.entry.id} match={active} />
      </div>
      <FengmoMiniPreviewDrawer open={miniPreviewOpen} onClose={() => setMiniPreviewOpen(false)} />
    </PageFrame>
  );
}
