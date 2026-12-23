/** @file 按整分钟或北京自然日更新时钟，窗口恢复时同步系统时间。 */
import { useEffect, useState } from 'react';
import { beijingDay, untilBeijingMidnight } from '../time/beijing-date';

/** 时钟每分钟对齐一次，单位毫秒。 */
const minuteMs = 60_000;

/**
 * 提供对齐业务边界的时钟。
 * @param frequency 日程默认按分钟更新，只有自然日的界面使用日更新。
 * @returns 最近更新时间的 Unix 毫秒值及北京自然日。
 */
export function useBeijingClock(frequency: 'minute' | 'day' = 'minute') {
  /** now 作为日程状态的时间来源，恢复显示后重新读取系统时钟。 */
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    /** timer 在本轮更新频率的下一边界触发。 */
    let timer: ReturnType<typeof setTimeout>;
    /** 同步当前时刻并安排下一次更新。@returns 无返回值。 */
    function update(): void {
      clearTimeout(timer);
      /** current 是本轮用于计算日期和下次触发时间的同一时刻。 */
      const current = Date.now();
      setNow(current);
      /** delay 从同一个系统时刻计算，避免更新时间和触发边界不一致。 */
      const delay =
        frequency === 'day' ? untilBeijingMidnight(current) : minuteMs - (current % minuteMs);
      timer = setTimeout(update, delay);
    }
    update();
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [frequency]);
  return { now, today: beijingDay(now) };
}
