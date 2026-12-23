/** @file 工作台清单和视图契约，资源与活动时间复用跨语言协议。 */
export type {
  FosterIncome,
  FosterRecords,
  VersionActivity,
} from '../../../shared/types/workbench-types';

/** 手动记录周期，不代表已从游戏读取完成状态。 */
export type TaskPeriod = 'daily' | 'weekly';
/** 每次只显示当前标签，默认每日任务。 */
export type WorkbenchView = TaskPeriod | 'version' | 'foster';

/** 从用户提供的攻略整理的清单条目。 */
export interface WorkbenchTask {
  /** 跨周期唯一的任务编号。 */
  readonly id: string;
  /** 精简名称和入口提示。 */
  readonly title: string;
  readonly detail: string;
  /** 优先级或执行方式。 */
  readonly tag: string;
}
