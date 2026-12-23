/** @file 解析模型包内 `animations.json` 与 GLTF 动作列表，提供中文动作名称本地化。 */
import { isBuiltinPetCharacterId, type PetCharacterId } from './pet-catalog';
import { petPerformanceGroups, petPerformances, type PetPerformance } from './pet-performance-data';

/** 带时长和推荐标记的完整动作元数据，供 3D 预览舞台动作播放器展示。 */
export interface PetAnimationClipInfo extends PetPerformance {
  /** 动作持续秒数；未知时为 0。 */
  duration: number;
  /** 可选帧数。 */
  frames?: number;
  /** 是否属于常用推荐动作。 */
  featured: boolean;
}

/** 通用动作中文译名，用于未来新增动态模型的自动本地化展示。 */
const genericActionLabels: Readonly<Record<string, string>> = {
  idle: '待机',
  idle2: '待机二态',
  book: '式神录展示',
  book2: '进阶展示',
  born: '战斗入场',
  born_show: '展示入场',
  pose: '式神姿态',
  touch_head: '摸头互动',
  touch_body: '触碰互动',
  touch_leg: '触碰回应',
  watch: '观察',
  walk: '移动',
  win: '胜利展示',
  lose: '战败',
  hit: '受击',
  die: '倒下',
  stun: '眩晕',
  skill0: '普攻',
  skill1: '技能 1',
  skill2: '技能 2',
  skill3: '技能 3',
  xuanfa: '宣传展示',
  caidan: '彩蛋',
};

/** 动作名称标识符约束。 */
const clipNamePattern = /^[A-Za-z0-9_-]{1,64}$/;
/** 口型/静态采样短帧名，避免混入用户手动动作列表。 */
const staticPoseExcludes = new Set([
  'a',
  'bmp',
  'dtg',
  'e',
  'f',
  'i',
  'jqx',
  'o',
  'rch',
  'skin',
  'u',
]);

/**
 * 查询形象的中文动作名称，优先取角色专属文案，其次取通用词典，最后回退原片段名。
 * @param character 角色编号。
 * @param clipName 片段原始编号。
 * @returns 可读中文名称。
 */
export function labelForPetAnimation(character: PetCharacterId, clipName: string): string {
  if (isBuiltinPetCharacterId(character)) {
    const found = petPerformances(character).find((item) => item.id === clipName);
    if (found) return found.label;
  }
  return genericActionLabels[clipName] ?? clipName;
}

/**
 * 将 `animations.json` 原始数组解析为带中文名称与分组标记的动作列表。
 * @param character 所属模型标识。
 * @param raw 从 `animations.json` 读取的未知 JSON 值。
 * @returns 排序后的动作信息数组。
 */
export function parsePetAnimationsJson(
  character: PetCharacterId,
  raw: unknown,
): PetAnimationClipInfo[] {
  if (!Array.isArray(raw)) return [];
  const featuredIds = new Set(
    isBuiltinPetCharacterId(character)
      ? petPerformanceGroups(character).featured.map((item) => item.id)
      : ['idle', 'book', 'book2', 'touch_head', 'touch_leg', 'win'],
  );
  const seen = new Set<string>();
  const result: PetAnimationClipInfo[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>;
    if (typeof item.name !== 'string' || !clipNamePattern.test(item.name)) continue;
    if (seen.has(item.name) || staticPoseExcludes.has(item.name)) continue;
    const duration =
      typeof item.duration === 'number' && Number.isFinite(item.duration) ? item.duration : 0;
    const frames =
      typeof item.frames === 'number' && Number.isFinite(item.frames) ? item.frames : undefined;
    seen.add(item.name);
    result.push({
      id: item.name,
      label: labelForPetAnimation(character, item.name),
      duration,
      frames,
      featured: featuredIds.has(item.name),
    });
  }
  return result.sort((a, b) => Number(b.featured) - Number(a.featured));
}

/**
 * 从 GLTF 已解码的 AnimationClip 列表构建动作信息，供缺少 `animations.json` 时兜底。
 * @param character 模型标识。
 * @param clips GLTF 解码出的动作名与时长列表。
 * @returns 规范化动作信息数组。
 */
export function buildAnimationClipsFromNames(
  character: PetCharacterId,
  clips: readonly { name: string; duration: number }[],
): PetAnimationClipInfo[] {
  return parsePetAnimationsJson(
    character,
    clips.filter((clip) => clip.duration > 0.05),
  );
}
