/** @file 订阅式多开方案仓库 Hook，保证多开窗口页与工作台实时同步。 */
import { useSyncExternalStore } from 'react';
import {
  createPreset,
  deletePreset,
  duplicatePreset,
  readPresetsStore,
  readSharedGameRoot,
  renamePreset,
  selectPreset,
  subscribePresets,
  togglePresetPinned,
  updateActivePreset,
  updatePreset,
  writeSharedGameRoot,
} from '../services/preset-store';

/** 读取并操作全部多开方案；任意页面变更立即同步到所有消费者。
 * @returns 方案列表、当前激活方案、共享游戏目录及增删改查操作。
 */
export function useMultiPresets() {
  /** data 与 root 通过同一外部仓库订阅，切换或编辑即时通知工作台与多开页。 */
  const data = useSyncExternalStore(subscribePresets, readPresetsStore, readPresetsStore);
  const root = useSyncExternalStore(subscribePresets, readSharedGameRoot, readSharedGameRoot);
  const activePreset = data.presets.find((item) => item.id === data.activeId) ?? data.presets[0];
  return {
    data,
    presets: data.presets,
    activeId: activePreset.id,
    activePreset,
    root,
    selectPreset,
    createPreset,
    duplicatePreset,
    renamePreset,
    togglePinned: togglePresetPinned,
    deletePreset,
    updatePreset,
    updateActivePreset,
    setRoot: writeSharedGameRoot,
  };
}
