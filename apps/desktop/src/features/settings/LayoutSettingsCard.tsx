/** @file 分区 3：布局设置卡片（界面密度与界面圆角直观切换）。 */
import type { DensityMode, RadiusMode } from '@zaiji/ui';
import { Card, SectionHeader, SegmentedControl } from '@zaiji/ui';
import { updateAppearanceState, useAppearanceStore } from '../../shared/stores/appearance-store';
import './settings-panel.css';

/** 界面密度 4 档通俗选项与场景说明。 */
const DENSITY_OPTIONS: readonly {
  readonly value: DensityMode;
  readonly label: string;
  readonly summary: string;
}[] = [
  { value: 'dense', label: '紧凑', summary: '间距更紧凑，同一屏可显示更多信息与列表' },
  { value: 'compact', label: '偏紧', summary: '适度收紧留白，适合笔记本屏幕与高频操作' },
  { value: 'comfortable', label: '舒适', summary: '留白与信息密度均衡，日常使用默认推荐' },
  { value: 'spacious', label: '舒展', summary: '留白更充裕，大屏长时间浏览更轻松护眼' },
];

/** 界面圆角 5 档通俗选项与视觉说明。 */
const RADIUS_OPTIONS: readonly {
  readonly value: RadiusMode;
  readonly label: string;
  readonly summary: string;
}[] = [
  { value: 'auto', label: '跟随风格', summary: '自动匹配当前外观风格的默认圆角弧度' },
  { value: 'sharp', label: '利落', summary: '微圆角线条，轮廓干脆挺括' },
  { value: 'medium', label: '适中', summary: '常规圆角弧度，兼顾清爽与柔和' },
  { value: 'soft', label: '温润', summary: '更柔和的卡片与按钮圆角，过渡自然' },
  { value: 'round', label: '圆融', summary: '大弧度饱满圆角，整体更轻快亲切' },
];

/**
 * 渲染分区 3「布局设置」：控制全局界面留白密度与卡片/按钮圆角弧度。
 * @returns 布局设置分区卡片。
 */
export function LayoutSettingsCard() {
  const appearance = useAppearanceStore();
  const activeDensity =
    DENSITY_OPTIONS.find((item) => item.value === appearance.density) ?? DENSITY_OPTIONS[2];
  const activeRadius =
    RADIUS_OPTIONS.find((item) => item.value === appearance.radius) ?? RADIUS_OPTIONS[0];

  return (
    <section
      className="panel settings-section layout-settings"
      aria-labelledby="layout-settings-title"
    >
      <SectionHeader
        id="layout-settings-title"
        title="布局设置"
        description="按屏幕大小与浏览习惯调整界面间距密度和圆角风格。"
      />

      <Card surface="recessed" className="settings-group-stack">
        <div className="settings-row-block">
          <div className="settings-row-line">
            <span className="settings-row-label">界面密度</span>
            <SegmentedControl<DensityMode>
              ariaLabel="界面密度"
              value={appearance.density}
              onChange={(density) => updateAppearanceState({ density })}
              options={DENSITY_OPTIONS.map(({ value, label }) => ({ value, label }))}
            />
          </div>
          <p className="settings-row-hint">{activeDensity.summary}</p>
        </div>

        <div className="settings-row-block">
          <div className="settings-row-line">
            <span className="settings-row-label">界面圆角</span>
            <SegmentedControl<RadiusMode>
              ariaLabel="界面圆角"
              value={appearance.radius}
              onChange={(radius) => updateAppearanceState({ radius })}
              options={RADIUS_OPTIONS.map(({ value, label }) => ({ value, label }))}
            />
          </div>
          <p className="settings-row-hint">{activeRadius.summary}</p>
        </div>
      </Card>
    </section>
  );
}
