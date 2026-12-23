/** @file 选择两次角色记录并生成按主题分组的成长回顾。 */
import { useMemo, useState } from 'react';
import { Button, Checkbox } from '@zaiji/ui';
import { splitCharacters } from '../../characters/characters';
import type { GrowthMetric } from '../model/archive-comparison';
import { compareSnapshots } from '../model/archive-comparison';
import type { ArchiveRecord } from '../model/archive-model';
import { ArchiveDialog } from './ArchiveDialog';
import { GrowthResultsView, type GrowthTopicDef } from './GrowthResultsView';

/** 支持对比的主题及其实际覆盖范围。 */
const topics: readonly GrowthTopicDef[] = [
  { name: '角色', description: '签到、风姿度和斗技积分' },
  { name: '式神', description: '当前持有的式神数量' },
  { name: '御魂', description: '御魂总数与 +15 数量' },
  { name: '资源', description: '结界卡数量' },
];

/**
 * 返回快照的可靠排序时间，读取时间无效时使用保存时间。
 * @param record 本地历史记录。
 * @returns 可排序的时间戳。
 */
function recordTime(record: ArchiveRecord): number {
  /** captured 为游戏读取时间，saved 为本地保存时间。 */
  const captured = Date.parse(record.snapshot.captured_at ?? '');
  const saved = Date.parse(record.savedAt);
  return Number.isFinite(captured) ? captured : saved;
}

/** GrowthReview 的输入与交互契约，各字段保留业务说明。 */
interface GrowthReviewProps {
  /** 当前角色名称。 */
  name: string;
  /** 同一角色的所有已保存记录。 */
  records: ArchiveRecord[];
  /** 关闭弹框的方法。 */
  close: () => void;
}

/**
 * 选择两份不同记录及主题，生成较新减较早的回顾。
 * @param props 当前角色名称、记录和关闭操作。
 * @returns 成长回顾弹框。
 */
export function GrowthReview({ name, records, close }: GrowthReviewProps) {
  /** sorted 按读取时间从新到旧缓存；recordSummaries 缓存每条记录的时间文本与式神数。 */
  const sorted = useMemo(
    () => [...records].sort((a, b) => recordTime(b) - recordTime(a)),
    [records],
  );
  const recordSummaries = useMemo(
    () =>
      new Map(
        sorted.map((record) => [
          record.id,
          {
            timeText: new Date(recordTime(record)).toLocaleString('zh-CN'),
            heroCount: record.snapshot.heroes
              ? splitCharacters(record.snapshot.heroes).heroes.length
              : null,
          },
        ]),
      ),
    [sorted],
  );
  const [selected, setSelected] = useState<string[]>(() =>
    sorted.slice(0, 2).map((record) => record.id),
  );
  /** enabled 是要展示的主题；generated 控制回顾结果是否可见。 */
  const [enabled, setEnabled] = useState<GrowthMetric['category'][]>(
    topics.map((topic) => topic.name),
  );
  const [generated, setGenerated] = useState(false);
  /** pair 按实际读取时间从早到晚排序，避免选择顺序颠倒差值。 */
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const pair = useMemo(
    () =>
      sorted
        .filter((record) => selectedSet.has(record.id))
        .sort((a, b) => recordTime(a) - recordTime(b)),
    [sorted, selectedSet],
  );
  /** metrics 保留缺失值，并只计算用户选择的主题。 */
  const metrics = useMemo(
    () =>
      pair.length === 2
        ? compareSnapshots(pair[0].snapshot, pair[1].snapshot).filter((item) =>
            enabled.includes(item.category),
          )
        : [],
    [pair, enabled],
  );
  return (
    <ArchiveDialog title={name} caption="版本对比" close={close}>
      <div className="growth-layout">
        <section className="growth-selection">
          <div className="growth-section-heading">
            <h3>挑选两份记录</h3>
            <span>{selected.length}/2</span>
          </div>
          <p>选择同一角色的两次读取，按时间先后对比。</p>
          <div className="growth-records">
            {sorted.map((record) => {
              const chosen = selectedSet.has(record.id);
              const summary = recordSummaries.get(record.id);
              return (
                <Checkbox
                  key={record.id}
                  className={`growth-record ${chosen ? 'chosen' : ''}`}
                  checked={chosen}
                  disabled={!chosen && selected.length >= 2}
                  onChange={(checked) => {
                    setGenerated(false);
                    setSelected((previous) =>
                      checked
                        ? [...previous, record.id]
                        : previous.filter((id) => id !== record.id),
                    );
                  }}
                  label={
                    <span>
                      <strong>{summary?.timeText}</strong>
                      <small>
                        式神 {summary?.heroCount ?? '未读取'} · 御魂{' '}
                        {record.snapshot.souls?.length ?? '未读取'}
                      </small>
                    </span>
                  }
                />
              );
            })}
          </div>
        </section>
        <section className="growth-content">
          <div className="section-kicker">成长回顾</div>
          <h3>{pair.length === 2 ? '两份记录已就位' : '请选择两份不同记录'}</h3>
          <p>
            {pair.length === 2
              ? `${new Date(recordTime(pair[0])).toLocaleString('zh-CN')} → ${new Date(recordTime(pair[1])).toLocaleString('zh-CN')}`
              : '至少需要两次已保存的读取记录。'}
          </p>
          <div className="growth-topics">
            {topics.map((topic) => (
              <Checkbox
                className={`growth-topic ${enabled.includes(topic.name) ? 'chosen' : ''}`}
                key={topic.name}
                checked={enabled.includes(topic.name)}
                onChange={(checked) => {
                  setGenerated(false);
                  setEnabled((previous) =>
                    checked
                      ? [...previous, topic.name]
                      : previous.filter((item) => item !== topic.name),
                  );
                }}
                label={
                  <span>
                    <strong>{topic.name}</strong>
                    <small>{topic.description}</small>
                  </span>
                }
              />
            ))}
          </div>
          <Button
            variant="primary"
            className="primary growth-generate"
            disabled={pair.length !== 2 || !enabled.length}
            onClick={() => setGenerated(true)}
          >
            生成成长回顾 →
          </Button>
          {generated && <GrowthResultsView topics={topics} enabled={enabled} metrics={metrics} />}
        </section>
      </div>
      <p className="archive-dialog-note">
        变化按较新记录减去较早记录计算；读取缺失时显示“未读取”，不推算差值。
      </p>
    </ArchiveDialog>
  );
}
