/** @file 式神与阴阳师真实技能槽位解析、行动技能锁过滤及技能等级上下限规范化纯模型。 */
import type { DisplaySkill, SkillDetail } from '../../../shared/catalog/skill-model';
import { UR_LINK_SKILLS } from '../../../shared/catalog/ur-link-skills';
import type { AiSkillPolicy } from './lineup-types';

/** 式神单个真实技能槽位元数据。 */
export interface HeroSkillSlotMeta {
  /** 1 起始的真实技能位序（对应 s1~s4）。 */
  readonly slotIndex: number;
  /** 技能编号与中文名。 */
  readonly id: string;
  readonly name: string;
  /** 规范化技能类型：普攻、主动、被动或联结。 */
  readonly type: '普攻' | '主动' | '被动' | '联结';
  /** 该技能实际最高等级（如 1/3/4/5/6）。 */
  readonly maxLevel: number;
  /** 是否不可升级（固定 1 级或联结技）。 */
  readonly ungradable: boolean;
  /** 是否可设为行动技能锁（被动技与触发型联结技不可锁）。 */
  readonly lockable: boolean;
  /** 对应的行动锁策略键；不可锁或超出 s4 时为 null。 */
  readonly aiPolicy: 's1' | 's2' | 's3' | 's4' | null;
  /** 按钮简短标签（锁普攻/锁二/锁三/锁四）；不可锁时为 null。 */
  readonly lockLabel: string | null;
}

/** 阴阳师/英杰行动技能锁选项。 */
export interface OnmyojiSkillLockOption {
  /** 对应策略值（仅含 auto/s1/s2/s3，绝不含 s4）。 */
  readonly value: 'auto' | 's1' | 's2' | 's3';
  /** 按钮主文案（妖术/锁普攻/锁二/锁三）。 */
  readonly label: string;
  /** 关联技能名称，便于界面副标或悬浮提示展示。 */
  readonly skillName: string;
}

/** 官网分片中误标为非被动、但游戏内实为不可锁被动的特例技能编号（如阿修罗二技能「天魔威压」）。 */
const FORCED_PASSIVE_SKILL_IDS: ReadonlySet<string> = new Set(['3642']);

/** 已知含可主动施放联结技的 UR 技能编号（大天狗·高天铁羽 6114 羽影相合）。 */
const LOCKABLE_UR_LINK_IDS: ReadonlySet<string> = new Set(['6114']);

/** 1~4 技能位序对应的策略键与按钮简称。 */
const SLOT_POLICY_META: Readonly<
  Record<number, { readonly policy: 's1' | 's2' | 's3' | 's4'; readonly label: string }>
> = {
  1: { policy: 's1', label: '锁普攻' },
  2: { policy: 's2', label: '锁二' },
  3: { policy: 's3', label: '锁三' },
  4: { policy: 's4', label: '锁四' },
};

/** 推断单技能的规范类型。@param skill 展示技能记录。@param detail 技能详情。@returns 规范类型。 */
function resolveSkillType(
  skill: DisplaySkill,
  detail: SkillDetail | undefined,
): HeroSkillSlotMeta['type'] {
  if (FORCED_PASSIVE_SKILL_IDS.has(skill.id)) return '被动';
  if (skill.link || detail?.type === '联结') return '联结';
  if (detail?.type === '被动') return '被动';
  if (detail?.type === '普攻') return '普攻';
  return '主动';
}

/** 推断单技能真实最高等级。@param skill 展示技能记录。@param detail 技能详情。@returns 上限等级（1~6）。 */
function resolveSkillMaxLevel(skill: DisplaySkill, detail: SkillDetail | undefined): number {
  if (skill.noLevel || skill.link || detail?.ungradable) return 1;
  if (detail?.levels && detail.levels.length > 0) {
    const maxLv = Math.max(...detail.levels.map((item) => item.level));
    if (Number.isFinite(maxLv) && maxLv >= 1) return Math.trunc(maxLv);
  }
  return 5;
}

/**
 * 基于按需加载的技能列表与觉醒状态解析式神真实技能槽位元数据。
 * @param heroId 式神编号。
 * @param awake 是否处于觉醒态（影响 41 位觉醒解锁第 3 技能的式神）。
 * @param skills 来自 `getHeroSkills` 的展示技能列表，可为空。
 * @param detailsMap 可选按技能编号覆写的详情映射（便于单测或外部注入）。
 * @returns 该式神当前形态下的真实技能槽位数组；无资料时返回空数组。
 */
export function resolveHeroSkillSlots(
  heroId: number | null,
  awake: boolean,
  skills: readonly DisplaySkill[] | null | undefined,
  detailsMap?: ReadonlyMap<string, SkillDetail>,
): readonly HeroSkillSlotMeta[] {
  if (heroId === null || !skills || skills.length === 0) return [];
  const heroKey = String(heroId);
  const linkInfo = UR_LINK_SKILLS[heroKey] ?? null;

  /** 去重并合并未归并的 UR 联结别名，同时过滤未觉醒状态下尚未解锁的技能。 */
  const hasAnyDetail = skills.some((item) => Boolean(detailsMap?.get(item.id) ?? item.detail));
  const merged: DisplaySkill[] = [];
  let linkAdded = false;
  for (const item of skills) {
    const isLinkAlias = Boolean(linkInfo && linkInfo.aliases.includes(item.id));
    if (isLinkAlias) {
      if (linkAdded) continue;
      linkAdded = true;
      merged.push({ ...item, id: linkInfo!.id, name: linkInfo!.name, link: true });
      continue;
    }
    const detail = detailsMap?.get(item.id) ?? item.detail;
    if (!awake && hasAnyDetail && !detail && !item.link) continue;
    merged.push(item);
  }

  return merged.map((skill, idx) => {
    const slotIndex = idx + 1;
    const detail = detailsMap?.get(skill.id) ?? skill.detail;
    const type = resolveSkillType(skill, detail);
    const maxLevel = resolveSkillMaxLevel(skill, detail);
    const ungradable = Boolean(skill.noLevel || skill.link || detail?.ungradable || maxLevel <= 1);
    const isLockableType =
      type === '普攻' || type === '主动' || (type === '联结' && LOCKABLE_UR_LINK_IDS.has(skill.id));
    const slotMeta = SLOT_POLICY_META[slotIndex];
    const lockable = Boolean(slotMeta && isLockableType);
    return {
      slotIndex,
      id: skill.id,
      name: skill.name ?? detail?.name ?? `技能 ${slotIndex}`,
      type,
      maxLevel,
      ungradable,
      lockable,
      aiPolicy: lockable ? slotMeta.policy : null,
      lockLabel: lockable ? slotMeta.label : null,
    };
  });
}

/**
 * 解析阴阳师/英杰的有效行动技能锁列表（仅妖术、锁普攻与至多 2 个已携带技能，绝无锁四）。
 * @param equippedSkills 当前携带的 0~2 个技能列表（含编号与名称）。
 * @returns 有效行动锁选项数组。
 */
export function resolveOnmyojiSkillLocks(
  equippedSkills: ReadonlyArray<{ readonly id: number; readonly name: string }>,
): readonly OnmyojiSkillLockOption[] {
  const options: OnmyojiSkillLockOption[] = [
    { value: 'auto', label: '妖术', skillName: '自动施放' },
    { value: 's1', label: '锁普攻', skillName: '基础术式 / 普攻' },
  ];
  if (equippedSkills[0]) {
    options.push({ value: 's2', label: '锁二', skillName: equippedSkills[0].name });
  }
  if (equippedSkills[1]) {
    options.push({ value: 's3', label: '锁三', skillName: equippedSkills[1].name });
  }
  return options;
}

/** 将单项技能等级钳位至 `[1, maxLevel]` 合法整数区间。@param level 原始等级。@param maxLevel 该技能最高等级。@returns 合法等级。 */
export function clampSkillLevel(level: number, maxLevel: number): number {
  const cap = Number.isFinite(maxLevel) && maxLevel >= 1 ? Math.trunc(maxLevel) : 5;
  const raw = Number.isFinite(level) ? Math.trunc(level) : 1;
  return Math.max(1, Math.min(cap, raw));
}

/**
 * 按式神真实技能槽位数量与上限规范化技能等级数组；无图鉴槽位时保留原数组并按 1~6 温和钳位。
 * @param skills 原始技能等级数组。
 * @param slots 式神真实技能槽位元数据。
 * @returns 长度与各技能上限均合法的等级数组。
 */
export function normalizeHeroSkillLevels(
  skills: readonly number[],
  slots: readonly HeroSkillSlotMeta[],
): readonly number[] {
  if (slots.length === 0) {
    const fallback = skills.length > 0 ? skills : [1, 1, 1];
    return fallback.map((lv) => clampSkillLevel(lv, 6));
  }
  return slots.map((slot, idx) => {
    if (slot.ungradable) return 1;
    const raw = skills[idx] ?? 1;
    return clampSkillLevel(raw, slot.maxLevel);
  });
}

/**
 * 判断指定行动技能锁对于当前式神槽位是否属于常规有效锁位（用于决定是否展示兼容回显徽标）。
 * @param aiSkill 当前行动技能锁策略。
 * @param slots 式神真实技能槽位元数据；空数组表示未加载或未知式神，放行 auto/s1/s2/s3。
 * @returns 为 true 表示常规有效，false 表示历史/预设兼容或特殊子技能锁。
 */
export function isAiSkillValidForHero(
  aiSkill: AiSkillPolicy,
  slots: readonly HeroSkillSlotMeta[],
): boolean {
  if (aiSkill === 'auto') return true;
  if (typeof aiSkill === 'number') return false;
  if (slots.length === 0) return aiSkill === 's1' || aiSkill === 's2' || aiSkill === 's3';
  return slots.some((slot) => slot.lockable && slot.aiPolicy === aiSkill);
}
