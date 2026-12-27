/** @file 管理桌崽三档渲染精度状态、异步持久化与跨窗口实时同步。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_PET_RENDER_PRECISION,
  normalizePetRenderPrecision,
  type PetRenderPrecision,
} from '../model/pet-render-precision';
import {
  readDesktopPetRenderPrecision,
  subscribeDesktopPetRenderPrecision,
  writeDesktopPetRenderPrecision,
} from '../services/pet-render-precision-bridge';

/**
 * 在主窗口桌崽页与独立桌宠窗口中共享的三档渲染精度 Hook。
 * @returns 当前精度档位、就绪与保存状态、错误信息及切换方法。
 */
export function usePetRenderPrecision() {
  /** precision 默认中档（均衡），待异步读取或事件广播后平滑同步。 */
  const [precision, setPrecisionState] = useState<PetRenderPrecision>(DEFAULT_PET_RENDER_PRECISION);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** revision 防止初始化读取或旧保存响应覆盖较新的跨窗口事件或用户切换；pendingWrites 跟踪在途写入数。 */
  const revision = useRef(0);
  const pendingWrites = useRef(0);
  const activeRef = useRef(true);

  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
    };
  }, []);

  useEffect(() => {
    /** disposed 使用每轮 effect 闭包独立布尔值，确保 StrictMode 双挂载首次订阅迟到就绪时必调 stop()。 */
    let disposed = false;
    /** restoringAt 记录挂载时序号，避免覆盖挂载后发生的新切换。 */
    const restoringAt = revision.current;
    let unsubscribe: (() => void) | undefined;

    void subscribeDesktopPetRenderPrecision((next) => {
      if (disposed) return;
      revision.current += 1;
      setPrecisionState(next);
      setError('');
    })
      .then(async (stop) => {
        if (disposed) {
          stop();
          return;
        }
        unsubscribe = stop;
        const saved = await readDesktopPetRenderPrecision();
        if (!disposed && revision.current === restoringAt) setPrecisionState(saved);
      })
      .catch((reason) => {
        if (!disposed && revision.current === restoringAt) {
          setPrecisionState(DEFAULT_PET_RENDER_PRECISION);
          setError(`渲染精度读取失败：${String(reason)}`);
        }
      })
      .finally(() => {
        if (!disposed) setReady(true);
      });

    return () => {
      disposed = true;
      unsubscribe?.();
    };
  }, []);

  /** 切换并持久化目标渲染精度，同时向独立桌宠窗口广播热更新。@param next 目标档位。@returns 保存任务。 */
  const setPrecision = useCallback(async (next: PetRenderPrecision): Promise<void> => {
    /** target 经运行期校验；savingAt 隔离并发写入竞态。 */
    const target = normalizePetRenderPrecision(next);
    const savingAt = ++revision.current;
    pendingWrites.current += 1;
    setPrecisionState(target);
    setBusy(true);
    setError('');
    try {
      const saved = await writeDesktopPetRenderPrecision(target);
      if (activeRef.current && revision.current === savingAt) setPrecisionState(saved);
    } catch (reason) {
      if (activeRef.current) setError(`渲染精度保存失败：${String(reason)}`);
    } finally {
      pendingWrites.current = Math.max(0, pendingWrites.current - 1);
      if (activeRef.current && pendingWrites.current === 0) setBusy(false);
    }
  }, []);

  return {
    precision,
    ready,
    busy,
    error,
    setPrecision,
  };
}
