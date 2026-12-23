/** @file 按主题展示两次角色快照的成长指标变化表格，消费 @zaiji/ui Table 原语。 */
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '@zaiji/ui';
import type { GrowthMetric } from '../model/archive-comparison';

/** 成长对比主题定义。 */
export interface GrowthTopicDef {
  readonly name: GrowthMetric['category'];
  readonly description: string;
}

/** GrowthResultsView 的输入契约。 */
interface GrowthResultsViewProps {
  readonly topics: readonly GrowthTopicDef[];
  readonly enabled: readonly GrowthMetric['category'][];
  readonly metrics: readonly GrowthMetric[];
}

/**
 * 渲染选定主题下的成长指标对比明细表。
 * @param props 全部主题、启用主题与对比指标列表。
 * @returns 分主题对比表格区。
 */
export function GrowthResultsView({ topics, enabled, metrics }: GrowthResultsViewProps) {
  return (
    <div className="growth-results" aria-live="polite">
      <h3>这段时间的变化</h3>
      {topics
        .filter((topic) => enabled.includes(topic.name))
        .map((topic) => (
          <section key={topic.name}>
            <h4>{topic.name}</h4>
            <Table className="archive-table" scrollable={false}>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>指标</TableHeaderCell>
                  <TableHeaderCell>较早</TableHeaderCell>
                  <TableHeaderCell>较新</TableHeaderCell>
                  <TableHeaderCell>变化</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {metrics
                  .filter((item) => item.category === topic.name)
                  .map((item) => (
                    <TableRow key={item.name}>
                      <TableCell>{item.name}</TableCell>
                      <TableCell>{item.before?.toLocaleString('zh-CN') ?? '未读取'}</TableCell>
                      <TableCell>{item.after?.toLocaleString('zh-CN') ?? '未读取'}</TableCell>
                      <TableCell>
                        {item.before == null || item.after == null
                          ? '—'
                          : `${item.after - item.before > 0 ? '+' : ''}${(item.after - item.before).toLocaleString('zh-CN')}`}
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </section>
        ))}
    </div>
  );
}
