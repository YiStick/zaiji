/** @file 式神槽位精细检查器：练度/星级觉醒、动态技能与锁、御魂子表单、替补及单人送算。 */
import { memo } from 'react';
import { Button, Checkbox, ChoiceMenu, NumberInput, Textarea } from '@zaiji/ui';
import type { ShikigamiSlotConfig } from '../model/lineup-types';
import { resolveHeroDisplay } from '../utils/lineup-display';
import { LineupShikigamiSkillFields } from './LineupShikigamiSkillFields';
import { LineupShikigamiSoulFields } from './LineupShikigamiSoulFields';

/** 式神检查器入参。 */
interface LineupShikigamiInspectorProps {
  /** 当前式神槽位数据与更新回调。 */
  readonly slot: ShikigamiSlotConfig;
  readonly onChange: (updater: (prev: ShikigamiSlotConfig) => ShikigamiSlotConfig) => void;
  /** 打开御魂或替补式神选择器。 */
  readonly onPickSoul: (target: 'mainSet' | 'subSet' | 'thirdSet') => void;
  readonly onPickSubstitute: () => void;
  /** 发送当前单槽位条件到御魂计算器。 */
  readonly onSendSingleCalc: () => void;
}

/** 各星级对应的满级上限与下拉选项。 */
const STAR_MAX_LEVEL: Readonly<Record<number, number>> = { 2: 20, 3: 25, 4: 30, 5: 35, 6: 40 };
const ALIAS_OPTIONS = [
  { value: '1号机', label: '1号机' },
  { value: '2号机', label: '2号机' },
  { value: '3号机', label: '3号机' },
] as const;
const STAR_OPTIONS = [6, 5, 4, 3, 2].map((star) => ({ value: String(star), label: `${star}★` }));

/**
 * 渲染选中式神槽位的完整编辑表单。
 * @param props 槽位数据与回调。
 * @returns 式神检查器内容。
 */
export const LineupShikigamiInspector = memo(function LineupShikigamiInspector({
  slot,
  onChange,
  onPickSoul,
  onPickSubstitute,
  onSendSingleCalc,
}: LineupShikigamiInspectorProps) {
  const subName =
    slot.substitutes.length > 0 ? resolveHeroDisplay(slot.substitutes[0]).name : '未设置';
  const maxLv = STAR_MAX_LEVEL[slot.star] ?? 40;

  return (
    <>
      <div className="lc-field-group">
        <div className="lc-field-group-title">
          <span>式神练度与技能锁</span>
          <span className="lc-tag lc-tag--native">游戏原生支持</span>
        </div>
        <div className="lc-field-row-2">
          <div className="lc-field-label">
            <span>多号机标识</span>
            <ChoiceMenu
              size="sm"
              ariaLabel="多号机标识"
              value={slot.alias}
              options={ALIAS_OPTIONS}
              onChange={(alias) => onChange((prev) => ({ ...prev, alias }))}
            />
          </div>
          <div className="lc-field-label">
            <span>星级</span>
            <ChoiceMenu
              size="sm"
              ariaLabel="式神星级"
              value={String(slot.star)}
              options={STAR_OPTIONS}
              onChange={(rawStar) => {
                const star = Number(rawStar) || 6;
                const cap = STAR_MAX_LEVEL[star] ?? 40;
                onChange((prev) => ({ ...prev, star, level: Math.min(prev.level, cap) }));
              }}
            />
          </div>
        </div>
        <div className="lc-field-row-2">
          <div className="lc-field-label">
            <span>等级</span>
            <NumberInput
              size="sm"
              showSteppers={false}
              precision={0}
              className="lc-tabular"
              ariaLabel="式神等级"
              min={1}
              max={maxLv}
              value={slot.level}
              onChange={(next) => {
                const lv = Math.max(1, Math.min(maxLv, Math.trunc(next ?? 1)));
                onChange((prev) => ({ ...prev, level: lv }));
              }}
            />
          </div>
          <Checkbox
            className="lc-check-label"
            title="切换觉醒态会联动觉醒解锁技能的式神"
            checked={slot.awake}
            label="觉醒"
            onChange={(awake) => onChange((prev) => ({ ...prev, awake }))}
          />
        </div>
        <LineupShikigamiSkillFields slot={slot} onChange={onChange} />
      </div>

      <LineupShikigamiSoulFields slot={slot} onChange={onChange} onPickSoul={onPickSoul} />

      <div className="lc-field-group">
        <div className="lc-field-group-title">
          <span>替代式神与单卡要点</span>
          <span className="lc-tag lc-tag--ext">仅崽记扩展</span>
        </div>
        <div className="lc-subhero-row">
          <span>
            推荐替补：<strong>{subName}</strong>
          </span>
          <div className="lc-lib-actions">
            <Button
              size="xs"
              variant="secondary"
              className="lc-btn lc-btn--sm"
              onClick={onPickSubstitute}
            >
              选择替补
            </Button>
            {slot.substitutes.length > 0 && (
              <Button
                size="xs"
                variant="ghost"
                className="lc-btn lc-btn--sm lc-btn--ghost"
                onClick={() => onChange((prev) => ({ ...prev, substitutes: [] }))}
              >
                清除
              </Button>
            )}
          </div>
        </div>
        <label className="lc-field-label">
          单卡备注
          <Textarea
            rows={2}
            aria-label="单卡备注"
            placeholder="面板门槛、替换代价或先机说明..."
            value={slot.note}
            onChange={(event) => onChange((prev) => ({ ...prev, note: event.target.value }))}
          />
        </label>
        <Button size="sm" variant="secondary" className="lc-btn" onClick={onSendSingleCalc}>
          发送本槽位条件到御魂计算器
        </Button>
      </div>
    </>
  );
});
