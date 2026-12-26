/** @file 读写「保持游戏画面 16:9」前后端联动偏好，平滑迁移旧版 localStorage 配置。 */
import { invoke } from '@tauri-apps/api/core';
import { useCallback, useEffect, useRef, useState } from 'react';

/** 旧版前端使用的 16:9 开关本地存储键。 */
const legacyRatioKey = 'pinganchong-multi-ratio';
/** 记录旧版关闭配置是否已迁移至原生后端，避免后续覆盖后端持久化结果。 */
const ratioMigratedKey = 'pinganchong-multi-ratio-migrated-v1';

/** 读取旧版 localStorage 原始值。@returns 存储值或空。 */
function readLegacyRaw(): string | null {
  try {
    return localStorage.getItem(legacyRatioKey);
  } catch {
    return null;
  }
}

/** 读取旧版开关是否已迁移到后端。@returns 已迁移时返回真。 */
function isLegacyMigrated(): boolean {
  try {
    return localStorage.getItem(ratioMigratedKey) === '1';
  } catch {
    return false;
  }
}

/** 将最新状态同步镜像到 localStorage，并可选记录迁移完成。
 * @param enabled 当前 16:9 开关状态。
 * @param markMigrated 是否标记已完成后端迁移。
 * @returns 无返回值。
 */
function persistLocalMirror(enabled: boolean, markMigrated: boolean): void {
  try {
    localStorage.setItem(legacyRatioKey, enabled ? 'on' : 'off');
    if (markMigrated) localStorage.setItem(ratioMigratedKey, '1');
  } catch {
    /* 存储不可用不影响本次使用。 */
  }
}

/** 管理「保持游戏画面 16:9」选项并与 Rust 原生端双向同步。
 * @returns 当前开关值及更新回调。
 */
export function useFixedRatio() {
  /** available 区分桌面端原生桥与浏览器预览/非原生测试环境。 */
  const available =
    typeof window !== 'undefined' &&
    Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__');
  /** fixedRatio 默认开启；若存在旧版关闭记录则先以关闭态初始化避免闪烁。 */
  const [fixedRatio, setFixedRatioState] = useState<boolean>(() => readLegacyRaw() !== 'off');
  /** latestRef 保存当前已确认值用于异常回滚；mutationSeqRef 为单调写操作序号，阻断旧异步 IPC 覆写新点击。 */
  const latestRef = useRef<boolean>(fixedRatio);
  const mutationSeqRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!available) {
      persistLocalMirror(fixedRatio, false);
      return;
    }
    let active = true;
    /** needsLegacyOffMigration 仅在首次检测到旧版 'off' 且未迁移时向后端写入 false。 */
    const needsLegacyOffMigration = readLegacyRaw() === 'off' && !isLegacyMigrated();
    const initialArg = needsLegacyOffMigration ? false : null;
    void invoke<unknown>('configure_window_aspect_16_9', { enabled: initialArg })
      .then((raw) => {
        if (
          !active ||
          !mountedRef.current ||
          mutationSeqRef.current > 0 ||
          typeof raw !== 'boolean'
        ) {
          return;
        }
        latestRef.current = raw;
        setFixedRatioState(raw);
        persistLocalMirror(raw, true);
      })
      .catch(() => {
        /* 原生命令暂不可用时沿用当前本地状态。 */
      });
    return () => {
      active = false;
    };
    // 仅在挂载或运行环境切换时与后端对齐初始持久化状态。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [available]);

  /** 更新 16:9 画面保持偏好并提交到后端持久化与运行窗口校准。
   * @param next 目标开关状态。
   * @returns 无返回值。
   */
  const setFixedRatio = useCallback(
    (next: boolean): void => {
      /** previous 用于最新一次原生保存失败时回滚乐观状态。 */
      const previous = latestRef.current;
      const seq = ++mutationSeqRef.current;
      latestRef.current = next;
      setFixedRatioState(next);
      persistLocalMirror(next, false);
      if (!available) return;
      void invoke<unknown>('configure_window_aspect_16_9', { enabled: next })
        .then((raw) => {
          if (!mountedRef.current || seq !== mutationSeqRef.current || typeof raw !== 'boolean') {
            return;
          }
          latestRef.current = raw;
          setFixedRatioState(raw);
          persistLocalMirror(raw, true);
        })
        .catch(() => {
          if (!mountedRef.current || seq !== mutationSeqRef.current) return;
          latestRef.current = previous;
          setFixedRatioState(previous);
          persistLocalMirror(previous, false);
        });
    },
    [available],
  );

  return { fixedRatio, setFixedRatio };
}
