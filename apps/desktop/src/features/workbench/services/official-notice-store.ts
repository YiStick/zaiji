/** @file 每周同步官网维护公告，合并并发请求并保留最近有效结果。 */
import { beijingDay, shiftDate, weekStart } from '../../../shared/time/beijing-date';
import { isOfficialNotice, MAX_CACHED_NOTICES } from '../model/official-notice';
import type { OfficialNotice } from '../model/official-notice';

/** 周三自动检查的北京时间，时刻与公告栏文案共用。 */
export const OFFICIAL_NOTICE_CHECK_TIME = '07:00';

/** 本周公告暂未发布或官网不可用时，每隔四小时再检查。 */
const RETRY_DELAY_MS = 4 * 60 * 60 * 1000;

/** 只缓存公共公告与最近一次成功检查，时间戳使用 Unix 毫秒。 */
interface NoticeCache {
  /** 最新发布的公告在前。 */
  readonly notices: readonly OfficialNotice[];
  /** 最近一次读到有效目录和正文的时刻。 */
  readonly checkedAt: number | null;
}

/** 检查失败及尚未发布时仍展示上次成功的公告。 */
export interface OfficialNoticeState extends NoticeCache {
  /** idle 表示已恢复缓存或已读到当期；waiting 表示目录仍只有旧公告。 */
  readonly phase: 'idle' | 'checking' | 'waiting' | 'failed';
}

/** 应用与浏览器预览共享的订阅和检查入口。 */
export interface OfficialNoticeStore {
  /** 订阅变更，返回解除订阅方法。 */
  readonly subscribe: (listener: () => void) => () => void;
  /** 返回同一份稳定快照，更新时才替换。 */
  readonly getSnapshot: () => OfficialNoticeState;
  /** force 为用户手动检查，可跳过间隔，仍会合并进行中的请求。 */
  readonly refresh: (force?: boolean) => Promise<void>;
}

/** 计算最近一次已到点的更新时间。@param now Unix 毫秒。@returns 该期周一和周三检查的时间戳。 */
function checkSlot(now: number): { monday: string; dueAt: number } {
  /** currentMonday 是北京自然周起点，clock 为本周和上周共用的检查时刻。 */
  const currentMonday = weekStart(beijingDay(now));
  const clock = `T${OFFICIAL_NOTICE_CHECK_TIME}:00+08:00`;
  /** currentDueAt 是这周三的检查时间戳。 */
  const currentDueAt = Date.parse(shiftDate(currentMonday, 2) + clock);
  if (now >= currentDueAt) return { monday: currentMonday, dueAt: currentDueAt };
  /** previousMonday 用于应用错过上周、且本周还未到点的情况。 */
  const previousMonday = shiftDate(currentMonday, -7);
  return {
    monday: previousMonday,
    dueAt: Date.parse(shiftDate(previousMonday, 2) + clock),
  };
}

/** 恢复最近有效缓存。@param key 本地缓存键；浏览器示例不保存。@returns 已校验的公告和时间。 */
function restoreCache(key: string | undefined): NoticeCache {
  /** empty 在没有缓存、旧格式损坏或存储不可用时使用。 */
  const empty: NoticeCache = { notices: [], checkedAt: null };
  if (!key) return empty;
  try {
    /** value 只有日期、来源和公告条目均校验通过时才使用。 */
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (
      typeof value === 'object' &&
      value !== null &&
      'notices' in value &&
      Array.isArray(value.notices) &&
      value.notices.length > 0 &&
      value.notices.length <= MAX_CACHED_NOTICES &&
      value.notices.every(isOfficialNotice) &&
      'checkedAt' in value &&
      typeof value.checkedAt === 'number' &&
      Number.isSafeInteger(value.checkedAt) &&
      value.checkedAt > 0
    )
      return { notices: value.notices, checkedAt: value.checkedAt };
  } catch {
    // 本地存储不可用时继续按当前会话检查。
  }
  return empty;
}

/** 维护一份公告数据。@param load 获取并校验官网目录及正文。@param key 可选的持久化键。@returns 工作台订阅入口。 */
export function createOfficialNoticeStore(
  load: () => Promise<OfficialNotice>,
  key?: string,
): OfficialNoticeStore {
  /** snapshot、listeners 共享已验证的结果和已挂载的公告面板。 */
  let snapshot: OfficialNoticeState = { ...restoreCache(key), phase: 'idle' };
  const listeners = new Set<() => void>();
  /** pending 合并后台和手动检查；lastAttempt 控制失败后的退避。 */
  let pending: Promise<void> | undefined;
  let lastAttempt = 0;

  /** 通知面板更新。@param next 新的完整快照。@returns 无。 */
  function publish(next: OfficialNoticeState): void {
    snapshot = next;
    listeners.forEach((listener) => listener());
  }

  /** 完成一次检查并保存缓存。@param monday 发起检查时对应期次的周一。@returns 检查任务。 */
  async function request(monday: string): Promise<void> {
    try {
      /** notice 是通过格式验证的官网条目，同一篇更新时替换旧的缓存。 */
      const notice = await load();
      /** notices 去重并排序，官网返回旧目录时保留此前已同步的新公告。 */
      const notices = [notice, ...snapshot.notices.filter((cached) => cached.url !== notice.url)]
        .sort((left, right) => right.published.localeCompare(left.published))
        .slice(0, MAX_CACHED_NOTICES);
      /** cache 只写成功结果；后续失败仍可恢复最近完整的一次公告。 */
      const cache = { notices, checkedAt: Date.now() };
      if (key) {
        try {
          localStorage.setItem(key, JSON.stringify(cache));
        } catch {
          // 存储不可写时，本次会话仍能使用已核实公告。
        }
      }
      /** hasCurrentNotice 允许本次目录读到过时内容时继续使用已缓存的当期公告。 */
      const hasCurrentNotice = notices.some((item) => item.maintenance >= monday);
      publish({ ...cache, phase: hasCurrentNotice ? 'idle' : 'waiting' });
    } catch {
      publish({ ...snapshot, phase: 'failed' });
    }
  }

  /** 根据北京周三检查窗口判断是否需更新。@param force 手动检查。@returns 当前请求完成时解析。 */
  async function refresh(force = false): Promise<void> {
    if (pending) return pending;
    /** now 和 slot 分别表示本次检查时刻、最近一次已经到期的周三。 */
    const now = Date.now();
    const slot = checkSlot(now);
    /** completed 表示本期已有有效公告且在本期检查时间后校验过。 */
    const completed =
      snapshot.phase !== 'failed' &&
      snapshot.checkedAt !== null &&
      snapshot.checkedAt >= slot.dueAt &&
      snapshot.checkedAt <= now &&
      snapshot.notices.some((notice) => notice.maintenance >= slot.monday);
    /** coolingDown 限制本期无公告或请求失败后的自动重试频率。 */
    const coolingDown =
      lastAttempt >= slot.dueAt && now >= lastAttempt && now - lastAttempt < RETRY_DELAY_MS;
    if (!force && (completed || coolingDown)) return;
    lastAttempt = now;
    pending = Promise.resolve()
      .then(() => request(slot.monday))
      .finally(() => {
        pending = undefined;
      });
    publish({ ...snapshot, phase: 'checking' });
    return pending;
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    refresh,
  };
}
