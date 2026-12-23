/** @file 动态加载模型的 `animations.json` 动作清单，缺失时优雅回退至内置动作表。 */
import type { PetCharacterId } from '../model/pet-catalog';
import { resolvePetAssetUrl } from '../model/pet-model-url';
import {
  parsePetAnimationsJson,
  petPerformanceGroups,
  type PetAnimationClipInfo,
} from '../model/pet-performances';

/** 将内置动作分组转换为统一的动作详情数组。@param modelId 模型标识。@returns 动作详情列表。 */
function fallbackBuiltinClips(modelId: PetCharacterId): PetAnimationClipInfo[] {
  const { featured, more } = petPerformanceGroups(modelId);
  return [
    ...featured.map((item) => ({ ...item, duration: 0, featured: true })),
    ...more.map((item) => ({ ...item, duration: 0, featured: false })),
  ];
}

/**
 * 尝试从已安装模型目录读取 `animations.json`，解析出带时长的动作列表。
 * 若模型包未携带 `animations.json`（如部分本地开发模型），自动回退至内置清单，不抛出未捕获错误。
 * @param modelId 模型标识。
 * @param signal 可选取消信号。
 * @returns 规范化动作信息列表。
 */
export async function loadPetAnimations(
  modelId: PetCharacterId,
  signal?: AbortSignal,
): Promise<PetAnimationClipInfo[]> {
  try {
    /** url 桌面端走 `petmodel.localhost`，网页端走开发路径。 */
    const url = resolvePetAssetUrl(modelId, 'animations.json');
    const response = await fetch(url, { signal });
    if (!response.ok) return fallbackBuiltinClips(modelId);
    const json: unknown = await response.json();
    const parsed = parsePetAnimationsJson(modelId, json);
    return parsed.length > 0 ? parsed : fallbackBuiltinClips(modelId);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    return fallbackBuiltinClips(modelId);
  }
}
