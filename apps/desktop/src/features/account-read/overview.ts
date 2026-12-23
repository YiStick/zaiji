/** @file 账号概览的跨功能公共入口；读取状态只导出类型，不提前加载资产资料。 */
import type { useAccountRead } from './hooks/useAccountRead';
export { AccountOverview } from './components/AccountOverview';
export { accountKey } from './model/archive-model';
/** 应用持有的读取状态，计算页仅消费快照与选择操作。 */
export type AccountReadState = ReturnType<typeof useAccountRead>;
