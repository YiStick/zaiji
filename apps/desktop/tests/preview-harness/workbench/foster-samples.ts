/** @file 寄养累计的虚构展示样本，覆盖有积累、真实零值的呈现及未读取三种状态。 */
import type { FosterIncome } from '../../../src/features/workbench/model/types';

/** 按示例角色隔离资源；数值为人工构造，不保存真实角色的探测结果。 */
export const previewFosterIncomes: Readonly<Record<string, FosterIncome | null>> = {
  'sample-main': { jade: 1288, energy: 624 },
  'sample-alt': { jade: 0, energy: 0 },
  'sample-new': null,
};
