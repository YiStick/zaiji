/** @file 监听并接收来自「阵容配置」页面的御魂配装交接方案。 */
import { useCallback, useEffect, useState } from 'react';
import type { LineupHandoffPayload } from '../model/lineup-handoff';
import {
  clearLineupHandoff,
  consumeLineupHandoff,
  readLineupHandoff,
  subscribeLineupHandoff,
} from '../services/lineup-handoff';

/**
 * 订阅阵容交接通道，保持待接收方案直至用户确认导入或忽略。
 * @returns 当前待接收方案及消费/忽略动作。
 */
export function useLineupHandoff() {
  const [pending, setPending] = useState<LineupHandoffPayload | null>(() => readLineupHandoff());

  useEffect(() => {
    const syncInitial = readLineupHandoff();
    if (syncInitial) setPending(syncInitial);
    return subscribeLineupHandoff((payload) => {
      setPending(payload);
    });
  }, []);

  /** 消费并清空当前交接载荷。@returns 被消费的交接载荷。 */
  const consume = useCallback((): LineupHandoffPayload | null => {
    const payload = consumeLineupHandoff() ?? pending;
    setPending(null);
    return payload;
  }, [pending]);

  /** 忽略并清空当前提示条。 */
  const dismiss = useCallback((): void => {
    clearLineupHandoff();
    setPending(null);
  }, []);

  return { pending, consume, dismiss };
}
