/** @file 阴阳师/英杰槽位的契灵、主角速度基准、绮彩偏好与推荐术印子表单。 */
import { memo } from 'react';
import { Button, Checkbox, NumberInput } from '@zaiji/ui';
import type { OnmyojiSlotConfig } from '../model/lineup-types';
import { resolveHunlingDisplay } from '../utils/lineup-display';
import { CONTRACT_SPIRIT_MAP } from '../utils/lineup-display-data';

/** 契灵与术印配置区块入参。 */
interface LineupOnmyojiHunlingFieldsProps {
  /** 当前阴阳师/英杰槽位数据。 */
  readonly onmyoji: OnmyojiSlotConfig;
  /** 更新阴阳师槽位配置的回调。 */
  readonly onChange: (updater: (prev: OnmyojiSlotConfig) => OnmyojiSlotConfig) => void;
  /** 打开契灵资产网格选择器的回调。 */
  readonly onPickHunling: () => void;
}

/** 常用推荐术印编号列表。 */
const COMMON_MARKS = [8, 5, 3, 11, 15, 20, 27, 35, 34, 42, 43] as const;

/**
 * 渲染阴阳师槽位的契灵选择、速度基准、绮彩外观开关与推荐术印多选区。
 * @param props 阴阳师状态、更新回调及契灵选择触发器。
 * @returns 契灵与术印配置区块。
 */
export const LineupOnmyojiHunlingFields = memo(function LineupOnmyojiHunlingFields({
  onmyoji,
  onChange,
  onPickHunling,
}: LineupOnmyojiHunlingFieldsProps) {
  const hunling = resolveHunlingDisplay(onmyoji.hunlingId, onmyoji.hunlingShiny);

  /** 切换单枚推荐术印，最多保留三项。 */
  const toggleMark = (markId: number): void =>
    onChange((prev) => {
      if (prev.hunlingMarks.includes(markId)) {
        return { ...prev, hunlingMarks: prev.hunlingMarks.filter((id) => id !== markId) };
      }
      return prev.hunlingMarks.length >= 3
        ? prev
        : { ...prev, hunlingMarks: [...prev.hunlingMarks, markId] };
    });

  return (
    <div className="lc-field-group">
      <div className="lc-field-group-title">
        <span>契灵与推荐术印</span>
        <span className="lc-tag lc-tag--native">游戏原生支持</span>
      </div>
      <div className="lc-subhero-row">
        <span>
          当前契灵：<strong>{hunling.name}</strong>
        </span>
        <div className="lc-lib-actions">
          <Button
            size="xs"
            variant="secondary"
            className="lc-btn lc-btn--sm"
            onClick={onPickHunling}
          >
            选择契灵
          </Button>
          {onmyoji.hunlingId !== null && (
            <Button
              size="xs"
              variant="ghost"
              className="lc-btn lc-btn--sm lc-btn--ghost"
              onClick={() => onChange((prev) => ({ ...prev, hunlingId: null, hunlingMarks: [] }))}
            >
              清除
            </Button>
          )}
        </div>
      </div>
      <div className="lc-field-row-2">
        <div className="lc-field-label">
          <span>主角速度基准</span>
          <NumberInput
            size="sm"
            showSteppers={false}
            precision={0}
            ariaLabel="主角速度基准"
            className="lc-tabular"
            value={onmyoji.speed}
            onChange={(next) => onChange((prev) => ({ ...prev, speed: next ?? 128 }))}
          />
        </div>
        <Checkbox
          className="lc-check-label"
          checked={onmyoji.hunlingShiny}
          label="绮彩外观偏好"
          onChange={(checked) => onChange((prev) => ({ ...prev, hunlingShiny: checked }))}
        />
      </div>
      {hunling.desc && <div className="lc-panel-sub">{hunling.desc}</div>}
      <div className="lc-pill-row">
        {COMMON_MARKS.map((markId) => (
          <Button
            key={markId}
            size="xs"
            variant="ghost"
            active={onmyoji.hunlingMarks.includes(markId)}
            className={`lc-pill-toggle${onmyoji.hunlingMarks.includes(markId) ? ' is-active' : ''}`}
            onClick={() => toggleMark(markId)}
          >
            {CONTRACT_SPIRIT_MAP[String(markId)]?.name ?? `术印#${markId}`}
          </Button>
        ))}
      </div>
    </div>
  );
});
