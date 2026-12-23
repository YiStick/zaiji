/** @file 桌崽顶部 4 档渲染精度紧凑分段控件与性能消耗说明气泡，切换后实时零重建热生效。 */
import {
  STAGE3D_PERFORMANCE_METRICS,
  STAGE3D_QUALITY_PROFILES,
  STAGE3D_QUALITY_TIERS,
} from '@zaiji/stage3d/core';
import type { KeyboardEvent } from 'react';
import { Button, HelpTooltip } from '@zaiji/ui';
import {
  PET_RENDER_PRECISION_PROFILES,
  PET_RENDER_PRECISION_TIERS,
  type PetRenderPrecision,
} from '../model/pet-render-precision';
import '../styles/pet-render-precision.css';

/** 基于 @zaiji/stage3d/core 单一真源自动生成的 4 档渲染精度与性能占比说明。 */
const PRECISION_HELP_LINES: readonly string[] = [
  ...STAGE3D_QUALITY_TIERS.map((tier) => {
    const p = STAGE3D_QUALITY_PROFILES[tier];
    const m = STAGE3D_PERFORMANCE_METRICS[tier];
    const defaultMark = tier === 'balanced' ? ' · 默认' : '';
    return `${p.compactLabel}（${p.shortLabel}${defaultMark}）：${p.pixelBudgetText}，算力占比 ${m.performanceSharePct}%（基准 GPU ~${m.baselineGpuPct}%）。`;
  }),
  '说明：切换后立即对桌崽与图鉴预览热生效，无需重启；无互动 15 秒自动降帧，全屏游戏/锁屏自动休眠。',
];

/** PetRenderPrecisionControl 的输入与回调契约。 */
export interface PetRenderPrecisionControlProps {
  /** 当前生效的渲染精度档位。 */
  readonly value: PetRenderPrecision;
  /** 是否处于保存中或禁用态。 */
  readonly disabled?: boolean;
  /** 切换精度档位时的回调。 */
  readonly onChange: (next: PetRenderPrecision) => void;
}

/**
 * 渲染紧凑的「渲染精度：节能 / 均衡 / 超清 / 极致」分段单选组与性能说明气泡。
 * @param props 当前档位、禁用状态及切换回调。
 * @returns 渲染精度控件节点。
 */
export function PetRenderPrecisionControl({
  value,
  disabled = false,
  onChange,
}: PetRenderPrecisionControlProps) {
  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    if (disabled) return;
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const nextIndex =
      (index + delta + PET_RENDER_PRECISION_TIERS.length) % PET_RENDER_PRECISION_TIERS.length;
    onChange(PET_RENDER_PRECISION_TIERS[nextIndex]);
  }

  return (
    <div className="pet-precision-control">
      <span className="pet-precision-label">渲染精度</span>
      <div className="pet-precision-group" role="radiogroup" aria-label="桌崽渲染精度">
        {PET_RENDER_PRECISION_TIERS.map((tier, index) => {
          const profile = PET_RENDER_PRECISION_PROFILES[tier];
          const active = value === tier;
          return (
            <Button
              key={tier}
              size="xs"
              variant="ghost"
              shape="pill"
              role="radio"
              aria-checked={active}
              title={`${profile.label}（${profile.subtitle}）`}
              className={`pet-precision-option${active ? ' is-active' : ''}`}
              disabled={disabled}
              onClick={() => onChange(tier)}
              onKeyDown={(event) => handleKeyDown(event, index)}
            >
              {profile.label}
            </Button>
          );
        })}
      </div>
      <HelpTooltip
        label="查看桌崽渲染精度说明"
        title="桌崽渲染精度说明"
        lines={PRECISION_HELP_LINES}
      />
    </div>
  );
}
