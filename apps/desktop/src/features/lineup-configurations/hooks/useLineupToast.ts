/**
 * @file 轻量悬浮提示状态 Hook，自动清理计时器防止卸载后泄漏。
 */
import { useCallback, useEffect, useRef, useState } from 'react';

/** 管理 2.4 秒自动消失的操作反馈文案。@returns 当前文案与触发函数。 */
export function useLineupToast(): {
  readonly toast: string | null;
  readonly showToast: (message: string) => void;
} {
  /** toast 保存当前可见文案；timerRef 记录自动关闭计时器句柄。 */
  const [toast, setToast] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  return { toast, showToast };
}
