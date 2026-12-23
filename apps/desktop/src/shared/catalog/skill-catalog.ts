/**
 * @file 合并分片资料；编号是游戏内部类型或技能编号。
 */
import type { SkillNames } from './skill-model';

/** shards 是按角色和技能编号索引的名称分片。 */
const shards = import.meta.glob<SkillNames>('./data/skill-catalog/*.json', {
  eager: true,
  import: 'default',
});
/**
 * catalog：由所有资料分片合并而成的编号索引。
 */
export const skillCatalog: SkillNames = Object.assign({}, ...Object.values(shards));
