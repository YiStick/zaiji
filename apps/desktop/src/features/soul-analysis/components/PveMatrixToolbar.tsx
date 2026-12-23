/** @file 渲染 PVE 输出矩阵顶部工具栏：6 标杆式神切换、满暴/超星/有效固有/列展开与达标毕业线调整。 */
import { ShikigamiAvatar } from '@zaiji/game-assets';
import { Button, Checkbox, Input } from '@zaiji/ui';
import { shikigamiCatalog } from '../../../shared/catalog/shikigami-catalog';
import { findBenchmarkHero, pveBenchmarkHeroes } from '../model/pve-output-presets';
import type { PveMatrixOptions } from '../model/pve-types';

/** 输出矩阵工具栏入参。 */
export interface PveMatrixToolbarProps {
  /** 当前矩阵求解选项。 */
  readonly options: PveMatrixOptions;
  /** 修改选项后的回调（可触发缓存恢复或重算）。 */
  readonly onChange: (next: PveMatrixOptions) => void;
}

/** 将输入框字符串安全解析为正数或空值。@param raw 输入值。@param isPercent 是否百分比输入。@returns 数值或空。 */
function parseThresholdInput(raw: string, isPercent: boolean): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) return null;
  return isPercent ? num / 100 : num;
}

/**
 * 展示 6 位标杆输出式神选择器、约束开关与可自定义达标/毕业线。
 * @param props 矩阵选项与变更回调。
 * @returns 输出矩阵工具栏。
 */
export function PveMatrixToolbar({ options, onChange }: PveMatrixToolbarProps) {
  const activeHero = findBenchmarkHero(options.heroId);
  const canCrit = activeHero ? activeHero.canCrit : true;
  const isPercentMetric = activeHero?.metric === 'critDamage';
  const defaultQualified = activeHero?.qualifiedLine ?? 28000;
  const defaultGraduated = activeHero?.graduatedLine ?? 30000;
  const shownQualified = options.qualifiedLine ?? defaultQualified;
  const shownGraduated = options.graduatedLine ?? defaultGraduated;

  /** 切换标杆式神时同步应用该式神的默认满暴、默认限速与参考线。 */
  function selectHero(heroId: string): void {
    const hero = findBenchmarkHero(heroId);
    onChange({
      ...options,
      heroId,
      fullCritOnly: hero ? hero.defaultFullCrit : true,
      minSpeed: hero ? hero.defaultMinSpeed : null,
      qualifiedLine: null,
      graduatedLine: null,
    });
  }

  return (
    <div className="sa-panel pve-toolbar" aria-label="PVE 输出矩阵参数设置">
      <div className="pve-hero-pills" role="group" aria-label="标杆输出式神">
        {pveBenchmarkHeroes.map((hero) => {
          const active = hero.id === options.heroId;
          const avatar = shikigamiCatalog[hero.id]?.avatar ?? null;
          return (
            <Button
              key={hero.id}
              size="auto"
              variant="ghost"
              className={`pve-hero-pill ${active ? 'is-active' : ''}`}
              active={active}
              onClick={() => selectHero(hero.id)}
            >
              <ShikigamiAvatar src={avatar} name={hero.name} className="pve-avatar-xs" />
              <span>{hero.name}</span>
              <span className="sa-muted">{hero.label}</span>
            </Button>
          );
        })}
      </div>

      <div className="pve-controls-row">
        <div className="pve-checks-group">
          <Checkbox
            className={`pve-check ${!canCrit ? 'is-disabled' : ''}`}
            checked={canCrit && options.fullCritOnly}
            disabled={!canCrit}
            onChange={(checked) => onChange({ ...options, fullCritOnly: checked })}
            label={canCrit ? '只计算满暴（≥100%）' : '不可暴特例（已关闭满暴）'}
          />

          <Checkbox
            className="pve-check"
            checked={options.superStar}
            onChange={(checked) => onChange({ ...options, superStar: checked })}
            label="超星 ≥128 速"
          />

          <Checkbox
            className="pve-check"
            checked={options.validInnateOnly}
            onChange={(checked) => onChange({ ...options, validInnateOnly: checked })}
            label="仅限有效固有首领"
          />

          <Checkbox
            className="pve-check"
            checked={options.includeExtendedColumns}
            onChange={(checked) => onChange({ ...options, includeExtendedColumns: checked })}
            label="展开彼世首领与纯散件（7 列）"
          />
        </div>

        <div className="pve-thresholds-group">
          <label className="pve-check">
            <span>达标线{isPercentMetric ? '(%)' : ''}</span>
            <Input
              type="number"
              controlSize="sm"
              className="pve-num-input"
              value={isPercentMetric ? Math.round(shownQualified * 100) : shownQualified}
              onChange={(e) =>
                onChange({
                  ...options,
                  qualifiedLine: parseThresholdInput(e.target.value, isPercentMetric),
                })
              }
            />
          </label>

          <label className="pve-check">
            <span>毕业线{isPercentMetric ? '(%)' : ''}</span>
            <Input
              type="number"
              controlSize="sm"
              className="pve-num-input"
              value={isPercentMetric ? Math.round(shownGraduated * 100) : shownGraduated}
              onChange={(e) =>
                onChange({
                  ...options,
                  graduatedLine: parseThresholdInput(e.target.value, isPercentMetric),
                })
              }
            />
          </label>

          {activeHero && activeHero.speedPresets.length > 1 && (
            <div className="sa-segmented" role="group" aria-label="快捷配速档位">
              <Button
                size="xs"
                variant="ghost"
                className={options.minSpeed === null ? 'is-active' : ''}
                active={options.minSpeed === null}
                onClick={() => onChange({ ...options, minSpeed: null })}
              >
                不限速
              </Button>
              {activeHero.speedPresets.map((spd) => (
                <Button
                  key={spd}
                  size="xs"
                  variant="ghost"
                  className={options.minSpeed === spd ? 'is-active' : ''}
                  active={options.minSpeed === spd}
                  onClick={() => onChange({ ...options, minSpeed: spd })}
                >
                  ≥{spd}速
                </Button>
              ))}
            </div>
          )}
        </div>
      </div>

      <p className="sa-muted">
        {activeHero?.note ?? '按官网固定六星 40 级裸面板评测；各格分别最优，非同时穿戴。'}
      </p>
    </div>
  );
}
