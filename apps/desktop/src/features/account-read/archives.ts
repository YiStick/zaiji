/** @file 档案设置的公共领域入口，供设置页复用纯规则与状态类型。 */
import type { useArchives } from './hooks/useArchives';
export { excessArchiveIds, validArchiveLimit } from './model/archive-retention';
/** 档案控制器由应用唯一持有，设置页不会创建另一份状态。 */
export type ArchiveController = ReturnType<typeof useArchives>;
