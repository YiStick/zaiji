/** @file 工作台读取协议：未领取寄养累计与公共活动时间，缺失值保留为未知。 */

import type { FosterRecordEntry } from '@zaiji/game-assets';

/** 全部奖励记录校验通过后的累计，不包含账号余额或尚未结算的预计收益。 */
export interface FosterIncome {
  /** 累计未领取勾玉个数和体力点数，均为非负安全整数。 */
  readonly jade: number;
  readonly energy: number;
}

/** 读取器原始输出的纸人手札单条寄养记录（snake_case 协议）。 */
export interface RawFosterRecordEntry {
  readonly uid: string;
  readonly name?: string | null;
  readonly level?: number | null;
  readonly timestamp: number;
  readonly card_item_id?: number | null;
  readonly card_name?: string | null;
  readonly card_star?: number | null;
  readonly jade?: number;
  readonly energy?: number;
  readonly exp?: number;
}

/** 读取器原始输出的纸人手札寄养记录集合。 */
export interface RawFosterRecords {
  readonly my_records: readonly RawFosterRecordEntry[];
  readonly friend_records: readonly RawFosterRecordEntry[];
}

/** 前端校验归一化后的纸人手札寄养记录集合。 */
export interface FosterRecords {
  readonly myRecords: readonly FosterRecordEntry[];
  readonly friendRecords: readonly FosterRecordEntry[];
}

/** 公共配置的固定日期活动，不代表当前账号具备参与资格。 */
export interface VersionActivity {
  /** 公共配置唯一编号及活动名称。 */
  readonly id: string;
  readonly title: string;
  /** 经核实的展示分组；缺少分类证据时保留活动总览。 */
  readonly category: '版本活动' | '外观上架' | '精彩活动' | '活动总览';
  /** 北京时间起止日期，YYYY-MM-DD，包含首尾日期。 */
  readonly start: string;
  readonly end: string;
  /** 北京时间起止时刻，HH:mm。 */
  readonly startTime: string;
  readonly endTime: string;
}
