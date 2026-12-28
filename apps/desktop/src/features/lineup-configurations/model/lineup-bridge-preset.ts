/**
 * @file 将账号「我的预设」快照队伍转换为可编辑的 `LineupDocument`，保留实穿御魂、面板区间、契灵与锁技能。
 */
import type { AccountSnapshot, SoulRecord } from '../../../shared/types/account-types';
import type { TeamPreset } from '../../../shared/types/team-preset-types';
import { deriveSoulRequirementFromEquipped } from './lineup-bridge-soul';
import {
  MAX_LINEUP_SLOT_SKILLS,
  createDefaultOnmyojiSlot,
  createEmptyShikigamiSlot,
} from './lineup-constants';
import { extractHeroSkillLevels } from './lineup-hero-match';
import type {
  AiSkillPolicy,
  LineupDocument,
  LineupVariant,
  ShikigamiSlotConfig,
} from './lineup-types';

/** 将任意未知数值安全归一为有限整数，非法时返回兜底值。 */
function toFiniteInt(value: unknown, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : fallback;
}

/** 映射游戏行动锁整数至内部 `AiSkillPolicy`（兼容扩展锁定目标哨兵值与负整数）。 */
function mapAiSkill(index: number | null | undefined): AiSkillPolicy {
  if (index == null || !Number.isFinite(index) || index === 0 || index === 11) return 'auto';
  if (index < 0) return 99;
  if (index === 1) return 's1';
  if (index === 2) return 's2';
  if (index === 3) return 's3';
  if (index === 4) return 's4';
  return Math.trunc(index);
}

/** 将当前角色「我的预设」快照队伍转换为可编辑且 100% 满足同构校验的 `LineupDocument`。 */
export function convertPresetToLineupDocument(
  preset: TeamPreset,
  snapshot: AccountSnapshot,
  groupName?: string,
): LineupDocument {
  const heroMap = new Map((snapshot.heroes ?? []).map((h) => [String(h.heroUid ?? h.uid), h]));
  const soulMap = new Map((snapshot.souls ?? []).map((s) => [String(s.uid), s]));
  const hunlingMap = new Map((snapshot.hunlings ?? []).map((h) => [String(h.uid), h]));
  const onmyojiHero = preset.onmyojiUid ? (heroMap.get(preset.onmyojiUid) ?? null) : null;
  const hunling = preset.hunlingUid ? (hunlingMap.get(preset.hunlingUid) ?? null) : null;
  const defaultOnmyoji = createDefaultOnmyojiSlot();
  const validSelectedIds = (onmyojiHero?.selectedSkillIds ?? [])
    .map((id) => Number(id))
    .filter((id) => Number.isFinite(id))
    .slice(0, 2);
  const skillIds = validSelectedIds.length > 0 ? validSelectedIds : defaultOnmyoji.skillIds;
  const skillLevels: Record<number, number> = {};
  for (const id of skillIds) {
    const found = onmyojiHero?.skills?.find((s) => Number(s.skill_id ?? s.id) === id);
    skillLevels[id] =
      typeof found?.level === 'number' && Number.isFinite(found.level) ? found.level : 5;
  }
  const rawHunlingId = hunling?.id != null ? Number(hunling.id) : Number.NaN;
  const rawRoleId = onmyojiHero ? Number(onmyojiHero.heroId) : Number.NaN;
  const onmyoji = {
    ...defaultOnmyoji,
    roleId: Number.isFinite(rawRoleId) && rawRoleId > 0 ? Math.trunc(rawRoleId) : 10,
    star: toFiniteInt(onmyojiHero?.star, 2),
    level: toFiniteInt(onmyojiHero?.level, 60),
    skillIds,
    skillLevels,
    aiSkill: mapAiSkill(preset.onmyojiAiSkill),
    hunlingId: Number.isFinite(rawHunlingId) ? Math.trunc(rawHunlingId) : null,
    hunlingShiny: hunling?.shiny === true,
    hunlingMarks: (hunling?.marks ?? [])
      .map((m) => Number(m))
      .filter((n) => Number.isInteger(n) && n > 0)
      .slice(0, 16),
  };
  const slots: ShikigamiSlotConfig[] = [0, 1, 2, 3, 4].map((index) => {
    const empty = createEmptyShikigamiSlot(index + 1);
    const uid = preset.heroUids[index] ?? null;
    const hero = uid ? (heroMap.get(uid) ?? null) : null;
    if (!hero) return empty;
    const loadout = uid ? preset.loadouts[uid] : undefined;
    const equipped: SoulRecord[] =
      loadout?.source === 'preset' && Array.isArray(loadout.uids)
        ? loadout.uids.flatMap((sid) => (sid && soulMap.has(sid) ? [soulMap.get(sid)!] : []))
        : [];
    const skillVals = (extractHeroSkillLevels(hero) ?? [1, 1, 1]).slice(0, MAX_LINEUP_SLOT_SKILLS);
    const rawHeroId = Number(hero.heroId);
    return {
      ...empty,
      heroId: Number.isFinite(rawHeroId) && rawHeroId > 0 ? Math.trunc(rawHeroId) : null,
      star: toFiniteInt(hero.star, 6),
      level: toFiniteInt(hero.level, 40),
      awake: (hero.awake ?? 1) !== 0,
      skills: skillVals.length > 0 ? skillVals : [1, 1, 1],
      aiSkill: mapAiSkill(preset.heroAiSkills?.[index]),
      soul: deriveSoulRequirementFromEquipped(equipped, hero),
    };
  });
  const now = new Date().toISOString();
  const variantId = `preset-v-${Date.now().toString(36)}`;
  const variant: LineupVariant = {
    id: variantId,
    name: `预设：${preset.name}`,
    tag: groupName ? `预设 · ${groupName}` : '账号预设',
    officialLongCode: '',
    officialShortCode: '',
    preferredCopyTrack: 'long',
    onmyoji,
    slots,
    relations: [],
    flowSteps: [],
    taPreservedMeta: null,
  };
  return {
    id: `preset-doc-${preset.id}-${Date.now().toString(36)}`,
    title: preset.name,
    category: 'custom',
    difficulty: 3,
    author: snapshot.name ? `角色预设 · ${snapshot.name}` : '账号队伍预设',
    summary: groupName ? `导入自游戏队伍预设分组「${groupName}」` : '导入自当前账号游戏队伍预设',
    starred: false,
    createdAt: now,
    updatedAt: now,
    activeVariantId: variantId,
    variants: [variant],
  };
}
