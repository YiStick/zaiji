/** @file 校验新旧账号快照中的工作台字段，保留未读取、失败、零值与空日历的不同语义。 */
import type { FosterRecordEntry } from '@zaiji/game-assets';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import type { FosterIncome, FosterRecords, VersionActivity } from './types';
import { validDay } from './workbench-clock';

/** 独立分类的读取值及面向用户的失败说明。 */
export interface SnapshotField<T> {
  /** 只有完整校验通过才提供值；null 表示不可使用。 */
  readonly value: T | null;
  /** 空字符串表示未读取或成功，具体语义由 value 区分。 */
  readonly error: string;
}

/** 校验资源数量。@param value 不确定的读取字段。@returns 是否为非负安全整数。 */
function validAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** 提取寄养累计。@param snapshot 当前账号或旧档案。@returns 不将失败和缺失当作零的累计状态。 */
export function fosterIncomeFromSnapshot(
  snapshot: AccountSnapshot | null,
): SnapshotField<FosterIncome> {
  /** income 保持外部不确定类型；分类报错时不使用可能存在的部分结果。 */
  const income: unknown = snapshot?.unclaimed_foster_reward;
  if (snapshot?.errors?.unclaimed_foster_reward)
    return { value: null, error: '寄养累计读取失败，请重新读取当前角色。' };
  if (income == null) return { value: null, error: '' };
  if (
    typeof income !== 'object' ||
    !('jade' in income) ||
    !('energy' in income) ||
    !validAmount(income.jade) ||
    !validAmount(income.energy)
  )
    return { value: null, error: '寄养累计数据格式无效，请重新读取当前角色。' };
  return { value: { jade: income.jade, energy: income.energy }, error: '' };
}

/** 校验并归一化单条寄养记录，非法结构返回 null。 */
function parseFosterEntry(value: unknown): FosterRecordEntry | null {
  if (typeof value !== 'object' || value === null) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.uid !== 'string' || !row.uid.trim()) return null;
  if (!validAmount(row.timestamp) || row.timestamp <= 0) return null;
  const optText = (v: unknown): string | null =>
    typeof v === 'string' && v.trim() ? v.trim() : null;
  const optPosInt = (v: unknown): number | null => (validAmount(v) && v > 0 ? v : null);
  return {
    uid: row.uid.trim(),
    name: optText(row.name),
    level: optPosInt(row.level),
    timestamp: row.timestamp,
    cardItemId: optPosInt(row.card_item_id),
    cardName: optText(row.card_name),
    cardStar: optPosInt(row.card_star),
    jade: validAmount(row.jade) ? row.jade : undefined,
    energy: validAmount(row.energy) ? row.energy : undefined,
    exp: validAmount(row.exp) ? row.exp : undefined,
  };
}

/** 提取纸人手札寄养记录。@param snapshot 当前账号或旧档案。@returns 保留未读取、失败与空列表的独立语义。 */
export function fosterRecordsFromSnapshot(
  snapshot: AccountSnapshot | null,
): SnapshotField<FosterRecords> {
  const raw: unknown = snapshot?.foster_records;
  if (snapshot?.errors?.foster_records) {
    return { value: null, error: '寄养记录读取失败，请重新读取当前角色。' };
  }
  if (raw == null) return { value: null, error: '' };
  if (typeof raw !== 'object' || !('my_records' in raw) || !('friend_records' in raw)) {
    return { value: null, error: '寄养记录数据格式无效，请重新读取当前角色。' };
  }
  const obj = raw as { my_records: unknown; friend_records: unknown };
  if (!Array.isArray(obj.my_records) || !Array.isArray(obj.friend_records)) {
    return { value: null, error: '寄养记录数据格式无效，请重新读取当前角色。' };
  }
  const myRecords = obj.my_records.map(parseFosterEntry);
  const friendRecords = obj.friend_records.map(parseFosterEntry);
  if (myRecords.some((item) => item === null) || friendRecords.some((item) => item === null)) {
    return { value: null, error: '寄养记录包含损坏条目，请重新读取当前角色。' };
  }
  return {
    value: {
      myRecords: myRecords as FosterRecordEntry[],
      friendRecords: friendRecords as FosterRecordEntry[],
    },
    error: '',
  };
}

/** 校验单个活动。@param value 外部活动条目。@returns 是否有完整、合法的起止时刻。 */
function isActivity(value: unknown): value is VersionActivity {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('id' in value) ||
    typeof value.id !== 'string' ||
    !value.id.trim() ||
    !('title' in value) ||
    typeof value.title !== 'string' ||
    !value.title.trim() ||
    !('category' in value) ||
    !['版本活动', '外观上架', '精彩活动', '活动总览'].includes(String(value.category)) ||
    !('start' in value) ||
    !validDay(value.start) ||
    !('end' in value) ||
    !validDay(value.end) ||
    !('startTime' in value) ||
    typeof value.startTime !== 'string' ||
    !('endTime' in value) ||
    typeof value.endTime !== 'string'
  )
    return false;
  return (
    /^([01]\d|2[0-3]):[0-5]\d$/.test(value.startTime) &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(value.endTime) &&
    `${value.start}T${value.startTime}` <= `${value.end}T${value.endTime}`
  );
}

/** 提取完整活动列表。@param snapshot 当前快照。@returns 空数组表示已读空结果，损坏条目不会被悄悄忽略。 */
export function activitiesFromSnapshot(
  snapshot: AccountSnapshot | null,
): SnapshotField<readonly VersionActivity[]> {
  /** activities 不因 TypeScript 类型而跳过历史数据校验。 */
  const activities: unknown = snapshot?.activity_calendar;
  if (snapshot?.errors?.activity_calendar)
    return { value: null, error: '活动时间读取失败，请重新读取当前角色。' };
  if (activities == null) return { value: null, error: '' };
  if (
    !Array.isArray(activities) ||
    !activities.every(isActivity) ||
    new Set(activities.map((activity) => activity.id)).size !== activities.length
  )
    return { value: null, error: '活动时间数据不完整，请重新读取当前角色。' };
  return { value: activities, error: '' };
}
