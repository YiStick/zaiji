/** @file 顶部通栏卡片 01：式神横向选择条与单行八项基础面板 BaseStatStrip，支持一键恢复官方面板。 */
import { memo, useMemo } from 'react';
import { BaseStatStrip, type BaseStatStripItem } from '@zaiji/game-assets';
import { Button } from '@zaiji/ui';
import type { useHeroPanel } from '../hooks/useHeroPanel';
import { panelMetrics } from '../model/config';
import type { PanelStats } from '../model/panel';
import { HeroSelectors } from './HeroSelectors';

/** 面板表单使用单一形态控制器，避免选择与实际数值分离。 */
interface PanelInputsProps {
  /** 加载、形态及手动输入操作。 */
  readonly controller: ReturnType<typeof useHeroPanel>;
}

/** 构造面板状态说明，避免嵌套三元表达式。 */
function panelStatusMessage(
  loading: boolean,
  error: string,
  edited: boolean,
  heroName: string,
): string {
  if (loading) return '正在加载离线逐级属性…';
  if (error) return error;
  if (edited) return '已手动调整裸面板；切换式神形态或点击恢复将载入官方数据。';
  if (heroName) return '官方逐星逐级裸面板（未穿御魂）；所有数值保留游戏精确小数。';
  return '请输入式神不穿御魂时的基础面板。';
}

/** 展示顶部全宽式神与单行基础面板卡。 */
export const PanelInputs = memo(function PanelInputs({ controller }: PanelInputsProps) {
  const { base, edit, loading, edited, error, selection, source, restore } = controller;
  const statusText = panelStatusMessage(loading, error, edited, selection.name);
  const sourceNote =
    source === 'owned'
      ? '已自动采用当前角色该式神的最高星级与等级。'
      : source === 'fallback'
        ? '当前角色未读取到该式神实例，默认采用六星 40 级官方面板。'
        : '';

  const statItems = useMemo<BaseStatStripItem[]>(
    () =>
      panelMetrics.map((item) => {
        const key = item.key as keyof PanelStats;
        return {
          key,
          label: item.name,
          value: base[key],
          percent: item.percent,
        };
      }),
    [base],
  );

  return (
    <section className="sc-card sc-panel-band" aria-label="式神基础面板">
      <div className="sc-card-head sc-panel-band-head">
        <h2 className="sc-card-title">
          <span className="sc-card-kicker">01</span>式神与基础面板
        </h2>
        <div className="sc-panel-band-meta">
          <span className="sc-help sc-panel-status" role="status">
            {statusText}
          </span>
          {sourceNote && <span className="sc-help sc-panel-source">{sourceNote}</span>}
          {edited && selection.name && (
            <Button size="xs" variant="secondary" onClick={restore}>
              恢复官方面板
            </Button>
          )}
        </div>
      </div>

      <HeroSelectors controller={controller} />

      <BaseStatStrip
        items={statItems}
        disabled={loading}
        onChange={(key, nextValue) => edit({ ...base, [key as keyof PanelStats]: nextValue })}
      />
    </section>
  );
});
