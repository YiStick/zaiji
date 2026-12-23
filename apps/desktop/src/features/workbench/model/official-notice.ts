/** @file 官网公告的展示协议、地址、LBS 活动摘录与本地缓存校验。 */
import { validDay } from '../../../shared/time/beijing-date';

/** 网易《阴阳师》官网维护公告目录。 */
export const OFFICIAL_NOTICE_INDEX = 'https://yys.163.com/news/update/';

/** 公告原文的标题、发布时间和唯一地址，日期按北京时间记为 YYYY-MM-DD。 */
export interface OfficialNoticeEntry {
  /** 目录标题和官网详情地址。 */
  readonly title: string;
  readonly url: string;
  /** 文章发布日期，与实际维护日分开。 */
  readonly published: string;
}

/** 只保留公告中同时注明活动名称、开始日期和奖励的段落。 */
export interface OfficialActivityExcerpt {
  /** 原标题及其中标明的活动名称，用于匹配日历。 */
  readonly names: readonly string[];
  /** 公告写明的开始日期。 */
  readonly start: string;
  /** 原文中的奖励或收益描述，保留获取条件。 */
  readonly rewards: readonly string[];
}

/** 从官网维护公告中提取的 LBS / 现世鬼王 / 线下活动信息。 */
export interface OfficialLbsEvent {
  /** 活动标题。 */
  readonly title: string;
  /** 开始日期（YYYY-MM-DD）。 */
  readonly start: string;
  /** 结束日期（YYYY-MM-DD，单日或未注明时省略）。 */
  readonly end?: string;
  /** 可定位的具体展馆或城市地标列表（全国多门店等泛称不入此列表）。 */
  readonly locations: readonly string[];
  /** 简短的地点范围说明，供全国多门店或补充提示展示。 */
  readonly detail?: string;
}

/** 经过解析和校验的正式服维护公告。 */
export interface OfficialNotice extends OfficialNoticeEntry {
  /** 维护日期决定公告属于哪一周。 */
  readonly maintenance: string;
  /** 有明确期次和奖励说明的活动段落。 */
  readonly activities: readonly OfficialActivityExcerpt[];
  /** 公告中解析到的 LBS / 线下活动（旧缓存无此字段时向后兼容）。 */
  readonly lbsEvents?: readonly OfficialLbsEvent[];
}

/** 最多保留八期公告，用于查看跨周活动。 */
export const MAX_CACHED_NOTICES = 8;
/** 每个活动最多保留三条、每条 180 字的条件说明。 */
export const MAX_REWARD_LINES = 3;
export const MAX_REWARD_LENGTH = 180;
/** 单篇公告最多保留的 LBS 活动与单活动地点上限。 */
export const MAX_LBS_EVENTS = 8;
export const MAX_LBS_LOCATIONS = 12;

/** 查找经核实的公告栏目日期及链接。@param href 官网目录内的链接。@returns 可请求的详情地址及发布日期。 */
export function officialNoticeUrl(href: string): { url: string; published: string } | null {
  try {
    const url = new URL(href, OFFICIAL_NOTICE_INDEX);
    const path = url.pathname.match(
      /^\/news\/update\/(\d{4})(\d{2})(\d{2})\/23024_\d{1,12}\.html$/,
    );
    if (
      url.origin !== 'https://yys.163.com' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !path
    )
      return null;
    const published = [path[1], path[2], path[3]].join('-');
    return validDay(published) ? { url: url.href, published } : null;
  } catch {
    return null;
  }
}

/** 识别正式服常规维护公告。@param title 官网标题。@returns 是否为正式服维护公告。 */
export function isMaintenanceTitle(title: string): boolean {
  return /维护(?:更新)?公告/.test(title) && !/体验服|测试服/.test(title);
}

/** 校验简短的非空正文。@param value 未知缓存字段。@returns 可展示的有界字符串判定。 */
function isExcerptLine(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_REWARD_LENGTH && Boolean(value.trim());
}

/** 校验活动段落。@param value 未知缓存字段。@returns 可按名称和期次匹配的段落判定。 */
function isActivityExcerpt(value: unknown): value is OfficialActivityExcerpt {
  return (
    typeof value === 'object' &&
    value !== null &&
    'names' in value &&
    Array.isArray(value.names) &&
    value.names.length >= 1 &&
    value.names.length <= 8 &&
    value.names.every(isExcerptLine) &&
    'start' in value &&
    validDay(value.start) &&
    'rewards' in value &&
    Array.isArray(value.rewards) &&
    value.rewards.length >= 1 &&
    value.rewards.length <= MAX_REWARD_LINES &&
    value.rewards.every(isExcerptLine)
  );
}

/** 校验单条 LBS 活动记录。@param value 未知缓存字段。@returns 合法的 LBS 活动判定。 */
function isOfficialLbsEvent(value: unknown): value is OfficialLbsEvent {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  if (!isExcerptLine(item.title) || !validDay(item.start)) return false;
  if (item.end !== undefined && (!validDay(item.end) || item.end < item.start)) return false;
  if (
    !Array.isArray(item.locations) ||
    item.locations.length > MAX_LBS_LOCATIONS ||
    !item.locations.every(isExcerptLine)
  )
    return false;
  if (item.detail !== undefined && !isExcerptLine(item.detail)) return false;
  return item.locations.length > 0 || item.detail !== undefined;
}

/** 校验缓存中的单篇公告（向后兼容缺少 lbsEvents 的旧缓存）。@param value 未知记录。@returns 可还原的官网公告判定。 */
export function isOfficialNotice(value: unknown): value is OfficialNotice {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('title' in value) ||
    !isExcerptLine(value.title) ||
    !isMaintenanceTitle(value.title) ||
    !('url' in value) ||
    typeof value.url !== 'string' ||
    !('published' in value) ||
    !validDay(value.published) ||
    !('maintenance' in value) ||
    !validDay(value.maintenance) ||
    !('activities' in value) ||
    !Array.isArray(value.activities) ||
    !value.activities.every(isActivityExcerpt)
  )
    return false;
  const record = value as Record<string, unknown>;
  if (
    record.lbsEvents !== undefined &&
    (!Array.isArray(record.lbsEvents) ||
      record.lbsEvents.length > MAX_LBS_EVENTS ||
      !record.lbsEvents.every(isOfficialLbsEvent))
  )
    return false;
  const source = officialNoticeUrl(value.url);
  return source?.url === value.url && source.published === value.published;
}
