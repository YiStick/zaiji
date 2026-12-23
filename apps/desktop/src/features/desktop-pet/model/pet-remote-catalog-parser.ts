/** @file 校验远程 `pet-catalog.json` 模型清单结构，过滤畸形条目以保障图鉴渲染稳定。 */
import type { PetModelManifestItem } from './pet-catalog';
import { isValidPetModelId } from './pet-model-url';

/** 远程 `pet-catalog.json` 清单结构。 */
export interface RemotePetCatalog {
  /** 固定清单结构版本。 */
  version: 1;
  /** 可选清单生成时间（ISO 字符串）。 */
  generatedAt?: string;
  /** 全部可下载模型条目。 */
  models: PetModelManifestItem[];
}

/** SHA-256 十六进制校验格式（允许空串表示开发模式/未发布校验）。 */
const sha256Pattern = /^[a-f0-9]{64}$/i;

/** 提取可选字符串数组字段。@param value 未知字段。@returns 纯字符串数组或 undefined。 */
function optionalStringArray(value: unknown): string[] | undefined {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : undefined;
}

/**
 * 严格校验远程 `pet-catalog.json` 响应，跳过结构异常的单个条目而不污染整份目录。
 * @param raw 已解析的 JSON 未知对象。
 * @returns 校验通过的远程清单。
 */
export function parseRemotePetCatalog(raw: unknown): RemotePetCatalog {
  if (
    typeof raw !== 'object' ||
    raw === null ||
    Array.isArray(raw) ||
    !('version' in raw) ||
    raw.version !== 1 ||
    !('models' in raw) ||
    !Array.isArray(raw.models)
  )
    throw new Error('远程模型清单格式或版本无效。');
  const models: PetModelManifestItem[] = [];
  for (const entry of raw.models) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>;
    if (!isValidPetModelId(item.id)) continue;
    if (typeof item.hero !== 'string' || typeof item.skin !== 'string') continue;
    if (typeof item.assetFile !== 'string' || !/^[A-Za-z0-9._-]+$/.test(item.assetFile)) continue;
    const sizeBytes =
      typeof item.sizeBytes === 'number' && item.sizeBytes >= 0 ? item.sizeBytes : 0;
    const sha256 =
      typeof item.sha256 === 'string' && (item.sha256 === '' || sha256Pattern.test(item.sha256))
        ? item.sha256.toLowerCase()
        : '';
    const version =
      typeof item.version === 'string' && item.version.trim().length > 0
        ? item.version.trim()
        : '1.0.0';
    models.push({
      id: item.id,
      shikigamiId: typeof item.shikigamiId === 'string' ? item.shikigamiId : undefined,
      hero: item.hero.trim(),
      skin: item.skin.trim(),
      badge: typeof item.badge === 'string' ? item.badge : undefined,
      rarity: typeof item.rarity === 'string' ? item.rarity : undefined,
      version,
      assetFile: item.assetFile,
      sizeBytes,
      sha256,
      modelFile: typeof item.modelFile === 'string' ? item.modelFile : undefined,
      portrait: typeof item.portrait === 'string' ? item.portrait : undefined,
      description: typeof item.description === 'string' ? item.description : undefined,
      actionCount: typeof item.actionCount === 'number' ? item.actionCount : undefined,
      yaw: typeof item.yaw === 'number' ? item.yaw : undefined,
      scale: typeof item.scale === 'number' ? item.scale : undefined,
      floorOffset: typeof item.floorOffset === 'number' ? item.floorOffset : undefined,
      entrance: typeof item.entrance === 'string' ? item.entrance : undefined,
      idleSequence: optionalStringArray(item.idleSequence),
      interactions: optionalStringArray(item.interactions),
      replies: optionalStringArray(item.replies),
    });
  }
  const generatedAt =
    'generatedAt' in raw && typeof raw.generatedAt === 'string' ? raw.generatedAt : undefined;
  return { version: 1, generatedAt, models };
}
