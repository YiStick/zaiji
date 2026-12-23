/** @file 阵容配置到御魂计算器的浏览器交接通道，使用 sessionStorage 与自定义事件联动。 */
import {
  decodeLineupHandoff,
  LINEUP_HANDOFF_EVENT,
  LINEUP_HANDOFF_STORAGE_KEY,
} from '../model/lineup-handoff';
import type { LineupHandoffPayload } from '../model/lineup-handoff';

/**
 * 发布一份阵容配装方案到御魂计算器交接通道，并通知已挂载的计算器页面立即接收。
 * @param payload 已构造好的阵容交接载荷。
 * @returns 是否写入成功。
 */
export function publishLineupHandoff(payload: LineupHandoffPayload): boolean {
  const validated = decodeLineupHandoff(payload);
  if (!validated) return false;
  try {
    sessionStorage.setItem(LINEUP_HANDOFF_STORAGE_KEY, JSON.stringify(validated));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(LINEUP_HANDOFF_EVENT, { detail: validated }));
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * 读取当前待接收的阵容交接方案（不清除），供页面展示导入提示条。
 * @returns 合法的交接方案或空。
 */
export function readLineupHandoff(): LineupHandoffPayload | null {
  try {
    const raw = sessionStorage.getItem(LINEUP_HANDOFF_STORAGE_KEY);
    return raw ? decodeLineupHandoff(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/**
 * 清除当前待接收的交接方案，防止重复提示。
 */
export function clearLineupHandoff(): void {
  try {
    sessionStorage.removeItem(LINEUP_HANDOFF_STORAGE_KEY);
  } catch {
    /** 忽略受限环境下的存储异常。 */
  }
}

/**
 * 读取并消费当前交接方案（读后即清）。
 * @returns 合法的交接方案或空。
 */
export function consumeLineupHandoff(): LineupHandoffPayload | null {
  const payload = readLineupHandoff();
  if (payload) clearLineupHandoff();
  return payload;
}

/**
 * 订阅同窗口内新发布的阵容交接事件，返回取消订阅函数。
 * @param listener 收到新交接载荷时的回调。
 * @returns 清理监听的函数。
 */
export function subscribeLineupHandoff(
  listener: (payload: LineupHandoffPayload) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<unknown>).detail;
    const decoded = decodeLineupHandoff(detail) ?? readLineupHandoff();
    if (decoded) listener(decoded);
  };
  window.addEventListener(LINEUP_HANDOFF_EVENT, handler);
  return () => window.removeEventListener(LINEUP_HANDOFF_EVENT, handler);
}
