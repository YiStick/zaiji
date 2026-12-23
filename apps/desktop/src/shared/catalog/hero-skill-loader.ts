/** @file 按式神编号加载所需技能分片，复用并发请求，失败后允许重新加载。 */
import type { SkillDetail } from './skill-model';

/** 构建中包含的技能详情记录，式神编号用于隔离混合分片中的其他角色。 */
export interface HeroSkillDetail extends SkillDetail {
  /** 此条详情实际所属的式神编号。 */
  heroId: string;
}

/**
 * 创建按式神读取资料的加载器；只在被请求时访问对应本地分片。
 * @param index 式神编号与实际分片路径的索引。
 * @param loaders Vite 生成的分片导入函数，成功结果在当前会话复用。
 * @returns 接收 heroId 并返回其全部技能版本的函数，失败请求可重试。
 */
export function createHeroSkillLoader(
  index: Record<string, string[]>,
  loaders: Record<string, () => Promise<HeroSkillDetail[]>>,
) {
  /** pending 按分片路径复用进行中或已完成的请求，避免同页重复解析资料。 */
  const pending = new Map<string, Promise<HeroSkillDetail[]>>();

  /**
   * 导入一个分片，失败时清除缓存，不把一次失败永久固化为缺失资料。
   * @param path 构建索引中的本地分片路径。
   * @returns 分片中的原始记录；路径缺失或导入失败时拒绝任务。
   */
  function loadShard(path: string): Promise<HeroSkillDetail[]> {
    /** existing 是正在进行或已经成功的同一分片请求。 */
    const existing = pending.get(path);
    if (existing) return existing;
    /** loader 是当前分片的导入函数；request 统一捕获同步和异步导入失败。 */
    const loader = Object.hasOwn(loaders, path) ? loaders[path] : undefined;
    const request = Promise.resolve()
      .then(() => {
        if (!loader) throw new Error('技能资料分片未包含在客户端构建中');
        return loader();
      })
      .catch((error: unknown) => {
        pending.delete(path);
        throw error;
      });
    pending.set(path, request);
    return request;
  }

  /**
   * 加载指定式神的详情，未知编号保持没有参考资料，不借用其他式神内容。
   * @param heroId 式神编号，数字和字符串采用同一索引。
   * @returns 该式神的全部觉醒版本，顺序与原始资料分片一致。
   */
  return async function loadHeroDetails(heroId: number | string): Promise<HeroSkillDetail[]> {
    /** id 统一索引口径；records 只来自该式神实际使用的分片。 */
    const id = String(heroId);
    const records = await Promise.all((Object.hasOwn(index, id) ? index[id] : []).map(loadShard));
    return records.flat().filter((record) => String(record.heroId) === id);
  };
}
