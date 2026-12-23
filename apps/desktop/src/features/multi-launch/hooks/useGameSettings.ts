/** @file 读写游戏内默认设置（跳过登录动画、高清字体、御魂属性详情）并同步未运行实例。 */
import { invoke } from '@tauri-apps/api/core';
import { useCallback, useEffect, useRef, useState } from 'react';

/** 持久化于后端 game-settings.json 的游戏内默认设置结构。 */
export interface GameSettings {
  /** 是否播放开场登录动画；默认关闭（跳过片头）。 */
  readonly loginAnimation: boolean;
  /** 是否开启高清字体；默认开启。 */
  readonly hdFont: boolean;
  /** 是否默认展开御魂属性详情；默认开启。 */
  readonly soulAttributeDetails: boolean;
}

/** 后端保存并同步既有未运行实例后的回执结构。 */
export interface GameSettingsSyncResult {
  /** 后端持久化后的最新配置。 */
  readonly settings: GameSettings;
  /** 本次同步写入的未运行实例与绑定账号数量。 */
  readonly updatedInstances: number;
  /** 因仍在运行而跳过写入的窗口数量，需重启对应窗口后生效。 */
  readonly skippedRunningCount: number;
}

/** 与后端多开默认行为一致的初始配置。 */
export const defaultGameSettings: GameSettings = {
  loginAnimation: false,
  hdFont: true,
  soulAttributeDetails: true,
};

/** 校验未知值是否为合法的 GameSettings 对象。
 * @param value 原生命令返回的未知数据。
 * @returns 合法时收窄为 GameSettings。
 */
function isGameSettings(value: unknown): value is GameSettings {
  if (typeof value !== 'object' || value === null) return false;
  /** item 逐项校验三个布尔配置字段。 */
  const item = value as Record<string, unknown>;
  return (
    typeof item.loginAnimation === 'boolean' &&
    typeof item.hdFont === 'boolean' &&
    typeof item.soulAttributeDetails === 'boolean'
  );
}

/** 校验未知值是否为合法的 GameSettingsSyncResult 对象。
 * @param value 原生命令返回的未知数据。
 * @returns 合法时收窄为 GameSettingsSyncResult。
 */
function isGameSettingsSyncResult(value: unknown): value is GameSettingsSyncResult {
  if (typeof value !== 'object' || value === null) return false;
  /** item 校验嵌套 settings 与非负整数统计字段。 */
  const item = value as Record<string, unknown>;
  return (
    isGameSettings(item.settings) &&
    typeof item.updatedInstances === 'number' &&
    Number.isInteger(item.updatedInstances) &&
    item.updatedInstances >= 0 &&
    typeof item.skippedRunningCount === 'number' &&
    Number.isInteger(item.skippedRunningCount) &&
    item.skippedRunningCount >= 0
  );
}

/** 根据后端同步回执生成简洁中文状态反馈。
 * @param result 后端保存与同步统计。
 * @returns 面向用户的状态文案。
 */
function formatSyncStatus(result: GameSettingsSyncResult): string {
  if (result.skippedRunningCount > 0 && result.updatedInstances > 0) {
    return `已保存；已同步 ${result.updatedInstances} 个未运行窗口，${result.skippedRunningCount} 个运行中窗口需重启生效。`;
  }
  if (result.skippedRunningCount > 0) {
    return `已保存；${result.skippedRunningCount} 个运行中窗口需重启后生效。`;
  }
  if (result.updatedInstances > 0) {
    return `已保存，已同步 ${result.updatedInstances} 个未运行窗口。`;
  }
  return '已保存，新启动窗口将自动应用。';
}

/** 管理游戏内默认设置的读取、乐观更新、回滚与状态反馈。
 * @param root 当前选择的游戏安装目录，用于定位普通多开实例目录。
 * @returns 设置状态、加载/保存标记、提示文案与更新方法。
 */
export function useGameSettings(root?: string) {
  /** available 区分桌面端原生桥与浏览器预览环境。 */
  const available =
    typeof window !== 'undefined' &&
    Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__');
  /** settings 为当前配置，pending 防止重复提交，status/error 展示结果反馈。 */
  const [settings, setSettings] = useState<GameSettings>(defaultGameSettings);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  /** latestRef 保留最新已确认状态，用于失败时准确回滚。 */
  const latestRef = useRef<GameSettings>(defaultGameSettings);
  /** userEditedRef 防止初始读取晚于用户点击时覆盖最新操作。 */
  const userEditedRef = useRef(false);

  useEffect(() => {
    if (!available) return;
    /** mounted 避免组件卸载后继续更新状态。 */
    let mounted = true;
    void invoke<unknown>('get_game_settings')
      .then((raw) => {
        if (!mounted || userEditedRef.current) return;
        if (isGameSettings(raw)) {
          latestRef.current = raw;
          setSettings(raw);
        }
      })
      .catch((reason: unknown) => {
        if (mounted && !userEditedRef.current) {
          setError(`读取游戏默认设置失败：${String(reason)}`);
        }
      });
    return () => {
      mounted = false;
    };
  }, [available]);

  /** 切换单项配置并同步后端；失败时回滚乐观状态并显示错误。
   * @param next 目标游戏内默认设置。
   * @returns 保存与同步任务。
   */
  const update = useCallback(
    async (next: GameSettings): Promise<void> => {
      /** previous 用于后端失败时精确恢复切换前状态。 */
      const previous = latestRef.current;
      userEditedRef.current = true;
      setSettings(next);
      setError('');
      setStatus('');
      if (!available) {
        latestRef.current = next;
        return;
      }
      setPending(true);
      try {
        /** normalizedRoot 去除空白并在空目录时传 null，与后端 Option<String> 对齐。 */
        const normalizedRoot = root?.trim() ? root.trim() : null;
        /** raw 为原生命令回执，经校验后更新状态与提示。 */
        const raw = await invoke<unknown>('configure_game_settings', {
          settings: next,
          root: normalizedRoot,
        });
        if (!isGameSettingsSyncResult(raw)) {
          throw new Error('游戏默认设置回执格式无效。');
        }
        latestRef.current = raw.settings;
        setSettings(raw.settings);
        setStatus(formatSyncStatus(raw));
      } catch (reason: unknown) {
        latestRef.current = previous;
        setSettings(previous);
        setError(`保存游戏默认设置失败：${String(reason)}`);
      } finally {
        setPending(false);
      }
    },
    [available, root],
  );

  return { settings, pending, status, error, available, update };
}
