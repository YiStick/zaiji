/** @file 式神动态技能等级微格与行动技能锁（TAConst）子表单，按图鉴真实技能联动。 */
import { memo } from 'react';
import { Button, NumberInput } from '@zaiji/ui';
import { useHeroSkillMeta } from '../hooks/useHeroSkillMeta';
import {
  clampSkillLevel,
  isAiSkillValidForHero,
  normalizeHeroSkillLevels,
} from '../model/lineup-skill-meta';
import type { HeroSkillSlotMeta } from '../model/lineup-skill-meta';
import type { AiSkillPolicy, ShikigamiSlotConfig } from '../model/lineup-types';
import { formatAiSkillLabel } from '../utils/lineup-display';
import { FALLBACK_AI_SKILL_CHOICES } from '../utils/lineup-display-data';

/** 技能等级与行动锁子表单入参。 */
interface LineupShikigamiSkillFieldsProps {
  /** 当前式神槽位数据与更新回调。 */
  readonly slot: ShikigamiSlotConfig;
  readonly onChange: (updater: (prev: ShikigamiSlotConfig) => ShikigamiSlotConfig) => void;
}

/** 技能位序简称（1~4）。 */
const SLOT_SHORT_NAMES = ['普攻', '二技', '三技', '联结'] as const;

/** 构建各技能位序的等级微格配置（无图鉴资料时温和回退）。 */
function buildLevelCells(
  skills: readonly number[],
  skillSlots: readonly HeroSkillSlotMeta[],
): ReadonlyArray<{
  readonly index: number;
  readonly title: string;
  readonly name: string;
  readonly maxLevel: number;
  readonly locked: boolean;
  readonly value: number;
}> {
  if (skillSlots.length > 0) {
    return skillSlots.map((meta, index) => ({
      index,
      title: SLOT_SHORT_NAMES[index] ?? `技${meta.slotIndex}`,
      name: meta.name,
      maxLevel: meta.maxLevel,
      locked: meta.ungradable,
      value: meta.ungradable ? 1 : clampSkillLevel(skills[index] ?? 1, meta.maxLevel),
    }));
  }
  const list = skills.length > 0 ? skills : [1, 1, 1];
  return list.map((lv, index) => ({
    index,
    title: SLOT_SHORT_NAMES[index] ?? `技${index + 1}`,
    name: `技能 ${index + 1}`,
    maxLevel: 5,
    locked: false,
    value: clampSkillLevel(lv, 6),
  }));
}

/**
 * 渲染动态技能等级微格（1~4 技能与真实上限）和行动技能锁（自动过滤被动与不存在的锁四）。
 * @param props 槽位与更新回调。
 * @returns 技能等级与行动锁区块。
 */
export const LineupShikigamiSkillFields = memo(function LineupShikigamiSkillFields({
  slot,
  onChange,
}: LineupShikigamiSkillFieldsProps) {
  const { slots: skillSlots } = useHeroSkillMeta(slot.heroId, slot.awake);
  const levelCells = buildLevelCells(slot.skills, skillSlots);
  const lockableSlots = skillSlots.filter(
    (item): item is HeroSkillSlotMeta & { readonly aiPolicy: AiSkillPolicy } =>
      item.lockable && item.aiPolicy !== null,
  );
  const passiveSlots = skillSlots.filter((item) => !item.lockable);
  const isCurrentAiValid = isAiSkillValidForHero(slot.aiSkill, skillSlots);

  /** 更新单项技能等级并按该式神真实满级上限钳位。 */
  function updateSkillLevel(index: number, raw: number | null, maxLevel: number): void {
    const parsed = clampSkillLevel(raw ?? 1, maxLevel);
    onChange((prev) => {
      const base = [...normalizeHeroSkillLevels(prev.skills, skillSlots)];
      base[index] = parsed;
      return { ...prev, skills: base };
    });
  }

  return (
    <>
      <div className="lc-field-label">
        <span>技能等级要求（{levelCells.map((cell) => cell.value).join('')}）</span>
        <div className="lc-skill-grid">
          {levelCells.map((cell) => (
            <div
              key={cell.index}
              className={`lc-skill-cell${cell.locked ? ' is-locked' : ''}`}
              title={`${cell.name}${cell.locked ? '（不可升级，固定 1 级）' : `（满级 ${cell.maxLevel}）`}`}
            >
              <span className="lc-skill-cell-head">
                <span>{cell.title}</span>
                <span className="lc-skill-cell-cap">
                  {cell.locked ? '固定' : `/${cell.maxLevel}`}
                </span>
              </span>
              <span className="lc-skill-cell-name">{cell.name}</span>
              <NumberInput
                size="sm"
                showSteppers={false}
                precision={0}
                ariaLabel={`${cell.title}技能等级`}
                min={1}
                max={cell.maxLevel}
                disabled={cell.locked}
                value={cell.value}
                onChange={(next) => updateSkillLevel(cell.index, next, cell.maxLevel)}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="lc-field-label">
        行动技能锁（TAConst）
        <div className="lc-pill-row">
          <Button
            size="xs"
            variant="ghost"
            active={slot.aiSkill === 'auto'}
            className={`lc-pill-toggle${slot.aiSkill === 'auto' ? ' is-active' : ''}`}
            onClick={() => onChange((prev) => ({ ...prev, aiSkill: 'auto' }))}
          >
            妖术
          </Button>
          {skillSlots.length > 0
            ? lockableSlots.map((item) => (
                <Button
                  key={item.id}
                  size="xs"
                  variant="ghost"
                  active={slot.aiSkill === item.aiPolicy}
                  className={`lc-pill-toggle lc-skill-lock-btn${slot.aiSkill === item.aiPolicy ? ' is-active' : ''}`}
                  title={`${item.lockLabel} · ${item.name}`}
                  onClick={() => onChange((prev) => ({ ...prev, aiSkill: item.aiPolicy }))}
                >
                  <span>{item.lockLabel}</span>
                  <span className="lc-skill-lock-name">{item.name}</span>
                </Button>
              ))
            : FALLBACK_AI_SKILL_CHOICES.filter((c) => c.value !== 'auto').map((choice) => (
                <Button
                  key={String(choice.value)}
                  size="xs"
                  variant="ghost"
                  active={slot.aiSkill === choice.value}
                  className={`lc-pill-toggle${slot.aiSkill === choice.value ? ' is-active' : ''}`}
                  onClick={() => onChange((prev) => ({ ...prev, aiSkill: choice.value }))}
                >
                  {choice.label}
                </Button>
              ))}
          {!isCurrentAiValid && (
            <span
              className="lc-pill-toggle lc-pill-toggle--warn is-active"
              title="历史或预设保留的非标准行动锁，点击上方有效技能可替换"
            >
              兼容:{formatAiSkillLabel(slot.aiSkill)}
            </span>
          )}
        </div>
        {passiveSlots.length > 0 && (
          <div className="lc-skill-passive-hint">
            不可锁被动：{passiveSlots.map((item) => `「${item.name}」`).join('、')}
          </div>
        )}
      </div>
    </>
  );
});
