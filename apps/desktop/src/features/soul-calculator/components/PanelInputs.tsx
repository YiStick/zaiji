/** @file 左侧卡片 01：式神选择与精确基础面板输入，支持一键恢复官方面板。 */
import { memo, useId } from 'react';
import { Button, NumberInput } from '@zaiji/ui';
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

/** 展示式神与基础面板卡。 */
export const PanelInputs = memo(function PanelInputs({ controller }: PanelInputsProps) {
  const idPrefix = useId();
  const { base, edit, loading, edited, error, selection, restore } = controller;
  const statusText = panelStatusMessage(loading, error, edited, selection.name);

  return (
    <section className="sc-card" aria-label="式神基础面板">
      <div className="sc-card-head">
        <h2 className="sc-card-title">
          <span className="sc-card-kicker">01</span>式神与基础面板
        </h2>
        {edited && selection.name && (
          <Button size="sm" variant="secondary" onClick={restore}>
            恢复官方面板
          </Button>
        )}
      </div>
      <HeroSelectors controller={controller} />
      <p className="sc-help" role="status">
        {statusText}
      </p>
      <fieldset className="sc-base-fieldset sc-grid-4" disabled={loading}>
        <legend>基础属性</legend>
        {panelMetrics.map((item) => {
          /** 输入显示百分数，状态保留完整精度直至玩家主动修改。 */
          const key = item.key as keyof PanelStats;
          const factor = item.percent ? 100 : 1;
          const inputId = `${idPrefix}-${key}`;
          const labelText = `${item.name}${item.percent ? ' (%)' : ''}`;
          return (
            <div className="sc-field" key={key}>
              <label htmlFor={inputId}>{labelText}</label>
              <NumberInput
                id={inputId}
                ariaLabel={labelText}
                size="sm"
                min={0}
                allowArbitraryStep
                showSteppers={false}
                disabled={loading}
                value={Number((base[key] * factor).toFixed(6))}
                onChange={(next) => edit({ ...base, [key]: (next ?? 0) / factor })}
              />
            </div>
          );
        })}
      </fieldset>
    </section>
  );
});
