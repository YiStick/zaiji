/** @file 桌宠右键菜单解耦配置 Hook，基于外部订阅仓库实现主窗与桌宠窗即时同步。 */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  movePetMenuItem,
  reorderPetMenuItems,
  togglePetMenuItem,
  type PetMenuConfig,
  type PetMenuItemId,
} from '../model/pet-menu-config';
import {
  getPetMenuConfigSnapshot,
  refreshPetMenuConfig,
  resetPetMenuConfig,
  savePetMenuConfig,
  subscribePetMenuConfig,
} from '../services/pet-menu-config-store';

/**
 * 订阅并修改桌宠右键菜单显隐与排序，修改后自动落盘并广播至桌宠独立窗口。
 * @returns 当前菜单配置、可见项清单、保存状态及变更方法。
 */
export function usePetMenuConfig() {
  /** config 来自共享外部仓库，多组件与跨窗口始终保持同一份配置。 */
  const config = useSyncExternalStore(subscribePetMenuConfig, getPetMenuConfigSnapshot);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void refreshPetMenuConfig();
  }, []);

  /** 提交新配置并捕获原生落盘错误，不吞掉失败状态。@param next 新配置。@returns 是否保存成功。 */
  const commit = useCallback(async (next: PetMenuConfig): Promise<boolean> => {
    setSaving(true);
    setError('');
    try {
      await savePetMenuConfig(next);
      return true;
    } catch (reason) {
      setError(`右键菜单配置保存失败：${String(reason)}`);
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  const toggleItem = useCallback(
    (id: PetMenuItemId, visible?: boolean) =>
      commit(togglePetMenuItem(getPetMenuConfigSnapshot(), id, visible)),
    [commit],
  );

  const moveItem = useCallback(
    (id: PetMenuItemId, direction: 'up' | 'down') =>
      commit(movePetMenuItem(getPetMenuConfigSnapshot(), id, direction)),
    [commit],
  );

  const reorderItems = useCallback(
    (orderedIds: readonly PetMenuItemId[]) =>
      commit(reorderPetMenuItems(getPetMenuConfigSnapshot(), orderedIds)),
    [commit],
  );

  const reset = useCallback(async (): Promise<boolean> => {
    setSaving(true);
    setError('');
    try {
      await resetPetMenuConfig();
      return true;
    } catch (reason) {
      setError(`重置右键菜单配置失败：${String(reason)}`);
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    await refreshPetMenuConfig();
  }, []);

  const visibleItems = useMemo(() => config.items.filter((item) => item.visible), [config.items]);

  return {
    config,
    items: config.items,
    visibleItems,
    saving,
    error,
    toggleItem,
    moveItem,
    reorderItems,
    reset,
    refresh,
  };
}
