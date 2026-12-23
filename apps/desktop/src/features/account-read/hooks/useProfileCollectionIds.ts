/** @file 在角色档案需要展示图鉴进度时同步公共式神名单。 */
import { useEffect, useState } from 'react';
import {
  currentProfileCollectionIds,
  refreshProfileCollectionIds,
} from '../services/profile-collection-roster';

/** 档案页持续打开时每小时检查一次缓存时效，是否联网由同步服务决定。 */
const RECHECK_INTERVAL_MS = 60 * 60 * 1000;

/**
 * 为页面上的角色卡片提供同一份图鉴范围。
 * @param enabled 当前是否有读取过图鉴的卡片。
 * @returns 可立即显示的图鉴范围，成功同步后触发更新。
 */
export function useProfileCollectionIds(enabled: boolean): ReadonlySet<string> {
  /** collectionIds 初始使用本地范围，刷新成功后由所有卡片共用。 */
  const [collectionIds, setCollectionIds] = useState(currentProfileCollectionIds);
  useEffect(() => {
    if (!enabled) return;
    /** active 防止页面离开后更新已卸载的组件。 */
    let active = true;
    /** 查询可用范围，等待同步时保留已有的图鉴进度。@returns 无返回值。 */
    const refresh = () => {
      void refreshProfileCollectionIds().then((ids) => {
        if (active) setCollectionIds(ids);
      });
    };
    refresh();
    window.addEventListener('focus', refresh);
    /** timer 在页面挂载时定期检查，卸载时与焦点监听一起清理。 */
    const timer = window.setInterval(refresh, RECHECK_INTERVAL_MS);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      window.clearInterval(timer);
    };
  }, [enabled]);
  return collectionIds;
}
