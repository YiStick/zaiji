/** @file 聚合全量式神图鉴与远程/内置 3D 模型清单，支撑图鉴筛选、多皮肤切换与按需下载展示。 */
import { shikigamiCatalog } from '../../../shared/catalog/shikigami-catalog';
import {
  BUILTIN_PET_CHARACTER_IDS,
  builtinPetSeeds,
  getPetCharacter,
  type PetCharacter,
  type PetCharacterId,
  type PetModelManifestItem,
} from './pet-catalog';
import { petPerformances } from './pet-performances';
import {
  parseRemotePetCatalog,
  sanitizeLocalPetBitmapPath,
  type RemotePetCatalog,
} from './pet-remote-catalog-parser';

export { parseRemotePetCatalog, sanitizeLocalPetBitmapPath, type RemotePetCatalog };

/** 式神图鉴下的单个可下载/已安装 3D 皮肤条目。 */
export interface PetShikigamiSkin {
  /** 模型包唯一标识。 */
  id: PetCharacterId;
  /** 皮肤显示名。 */
  name: string;
  /** 徽标（UR / SP / 典藏 / 初始）。 */
  badge: string;
  /** 陪伴文案。 */
  description: string;
  /** 2D 立绘或头像地址。 */
  portrait: string;
  /** 模型版本号。 */
  version: string;
  /** GitHub Release 中的压缩包文件名。 */
  assetFile: string;
  /** 压缩包字节大小（未拉取远端清单时使用参考估值）。 */
  sizeBytes: number;
  /** 压缩包 SHA-256 摘要，空串表示尚未同步远端校验信息。 */
  sha256: string;
  /** 已知可用动作数。 */
  actionCount: number;
  /** 完整 3D 角色渲染配置。 */
  character: PetCharacter;
  /** 关联的原始远程清单项（若已拉取）。 */
  manifest?: PetModelManifestItem;
}

/** 全式神图鉴中的单个式神卡片数据。 */
export interface PetShikigamiEntry {
  /** 式神唯一图鉴编号（对应 `shikigamiCatalog` 键或补充编号）。 */
  shikigamiId: string;
  /** 式神名称。 */
  name: string;
  /** 式神稀有度（UR / SP / SSR / SR / R / N / 呱 / 素材）。 */
  rarity: string;
  /** 本地 2D 头像路径。 */
  avatar: string;
  /** 该式神名下已推出 3D 模型的皮肤列表；为空时界面展示「敬请期待」。 */
  skins: PetShikigamiSkin[];
  /** 是否已有可下载或已安装的 3D 模型。 */
  hasModel: boolean;
}

/** 图鉴稀有度标准排序优先级。 */
const PET_RARITY_ORDER = ['UR', 'SP', 'SSR', 'SR', 'R', 'N', '呱', '素材'] as const;

/** 计算稀有度排序权重，未知稀有度排在末尾。@param rarity 稀有度文本。@returns 排序序号。 */
function rarityRank(rarity: string): number {
  const index = PET_RARITY_ORDER.indexOf(rarity as (typeof PET_RARITY_ORDER)[number]);
  return index >= 0 ? index : PET_RARITY_ORDER.length;
}

/** 将单个模型清单项转换为皮肤展示条目。@param id 模型标识。@param remote 可选远程清单。@returns 皮肤对象。 */
function toShikigamiSkin(id: PetCharacterId, remote?: PetModelManifestItem): PetShikigamiSkin {
  const character = getPetCharacter(id, remote);
  const knownActions = petPerformances(id).length;
  return {
    id,
    name: character.skin,
    badge: character.badge,
    description: character.description,
    portrait: character.portrait,
    version: remote?.version ?? '1.0.0',
    assetFile: remote?.assetFile ?? `${id}.zip`,
    sizeBytes: remote?.sizeBytes ?? character.estimatedSizeBytes ?? 0,
    sha256: remote?.sha256 ?? '',
    actionCount: remote?.actionCount ?? knownActions,
    character,
    manifest: remote,
  };
}

/**
 * 合并全量 282 位式神本地图鉴、内置三款模型以及可选远程 `pet-catalog.json`，输出完整图鉴列表。
 * @param remoteCatalog 可选已拉取的远程模型清单。
 * @returns 排序后的式神图鉴数组（含已有 3D 模型条目与未上架「敬请期待」条目）。
 */
export function buildPetShikigamiCatalog(
  remoteCatalog?: RemotePetCatalog | null,
): PetShikigamiEntry[] {
  const entryMap = new Map<string, PetShikigamiEntry>();
  const nameIndex = new Map<string, string>();
  for (const [shikigamiId, info] of Object.entries(shikigamiCatalog)) {
    const heroName = info.name?.trim() || shikigamiId;
    entryMap.set(shikigamiId, {
      shikigamiId,
      name: heroName,
      rarity: info.rarity?.trim() || '其他',
      avatar: info.avatar?.trim() || '',
      skins: [],
      hasModel: false,
    });
    if (!nameIndex.has(heroName)) nameIndex.set(heroName, shikigamiId);
  }
  const remoteMap = new Map<string, PetModelManifestItem>();
  for (const item of remoteCatalog?.models ?? []) remoteMap.set(item.id, item);

  function attachSkin(id: PetCharacterId, remote?: PetModelManifestItem): void {
    const skin = toShikigamiSkin(id, remote);
    const targetId =
      skin.character.shikigamiId ??
      nameIndex.get(skin.character.hero) ??
      `custom-${skin.character.id}`;
    let entry = entryMap.get(targetId);
    if (!entry) {
      entry = {
        shikigamiId: targetId,
        name: skin.character.hero,
        rarity: skin.character.rarity ?? skin.badge,
        avatar: skin.portrait,
        skins: [],
        hasModel: false,
      };
      entryMap.set(targetId, entry);
      nameIndex.set(entry.name, targetId);
    }
    if (!entry.skins.some((existing) => existing.id === skin.id)) {
      entry.skins.push(skin);
      entry.hasModel = true;
    }
  }

  for (const id of BUILTIN_PET_CHARACTER_IDS) {
    attachSkin(id, remoteMap.get(id));
    remoteMap.delete(id);
  }
  for (const extra of remoteMap.values()) attachSkin(extra.id, extra);

  return Array.from(entryMap.values()).sort((a, b) => {
    if (a.hasModel !== b.hasModel) return a.hasModel ? -1 : 1;
    const rankDiff = rarityRank(a.rarity) - rarityRank(b.rarity);
    if (rankDiff !== 0) return rankDiff;
    const numA = Number(a.shikigamiId);
    const numB = Number(b.shikigamiId);
    if (Number.isFinite(numA) && Number.isFinite(numB)) return numA - numB;
    return a.name.localeCompare(b.name, 'zh-Hans-CN');
  });
}

/** 从全式神图鉴中提取所有已推出 3D 模型的皮肤平铺列表。@param entries 完整图鉴。@returns 皮肤数组。 */
export function listAllPetSkins(entries: readonly PetShikigamiEntry[]): PetShikigamiSkin[] {
  return entries.flatMap((entry) => entry.skins);
}

/** 快捷获取内置三款角色的默认种子数量。@returns 内置模型数量。 */
export function builtinPetSeedCount(): number {
  return Object.keys(builtinPetSeeds).length;
}

/**
 * 解析当前桌崽式神在圆心枢轴展示的本地原版头像路径。
 * 优先取本地式神图鉴的正方形原版头像（五官清晰），无图鉴头像时回退角色本地立绘，仍为空时返回空串由默认图标兜底。
 * @param character 桌崽角色标识。
 * @returns 本地静态资源路径或空串。
 */
export function resolvePetCharacterAvatar(character: PetCharacterId): string {
  /** info 为角色元数据，包含关联图鉴编号、式神名称与本地立绘路径。 */
  const info = getPetCharacter(character);
  if (info.shikigamiId) {
    const byId = sanitizeLocalPetBitmapPath(shikigamiCatalog[info.shikigamiId]?.avatar);
    if (byId) return byId;
  }
  const heroName = info.hero.trim();
  if (heroName) {
    for (const entry of Object.values(shikigamiCatalog)) {
      const candidate =
        entry.name?.trim() === heroName ? sanitizeLocalPetBitmapPath(entry.avatar) : undefined;
      if (candidate) return candidate;
    }
  }
  return sanitizeLocalPetBitmapPath(info.portrait) ?? '';
}
