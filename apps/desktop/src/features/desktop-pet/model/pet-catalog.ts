/** @file 桌宠形象目录；支持动态模型标识，所有三维资源地址在运行期按需解析而不静态打包进客户端。 */
import { isValidPetModelId, resolvePetAssetUrl } from './pet-model-url';

/** 可保存的稳定形象标识，支持内置三款及后续远程扩展的任意动态标识。 */
export type PetCharacterId = string;

/** 内置三款已核对元数据与原版动作编排的形象编号。 */
export const BUILTIN_PET_CHARACTER_IDS = ['ootengu', 'shiranui', 'sp-huojinshen'] as const;

/** 内置三款形象联合类型。 */
export type BuiltinPetCharacterId = (typeof BUILTIN_PET_CHARACTER_IDS)[number];

/** 默认桌崽形象标识：不知火 · 蝶步韶华（典藏）。 */
export const DEFAULT_PET_CHARACTER_ID: BuiltinPetCharacterId = 'shiranui';

/** 远程 `pet-catalog.json` 中的单个皮肤/模型描述，用于覆盖或新增动态角色。 */
export interface PetModelManifestItem {
  /** 模型包唯一标识，对应 `<id>.zip` 与 `petmodel.localhost/<id>/`。 */
  id: PetCharacterId;
  /** 关联式神图鉴编号，缺省时按式神名称匹配或作为独立条目展示。 */
  shikigamiId?: string;
  /** 式神名称。 */
  hero: string;
  /** 皮肤名称。 */
  skin: string;
  /** 卡片徽标，如 UR / SP / 典藏 / 初始。 */
  badge?: string;
  /** 式神稀有度，用于筛选标签。 */
  rarity?: string;
  /** 模型包版本号，用于增量更新提示。 */
  version: string;
  /** GitHub Release 中的压缩包文件名，例如 `ootengu.zip`。 */
  assetFile: string;
  /** 压缩包字节大小。 */
  sizeBytes: number;
  /** 压缩包 SHA-256 十六进制摘要（小写 64 位，空串表示尚未生成发布校验）。 */
  sha256: string;
  /** 包内主模型文件名，默认 `<id>.glb`。 */
  modelFile?: string;
  /** 2D 头像或立绘地址。 */
  portrait?: string;
  /** 陪伴文案。 */
  description?: string;
  /** 模型包含的可用动作数量。 */
  actionCount?: number;
  /** 正面朝向角（弧度）。 */
  yaw?: number;
  /** 统一缩放倍率。 */
  scale?: number;
  /** 脚底额外留白。 */
  floorOffset?: number;
  /** 载入登场动作名。 */
  entrance?: string;
  /** 日常待机轮换序列。 */
  idleSequence?: readonly string[];
  /** 轻点互动动作序列。 */
  interactions?: readonly string[];
  /** 点击随机短句。 */
  replies?: readonly string[];
}

/** 一个形象使用的展示资料与动态解析后的模型地址。 */
export interface PetCharacter {
  /** 本机偏好中的稳定编号。 */
  id: PetCharacterId;
  /** 关联式神图鉴编号。 */
  shikigamiId?: string;
  /** 式神名称。 */
  hero: string;
  /** 皮肤名称。 */
  skin: string;
  /** 设置卡片上的稀有度或皮肤类别。 */
  badge: string;
  /** 式神稀有度。 */
  rarity?: string;
  /** 主模型相对文件名，例如 `ootengu.glb`。 */
  modelFile: string;
  /** 运行期解析后的三维模型地址（桌面端走 `petmodel.localhost`）。 */
  readonly model: string;
  /** 加载占位和设置插画。 */
  portrait: string;
  /** 桌宠设置中的陪伴文案。 */
  description: string;
  /** 原创点击短句，不冒充游戏原配音。 */
  replies: readonly string[];
  /** 模型正面展示角度，单位为弧度。 */
  yaw: number;
  /** 适配桌宠画布的统一缩放。 */
  scale: number;
  /** 脚底额外留白，单位为缩放后的世界单位；缺省为零。 */
  floorOffset?: number;
  /** 日常循环只包含适合陪伴的原版动作，不混入战斗变身。 */
  idleSequence: readonly string[];
  /** 轻点时依次播放的原版互动，手动展示不会占用此序号。 */
  interactions: readonly string[];
  /** 载入时可播放的原版登场片段，缺省时直接待机。 */
  entrance?: string;
  /** 预估压缩包大小（字节），用于离线未拉取远端清单时展示参考体积。 */
  estimatedSizeBytes?: number;
}

/** 内部静态元数据模板，不含任何硬编码 `.glb` 路径。 */
type PetCharacterSeed = Omit<PetCharacter, 'model'>;

/** 三款已有三维模型的默认元数据，模型地址由运行期协议动态解析。 */
export const builtinPetSeeds: Readonly<Record<BuiltinPetCharacterId, PetCharacterSeed>> = {
  ootengu: {
    id: 'ootengu',
    shikigamiId: '611',
    hero: '大天狗',
    skin: '高天铁羽',
    badge: 'UR',
    rarity: 'UR',
    modelFile: 'ootengu.glb',
    portrait: '/assets/pets/ootengu.png',
    description: '让一缕来自夜鸢市的风，停留在你的桌面。',
    replies: [
      '风在这里，我也在。',
      '今天的目的地，由你决定。',
      '歇一会儿，再继续向前。',
      '羽翼已经整理好了。',
    ],
    yaw: 0.25,
    scale: 1,
    idleSequence: ['idle', 'idle', 'idle2', 'idle', 'watch', 'idle', 'win'],
    interactions: ['touch_head', 'touch_body', 'touch_leg'],
    estimatedSizeBytes: 18_500_000,
  },
  shiranui: {
    id: 'shiranui',
    shikigamiId: '330',
    hero: '不知火',
    skin: '蝶步韶华',
    badge: '典藏',
    rarity: 'SSR',
    modelFile: 'shiranui.glb',
    portrait: '/assets/pets/shiranui.png',
    description: '让离岛的星火与舞步，陪伴桌前的每一刻。',
    replies: [
      '星火微明，与你作伴。',
      '这一支舞，献给此刻。',
      '歇一会儿，听风经过。',
      '愿今天也有值得珍藏的光。',
    ],
    yaw: 0.15,
    scale: 1.15,
    idleSequence: ['idle', 'idle', 'book', 'idle', 'watch', 'idle', 'book2', 'idle', 'win'],
    interactions: ['touch_head', 'touch_leg', 'book', 'book2'],
    entrance: 'born',
    estimatedSizeBytes: 16_000_000,
  },
  'sp-huojinshen': {
    id: 'sp-huojinshen',
    shikigamiId: 'sp-huojinshen',
    hero: '笼梦祸津神',
    skin: '初始',
    badge: 'SP',
    rarity: 'SP',
    modelFile: 'sp-huojinshen.glb',
    portrait: '/assets/pets/sp-huojinshen.png',
    description: '让笼梦中的微光，陪你守候桌前的片刻安宁。',
    replies: [
      '梦醒之前，我会陪在这里。',
      '歇一会儿，让纷扰慢慢散去。',
      '这一刻的安宁，也值得珍藏。',
      '愿今夜，有一个温柔的梦。',
    ],
    yaw: 0.1,
    scale: 0.75,
    floorOffset: 0.3,
    idleSequence: ['idle', 'idle', 'watch', 'idle', 'book', 'idle', 'win'],
    interactions: ['touch_head', 'touch_leg'],
    entrance: 'born_show',
    estimatedSizeBytes: 16_000_000,
  },
};

/**
 * 为角色种子附加实时计算 `model` URL 的访问器，确保始终反映当前运行环境（桌面端或网页端）。
 * @param seed 角色基础元数据。
 * @returns 带动态 `model` 地址的完整角色对象。
 */
function attachDynamicModelUrl(seed: PetCharacterSeed): PetCharacter {
  return {
    ...seed,
    get model(): string {
      return resolvePetAssetUrl(seed.id, seed.modelFile);
    },
  };
}

/** 兼容现有调用方的内置形象映射，读取 `model` 时实时解析自定义协议地址。 */
export const petCharacters: Record<BuiltinPetCharacterId, PetCharacter> = {
  ootengu: attachDynamicModelUrl(builtinPetSeeds.ootengu),
  shiranui: attachDynamicModelUrl(builtinPetSeeds.shiranui),
  'sp-huojinshen': attachDynamicModelUrl(builtinPetSeeds['sp-huojinshen']),
};

/**
 * 判断标识是否属于内置三款已登记完整元数据的角色。
 * @param id 角色标识。
 * @returns 是否为内置角色。
 */
export function isBuiltinPetCharacterId(id: string): id is BuiltinPetCharacterId {
  return Object.prototype.hasOwnProperty.call(builtinPetSeeds, id);
}

/**
 * 按动态标识与可选远程清单构造完整的桌宠展示配置；支持后续新增任意式神模型。
 * @param id 已校验的模型标识。
 * @param remote 可选远程 `pet-catalog.json` 中的对应条目。
 * @returns 可供 3D 渲染器与界面直接使用的角色配置。
 */
export function getPetCharacter(id: PetCharacterId, remote?: PetModelManifestItem): PetCharacter {
  /** base 为内置模板（若命中），remote 字段优先覆盖。 */
  const base = isBuiltinPetCharacterId(id) ? builtinPetSeeds[id] : undefined;
  const seed: PetCharacterSeed = {
    id,
    shikigamiId: remote?.shikigamiId ?? base?.shikigamiId,
    hero: remote?.hero ?? base?.hero ?? id,
    skin: remote?.skin ?? base?.skin ?? '默认',
    badge: remote?.badge ?? base?.badge ?? remote?.rarity ?? '3D',
    rarity: remote?.rarity ?? base?.rarity,
    modelFile: remote?.modelFile ?? base?.modelFile ?? `${id}.glb`,
    portrait: remote?.portrait ?? base?.portrait ?? '',
    description: remote?.description ?? base?.description ?? '陪伴桌前的式神三维形象。',
    replies: remote?.replies?.length
      ? remote.replies
      : (base?.replies ?? ['我在这里陪着你。', '歇一会儿再继续吧。']),
    yaw: remote?.yaw ?? base?.yaw ?? 0.15,
    scale: remote?.scale ?? base?.scale ?? 1,
    floorOffset: remote?.floorOffset ?? base?.floorOffset,
    idleSequence: remote?.idleSequence?.length
      ? remote.idleSequence
      : (base?.idleSequence ?? ['idle', 'watch', 'win']),
    interactions: remote?.interactions?.length
      ? remote.interactions
      : (base?.interactions ?? ['touch_head', 'touch_leg']),
    entrance: remote?.entrance ?? base?.entrance,
    estimatedSizeBytes: remote?.sizeBytes ?? base?.estimatedSizeBytes,
  };
  return attachDynamicModelUrl(seed);
}

/**
 * 校验本机设置或窗口事件中的形象编号（允许动态扩展标识，拒绝空白与路径穿越）。
 * @param value 未知输入。
 * @returns 是否为合法形象标识。
 */
export function isPetCharacterId(value: unknown): value is PetCharacterId {
  return isValidPetModelId(value);
}

/**
 * 从本机已安装模型编号中按默认偏好选出首选桌崽（优先不知火 · 蝶步韶华）。
 * @param installedIds 已安装模型标识列表。
 * @returns 推荐启用的模型标识，列表为空时返回 `null`。
 */
export function pickPreferredPetModelId(installedIds: readonly string[]): PetCharacterId | null {
  if (installedIds.includes(DEFAULT_PET_CHARACTER_ID)) return DEFAULT_PET_CHARACTER_ID;
  return installedIds[0] ?? null;
}
