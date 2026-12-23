/** @file 展示规则复核结果并复制人工核对清单，明确不执行任何游戏内修改。 */
import { useMemo, useState } from 'react';
import { Button, Checkbox, Dialog } from '@zaiji/ui';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { discardGameStateNotes } from '../model/game-state-notes';
import { reviewRuleBatch, type RuleEvaluationRow } from '../model/rule-preset-engine';
import { SOUL_ATTR_LABELS, type SoulRulePreset } from '../model/rule-preset-types';

/** DiscardBatchDialog 的输入与关闭契约。 */
interface DiscardBatchDialogProps {
  readonly snapshot: AccountSnapshot;
  readonly rows: readonly RuleEvaluationRow[];
  readonly selected: readonly string[];
  readonly preset: SoulRulePreset;
  readonly onClose: () => void;
}

/**
 * 展示所选批次的规则复核结论与明细，确认人工核对后支持复制清单。
 * @param props 绑定快照、分析条目、选中列表与生效规则方案。
 * @returns 人工复核模态弹框。
 */
export function DiscardBatchDialog({
  snapshot,
  rows,
  selected,
  preset,
  onClose,
}: DiscardBatchDialogProps) {
  const [checked, setChecked] = useState(false);
  const [feedback, setFeedback] = useState('');
  const review = useMemo(
    () => reviewRuleBatch(snapshot, rows, selected, preset),
    [snapshot, rows, selected, preset],
  );
  const rowsByUid = useMemo(() => new Map(rows.map((row) => [row.uid, row])), [rows]);

  /** 复制人工核对清单到剪贴板，绝不触碰游戏进程。@returns 复制任务。 */
  async function copyReport(): Promise<void> {
    if (!checked || !review.ready) return;
    try {
      const report = {
        status: '用户筛选清单，需在游戏内手动处理',
        role: { name: snapshot.name, id: snapshot.short_id, server: snapshot.server_id },
        capturedAt: snapshot.captured_at ?? '未知',
        presetName: preset.name,
        gameStatePolicy: '仅排除方案中；锁定、装备、收藏、已弃置为只读提示，不修改游戏状态',
        gameStates: selected.map((uid) => ({
          uid,
          notes: discardGameStateNotes(rowsByUid.get(uid)!.soul),
        })),
        review,
        pieces: selected.map((uid) => rowsByUid.get(uid)),
      };
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      setFeedback('已复制复核清单，请在游戏内核对后手动弃置。');
    } catch {
      setFeedback('复制失败，请检查剪贴板权限后重试。');
    }
  }

  return (
    <Dialog
      open
      title={`整批复核 · ${selected.length} 件 +15 御魂`}
      closeLabel="关闭"
      onClose={onClose}
      footer={
        <Button
          size="sm"
          variant="primary"
          className="primary"
          disabled={!checked || !review.ready}
          onClick={() => void copyReport()}
        >
          复制复核清单
        </Button>
      }
    >
      <p>
        角色：{snapshot.name ?? '未识别'} · 读取于 {snapshot.captured_at ?? '未知时间'}
      </p>
      <p>
        {review.ready
          ? '本批通过快照、方案占用与规则复核，可继续人工核对。'
          : '本批尚未通过复核，请调整批次或重新读取角色。'}
      </p>
      <p>
        采用方案：{preset.name} · 已原样保留 {review.preservedPresets} 个游戏预设。
      </p>
      {review.reasons.length > 0 && (
        <ul>
          {review.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
      <p className="discard-help">
        请根据清单中的御魂套装、位置和属性，在游戏内逐件核对后手动弃置。锁定、装备和收藏状态仅作提示，本工具不会解锁、卸下或弃置御魂。
      </p>
      <Checkbox
        className="discard-check"
        checked={checked}
        onChange={setChecked}
        label="我已核对所选御魂的特殊式神、献祭和压属性用途"
      />
      <ul className="discard-batch-pieces" aria-label="本批御魂列表">
        {selected.map((uid) => {
          const item = rowsByUid.get(uid);
          if (!item) return null;
          const mainLabel = item.mainAttr
            ? (SOUL_ATTR_LABELS[item.mainAttr] ?? item.mainAttr)
            : '未知主属性';
          return (
            <li key={uid} className="discard-help">
              第{item.order}件 {item.setName} {item.position ?? '?'}号位 · {mainLabel}
              {item.innateAttr && (
                <span className="discard-batch-innate">固有 {item.innateAttr.text}</span>
              )}{' '}
              · 有效强化 {item.effectiveUpgrades ?? 0}/{item.maxPossibleUpgrades ?? 5} 次（
              {item.failReason ?? '待复核'}）
            </li>
          );
        })}
      </ul>
      {feedback && <p role="status">{feedback}</p>}
    </Dialog>
  );
}
