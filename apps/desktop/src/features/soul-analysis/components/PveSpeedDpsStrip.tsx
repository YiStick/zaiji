/** @file 渲染「速度输出（默认标杆：雪御前）」8 项满暴高速攻×暴伤横向看板条。 */
import { memo } from 'react';
import { ShikigamiAvatar } from '@zaiji/game-assets';
import { Button } from '@zaiji/ui';
import { shikigamiCatalog } from '../../../shared/catalog/shikigami-catalog';
import { formatDisplayNumber } from '../../../shared/number-format';
import type { PveSpeedDpsResult } from '../model/pve-speed-dps';
import { CompactSuitBadge } from './CompactSuitBadge';
import type { PveInspectPayload } from './pve-display-format';
import {
  formatPveMetricValue,
  formatPvePanelBrief,
  getPveTierMeta,
  resolvePveFocusKeys,
} from './pve-display-format';

/** 速度输出看板条入参。 */
export interface PveSpeedDpsStripProps {
  /** 速度输出求解结果，尚未计算时为空。 */
  readonly data: PveSpeedDpsResult | null;
  /** 数字展示小数位。 */
  readonly digits?: number;
  /** 点击「查看御魂」或「去提升」回调。 */
  readonly onInspect: (payload: PveInspectPayload) => void;
}

/**
 * 展示雪御前 8 项满暴高速攻×暴伤预设（含针歌>185/155、片歌>162/152/135、狂歌>158、隐歌>152、海歌>135）。
 * @param props 速度输出结果与交互回调。
 * @returns 速度输出区块。
 */
export const PveSpeedDpsStrip = memo(function PveSpeedDpsStrip({
  data,
  digits = 2,
  onInspect,
}: PveSpeedDpsStripProps) {
  if (!data) return null;
  const avatar = shikigamiCatalog[data.heroId]?.avatar ?? null;

  return (
    <section className="sa-panel pve-stack" aria-label="速度输出（雪御前）">
      <div className="sa-toolbar-row">
        <div className="pve-hero-identity">
          <ShikigamiAvatar src={avatar} name={data.heroName} className="pve-avatar-sm" />
          <div>
            <h3>速度输出（{data.heroName} · 满暴攻×暴伤）</h3>
            <p className="sa-muted sa-num">
              六星 40 级裸面板：攻 {Math.round(data.basePanel.attack)} · 速{' '}
              {formatDisplayNumber(data.basePanel.speed, 1)} · 暴{' '}
              {formatDisplayNumber(data.basePanel.crit * 100, 0)}% · 爆{' '}
              {formatDisplayNumber(data.basePanel.critDamage * 100, 0)}%（速度口径为式神最终总速度）
            </p>
          </div>
        </div>
        <span className="sa-muted sa-num">共 {data.items.length} 项高速预设</span>
      </div>

      <div className="pve-speed-grid">
        {data.items.map(({ preset, result }) => {
          const meta = getPveTierMeta(result.tier);
          const valueText =
            result.tier === 'empty'
              ? '无解'
              : formatPveMetricValue(result.value, result.metric, result.panelMode, digits);
          const speedText =
            result.tier === 'empty'
              ? `需总速 > ${preset.minSpeedExclusive}`
              : `总速 ${formatDisplayNumber(result.totalPanel.speed, 2)}`;
          const openDrawer = (mode: 'view' | 'upgrade') => {
            onInspect({
              targetId: `speed-dps-${preset.id}`,
              title: `${data.heroName} · ${preset.label}`,
              metricSummary: `${valueText}（${speedText}）`,
              statusText: meta.label,
              statusTone: meta.tone,
              note: preset.note,
              pieces: result.pieces,
              focusSuitId: preset.fourSuitId,
              focusKeys: resolvePveFocusKeys('attackCritDamage', true, true),
              targetMode: 'spd_atk_crit',
              mode,
            });
          };

          return (
            <article key={preset.id} className={`sa-subcard pve-cell--${result.tier}`}>
              <div className="pve-cell-top">
                <CompactSuitBadge
                  suitId={preset.fourSuitId}
                  suitName={preset.label}
                  bold
                  className="pve-speed-card-title"
                />
                <span className={meta.stampClass}>{meta.label}</span>
              </div>
              <div className="pve-cell-val">{valueText}</div>
              <div className="pve-cell-sub">{speedText}</div>
              <div className="pve-cell-sub">{formatPvePanelBrief(result, 1)}</div>
              <div className="pve-mini-actions">
                <Button
                  size="xs"
                  variant="ghost"
                  className="pve-mini-btn"
                  disabled={result.pieces.length === 0}
                  onClick={() => openDrawer('view')}
                >
                  查看御魂
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  className="pve-mini-btn"
                  onClick={() => openDrawer('upgrade')}
                >
                  去提升
                </Button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
});
