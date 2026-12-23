/** @file 窗口尺寸与指定显示器排列的设置和操作，与当前活动多开方案实时同步。 */
import { invoke } from '@tauri-apps/api/core';
import { useCallback, useState, type SetStateAction } from 'react';
import type { LayoutSettings } from '../model/layout-types';
import { windowFrameHints } from '../model/window-frames';
import type { MoveOutcome, ResizeOutcome, WindowProfile } from '../model/window-types';
import { sanitizeLayout } from '../services/preset-store';
import { readPureModeSnapshot, zeroWindowFrameHints } from '../services/pure-mode-store';
import { loadWindowFrames } from '../services/window-frame-cache';
import { useLayoutMonitors } from './useLayoutMonitors';
import { useMultiPresets } from './useMultiPresets';
import { useStartupLayout } from './useStartupLayout';

/** 提供布局表单和执行状态。
 * @returns 布局参数和排列操作。
 */
export function useWindowLayout() {
  /** 已识别的显示器及当前活动方案。 */
  const screens = useLayoutMonitors();
  const { activePreset, updateActivePreset } = useMultiPresets();
  const layout = activePreset.layout;
  /** 将布局变更实时保存到当前激活方案，支持函数式和直接值更新。 */
  const setLayout = useCallback(
    (action: SetStateAction<LayoutSettings>) => {
      try {
        updateActivePreset((preset) => {
          const next = typeof action === 'function' ? action(preset.layout) : action;
          return { ...preset, layout: sanitizeLayout(next) };
        });
      } catch {
        /* 存储不可用不影响本次操作。 */
      }
    },
    [updateActivePreset],
  );
  /** 操作进度和结果提示。 */
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  /** 原生操作成功后立即重测窗口，切换排列模式不再沿用两秒前的坐标。 */
  const [geometryRevision, setGeometryRevision] = useState(0);
  /** 根据实例标识排列窗口，按设定校正 1 像素偏差后移动窗口。
   * @param windows 已核实关联且正在运行的勾选窗口。
   * @param profiles 参与排列的窗口配置，预览和排列共用同一顺序。
   * @returns 排列成功时返回真。
   */
  async function arrange(windows: WindowProfile[], profiles: WindowProfile[]) {
    setBusy(true);
    setMessage('');
    try {
      if (!screens.monitor) throw new Error('请先选择可用显示器');
      const selected = profiles.filter((profile) => profile.selected);
      const frameHints = readPureModeSnapshot()
        ? zeroWindowFrameHints(selected, screens.monitor.id)
        : windowFrameHints(selected, loadWindowFrames(), screens.monitor.id);
      const count = await invoke<number>('arrange_instances', {
        windows: selected.map(({ id, width, height, x, y }) => ({ id, width, height, x, y })),
        activeIds: windows.map((window) => window.id),
        frameHints,
        ...layout,
        ...(layout.mode === 'custom' ? { columns: 1, gap: 0, margin: 0 } : {}),
        ...(layout.mode === 'cascade' ? { columns: 1 } : {}),
        monitorId: screens.monitor.id,
      });
      setGeometryRevision((previous) => previous + 1);
      setMessage(`已排列 ${count} 个窗口。`);
      return true;
    } catch (reason) {
      setMessage(`排列失败：${String(reason)}`);
      return false;
    } finally {
      setBusy(false);
    }
  }
  /** 自动启动单独捕获布局，手动操作继续使用表单当前值。 */
  const startup = useStartupLayout(
    layout,
    screens.monitor,
    arrange,
    setBusy,
    setMessage,
    setGeometryRevision,
  );
  /** 对单个已运行窗口应用游戏画面宽高，必要时移回工作区。
   * @param profile 窗口及其尺寸。
   * @returns 尺寸设置操作。
   */
  async function resize(profile: WindowProfile) {
    setBusy(true);
    setMessage('');
    try {
      const changed = await invoke<ResizeOutcome | null>('resize_instance', {
        id: profile.id,
        width: profile.width,
        height: profile.height,
      });
      if (changed) setGeometryRevision((previous) => previous + 1);
      setMessage(
        changed
          ? `窗口尺寸实测为 ${changed.client_width} × ${changed.client_height}，标题栏及边框另计。`
          : '窗口尚未出现，请稍后重试。',
      );
    } catch (reason) {
      setMessage(`调整失败：${String(reason)}`);
    } finally {
      setBusy(false);
    }
  }
  /** 将预览中的拖动位置应用到正在运行的游戏窗口。
   * @param id 窗口标识。
   * @param x 工作区内的横坐标。
   * @param y 工作区内的纵坐标。
   * @param snapIds 当前运行的邻窗候选，后端只微调实际相接的同一排。
   * @returns 原生收尾结果，供上层决定落盘或失败回滚。
   */
  async function move(id: string, x: number, y: number, snapIds: string[]): Promise<MoveOutcome> {
    if (!screens.monitor) {
      setMessage('请先选择可用显示器。');
      return { moved: false, positions: [] };
    }
    setBusy(true);
    setMessage('');
    try {
      /** 原生层回传所有微调邻窗的实际坐标，不能只保存本次鼠标候选值。 */
      const result = await invoke<MoveOutcome>('move_instance', {
        id,
        monitorId: screens.monitor.id,
        x,
        y,
        snapIds,
      });
      if (result.moved) setGeometryRevision((previous) => previous + 1);
      setMessage(result.moved ? '窗口位置和相邻接缝已更新。' : '窗口尚未出现，请稍后重试。');
      return result;
    } catch (reason) {
      setMessage(`移动失败：${String(reason)}`);
      return { moved: false, positions: [] };
    } finally {
      setBusy(false);
    }
  }
  return {
    ...startup,
    layout,
    setLayout,
    busy,
    message,
    arrange,
    resize,
    move,
    screens,
    geometryRevision,
  };
}
