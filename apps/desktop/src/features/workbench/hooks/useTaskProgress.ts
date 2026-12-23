/** @file 加载并提交当前角色手动清单，采用乐观更新与串行落盘队列避免勾选时整表闪烁。 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { currentTaskProgress, toggleTaskProgress } from '../model/task-progress';
import { beijingDay } from '../model/workbench-clock';
import type { TaskProgress } from '../model/task-progress';
import { loadTaskProgress, saveTaskProgress } from '../services/progress-store';

/** 本地写入超过此耗时才展示轻提示，避免毫秒级 IndexedDB 落盘引发多余渲染与闪烁。 */
const SAVING_INDICATOR_DELAY_MS = 250;

/** 加载和保存反馈与对应角色一起存放，避免切换瞬间闪现上一角色的勾选。 */
interface ProgressState {
  /** 所属角色身份；无角色时为空。 */
  readonly key: string | null;
  /** 当前展示的进度（含已落盘值与待落盘的乐观更新）。 */
  readonly progress: TaskProgress | null;
  /** 正在读取、慢速提交或遇到可恢复错误。 */
  readonly loading: boolean;
  readonly saving: boolean;
  readonly error: string;
}

/** 管理本地清单。@param key 角色稳定身份。@param today 当前北京日期。@returns 当前勾选、保存状态及重试操作。 */
export function useTaskProgress(key: string | null, today: string) {
  /** state 驱动视图；epoch 隔离切角晚到结果；writeChain 串行落盘且绝不锁死其他勾选框。 */
  const [state, setState] = useState<ProgressState>({
    key: null,
    progress: null,
    loading: false,
    saving: false,
    error: '',
  });
  const epoch = useRef(0);
  const latestProgress = useRef<TaskProgress | null>(null);
  const committedProgress = useRef<TaskProgress | null>(null);
  const writeChain = useRef<Promise<void>>(Promise.resolve());
  const pendingWrites = useRef(0);
  const savingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    /** token 固定本轮归属；清理时使当前所有晚到结果失效并取消延时提示。 */
    const token = ++epoch.current;
    if (savingTimer.current) {
      clearTimeout(savingTimer.current);
      savingTimer.current = null;
    }
    pendingWrites.current = 0;
    latestProgress.current = null;
    committedProgress.current = null;
    writeChain.current = Promise.resolve();
    if (!key) return;
    setState({ key, progress: null, loading: true, saving: false, error: '' });
    void loadTaskProgress(key)
      .then((progress) => {
        if (epoch.current !== token) return;
        const loaded = progress ?? currentTaskProgress(null, beijingDay(Date.now()));
        latestProgress.current = loaded;
        committedProgress.current = loaded;
        setState({ key, progress: loaded, loading: false, saving: false, error: '' });
      })
      .catch((failure: unknown) => {
        if (epoch.current !== token) return;
        setState({
          key,
          progress: null,
          loading: false,
          saving: false,
          error: `无法加载任务记录：${String(failure)}`,
        });
      });
    return () => {
      epoch.current += 1;
      if (savingTimer.current) {
        clearTimeout(savingTimer.current);
        savingTimer.current = null;
      }
    };
  }, [key, retry]);

  /** ready 防止加载失败或身份变化时覆写旧记录；current 在午夜按周期独立归零。 */
  const ready = key !== null && state.key === key && state.progress !== null && !state.loading;
  const current = useMemo(
    () => currentTaskProgress(ready ? state.progress : null, today),
    [ready, state.progress, today],
  );
  const checked = useMemo(
    () => (ready ? [...current.daily.checked, ...current.weekly.checked] : []),
    [ready, current],
  );

  /** 上下文引用确保 toggle 回调引用恒定，避免未变动任务行因回调变化而重渲染。 */
  const contextRef = useRef({ key, today, ready });
  contextRef.current = { key, today, ready };

  /** 乐观提交单项完成状态并串行落盘；落盘失败自动回滚到最近已持久化快照并提示重试。 */
  const toggle = useCallback(async (id: string): Promise<void> => {
    const { key: activeKey, today: activeToday, ready: isReady } = contextRef.current;
    if (!activeKey || !isReady || !latestProgress.current) return;
    const token = epoch.current;
    const base = currentTaskProgress(latestProgress.current, activeToday);
    const next = toggleTaskProgress(base, activeToday, id);
    latestProgress.current = next;
    setState((previous) => ({ ...previous, progress: next, error: '' }));

    pendingWrites.current += 1;
    if (pendingWrites.current === 1 && !savingTimer.current) {
      savingTimer.current = setTimeout(() => {
        savingTimer.current = null;
        if (epoch.current === token && pendingWrites.current > 0) {
          setState((previous) => (previous.saving ? previous : { ...previous, saving: true }));
        }
      }, SAVING_INDICATOR_DELAY_MS);
    }

    const persist = async (): Promise<void> => {
      try {
        await saveTaskProgress(activeKey, next);
        if (epoch.current === token) {
          committedProgress.current = next;
          setState((previous) =>
            previous.error ? { ...previous, progress: next, error: '' } : previous,
          );
        }
      } catch (failure) {
        if (epoch.current !== token) return;
        const rollback = committedProgress.current;
        latestProgress.current = rollback;
        setState((previous) => ({
          ...previous,
          progress: rollback,
          saving: false,
          error: `任务记录保存失败：${String(failure)}，请重试。`,
        }));
      } finally {
        if (epoch.current === token) {
          pendingWrites.current = Math.max(0, pendingWrites.current - 1);
          if (pendingWrites.current === 0) {
            if (savingTimer.current) {
              clearTimeout(savingTimer.current);
              savingTimer.current = null;
            }
            setState((previous) => (previous.saving ? { ...previous, saving: false } : previous));
          }
        }
      }
    };

    const chained = writeChain.current.then(persist, persist);
    writeChain.current = chained;
    await chained;
  }, []);

  const reload = useCallback(() => setRetry((previous) => previous + 1), []);

  return {
    checked,
    canRecord: ready,
    ready,
    loading: key !== null && (state.key !== key || state.loading),
    saving: state.key === key && state.saving,
    error: state.key === key ? state.error : '',
    toggle,
    reload,
  };
}
