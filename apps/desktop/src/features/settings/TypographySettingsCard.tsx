/** @file 分区 4：字体设置卡片（5 档 SIL OFL 1.1 开源字体风格 + 12px–20px 具体像素字号滑块与实时预览）。 */
import type { FontStyleMode } from '@zaiji/ui';
import {
  Badge,
  Button,
  Card,
  FONT_SIZE_PX_MAX,
  FONT_SIZE_PX_MIN,
  FONT_SIZE_PX_PRESETS,
  FONT_STYLE_MODES,
  SectionHeader,
  SegmentedControl,
  Slider,
} from '@zaiji/ui';
import {
  selectFontSizePx,
  selectFontStyle,
  useAppearanceStore,
} from '../../shared/stores/appearance-store';
import './settings-panel.css';

/**
 * 渲染分区 4「字体设置」：5 档开源字体风格切换、12px–20px 快捷像素胶囊 + 滑块微调与实时预览。
 * @returns 字体设置分区卡片。
 */
export function TypographySettingsCard() {
  const appearance = useAppearanceStore();
  const activeStyleMeta =
    FONT_STYLE_MODES.find((item) => item.id === appearance.fontStyle) ?? FONT_STYLE_MODES[0];

  return (
    <section
      className="panel settings-section typography-settings"
      aria-labelledby="typography-settings-title"
    >
      <SectionHeader
        id="typography-settings-title"
        title="字体设置"
        description="选择全局字体风格并按具体像素（12px–20px）精细调节正文字号，三窗口实时同步。"
      />

      <div className="settings-group-stack">
        <Card surface="recessed" className="settings-group-stack">
          <div className="settings-row-block">
            <div className="settings-row-line">
              <span className="settings-row-label">字体种类</span>
              <SegmentedControl<FontStyleMode>
                ariaLabel="字体种类"
                value={appearance.fontStyle}
                onChange={selectFontStyle}
                options={FONT_STYLE_MODES.map((item) => ({ value: item.id, label: item.name }))}
              />
            </div>
            <p className="settings-row-hint">{activeStyleMeta.summary}</p>
          </div>

          <div className="settings-row-block">
            <div className="settings-row-line">
              <span className="settings-row-label">正文字号</span>
              <div className="settings-size-pills" role="group" aria-label="正文字号快捷像素">
                {FONT_SIZE_PX_PRESETS.map((px) => {
                  const active = appearance.fontSizePx === px;
                  return (
                    <Button
                      key={px}
                      size="sm"
                      variant={active ? 'primary' : 'secondary'}
                      aria-pressed={active}
                      onClick={() => selectFontSizePx(px)}
                    >
                      {px}px
                    </Button>
                  );
                })}
              </div>
              <div className="settings-font-slider-wrap">
                <Slider
                  ariaLabel="正文字号滑块"
                  min={FONT_SIZE_PX_MIN}
                  max={FONT_SIZE_PX_MAX}
                  step={1}
                  unit="px"
                  value={appearance.fontSizePx}
                  onChange={selectFontSizePx}
                />
              </div>
            </div>
            <p className="settings-row-hint">
              支持 {FONT_SIZE_PX_MIN}px–{FONT_SIZE_PX_MAX}px 逐像素调节，默认标准为 14px。
            </p>
          </div>
        </Card>

        <Card surface="recessed" className="settings-font-preview">
          <span
            className="settings-font-preview-sample"
            style={{ fontSize: `${appearance.fontSizePx}px` }}
          >
            当前字号实时预览：晴明庭院日常清单与御魂属性{' '}
            <span className="z-num">158.42 / 285%</span> · SP / SSR / 素材
          </span>
          <Badge tone="neutral">
            {activeStyleMeta.name} · {appearance.fontSizePx}px
          </Badge>
        </Card>
      </div>
    </section>
  );
}
