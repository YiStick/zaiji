/** @file 式神槽位高频速暴快捷输入、目标指标下限与 4 项御魂标准过滤开关。 */
import { memo } from 'react';
import { Button, Checkbox, NumberInput } from '@zaiji/ui';
import type { ShikigamiSlotConfig } from '../model/lineup-types';
import { getSlotStatBound, upsertStatBound } from '../utils/lineup-display';

/** 高频速暴与过滤开关入参。 */
interface LineupQuickStatFieldsProps {
  /** 当前式神槽位数据与更新回调。 */
  readonly slot: ShikigamiSlotConfig;
  readonly onChange: (updater: (prev: ShikigamiSlotConfig) => ShikigamiSlotConfig) => void;
}

/** 4 项御魂过滤开关声明，压缩重复 JSX 保持 2×2 网格一致。 */
const FILTER_FLAGS = [
  ['sixStarOnly', '仅六星'],
  ['maxLevelOnly', '仅+15'],
  ['unequippedOnly', '仅未装备'],
  ['excludeOccupied', '排除预设占用'],
] as const;

/**
 * 渲染速度上下限、暴击下限（附一键满暴）与目标指标下限行。
 * @param props 槽位与更新回调。
 * @returns 高频速暴与目标下限区块。
 */
export const LineupQuickStatFields = memo(function LineupQuickStatFields({
  slot,
  onChange,
}: LineupQuickStatFieldsProps) {
  const { soul } = slot;
  const speedBound = getSlotStatBound(slot, 'speed');
  const critBound = getSlotStatBound(slot, 'crit');

  return (
    <>
      <div className="lc-field-row-2">
        <div className="lc-field-label">
          <span>速度下限</span>
          <NumberInput
            size="sm"
            showSteppers={false}
            allowArbitraryStep
            className="lc-tabular"
            ariaLabel="速度下限"
            value={speedBound?.min ?? null}
            onChange={(next) =>
              onChange((prev) => ({
                ...prev,
                soul: {
                  ...prev.soul,
                  bounds: upsertStatBound(prev.soul.bounds, 'speed', next, speedBound?.max ?? null),
                },
              }))
            }
          />
        </div>
        <div className="lc-field-label">
          <span>速度上限</span>
          <NumberInput
            size="sm"
            showSteppers={false}
            allowArbitraryStep
            className="lc-tabular"
            ariaLabel="速度上限"
            value={speedBound?.max ?? null}
            onChange={(next) =>
              onChange((prev) => ({
                ...prev,
                soul: {
                  ...prev.soul,
                  bounds: upsertStatBound(prev.soul.bounds, 'speed', speedBound?.min ?? null, next),
                },
              }))
            }
          />
        </div>
      </div>

      <div className="lc-field-row-2">
        <div className="lc-field-label">
          <span>暴击下限 (%)</span>
          <div className="lc-crit-quick-row">
            <NumberInput
              size="sm"
              showSteppers={false}
              allowArbitraryStep
              className="lc-tabular"
              ariaLabel="暴击下限"
              min={0}
              max={100}
              value={critBound?.min ?? null}
              onChange={(next) =>
                onChange((prev) => ({
                  ...prev,
                  soul: {
                    ...prev.soul,
                    bounds: upsertStatBound(prev.soul.bounds, 'crit', next, critBound?.max ?? null),
                  },
                }))
              }
            />
            <Button
              size="xs"
              variant="ghost"
              className="lc-quick-btn"
              onClick={() =>
                onChange((prev) => ({
                  ...prev,
                  soul: {
                    ...prev.soul,
                    bounds: upsertStatBound(prev.soul.bounds, 'crit', 100, critBound?.max ?? null),
                  },
                }))
              }
            >
              满暴
            </Button>
          </div>
        </div>
        <div className="lc-field-label">
          <span>目标指标下限</span>
          <NumberInput
            size="sm"
            showSteppers={false}
            allowArbitraryStep
            className="lc-tabular"
            ariaLabel="目标指标下限"
            placeholder="可选门槛"
            value={soul.targetScore ?? null}
            onChange={(next) =>
              onChange((prev) => ({
                ...prev,
                soul: { ...prev.soul, targetScore: next },
              }))
            }
          />
        </div>
      </div>
    </>
  );
});

/**
 * 渲染 2×2 网格的 4 项御魂标准筛选开关（仅六星/仅+15/仅未装备/排除预设占用）。
 * @param props 槽位与更新回调。
 * @returns 4 项过滤开关网格。
 */
export const LineupSoulFilterFlags = memo(function LineupSoulFilterFlags({
  slot,
  onChange,
}: LineupQuickStatFieldsProps) {
  return (
    <div className="lc-check-grid" role="group" aria-label="御魂筛选开关">
      {FILTER_FLAGS.map(([key, label]) => (
        <Checkbox
          key={key}
          className="lc-check-label"
          checked={Boolean(slot.soul[key])}
          label={label}
          onChange={(checked) =>
            onChange((prev) => ({
              ...prev,
              soul: { ...prev.soul, [key]: checked },
            }))
          }
        />
      ))}
    </div>
  );
});
