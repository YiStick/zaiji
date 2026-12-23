/** @file 轻量级桌宠多开事件监听壳，按需动态加载执行器，彻底移除首屏静态依赖与重复轮询。 */
import { listen } from '@tauri-apps/api/event';
import { useEffect, useRef } from 'react';
import { getClientCategoryLogger } from '../shared/logging/client-logger';
import {
  notifyPetPresetFeedback,
  PET_PRESET_ACTION_EVENT,
  type PetPresetActionPayload,
} from '../features/desktop-pet/services/pet-menu-actions';
import type { MultiAccount } from '../features/multi-launch/model/multi-account-types';

/** 缺省账号列表常量，维持 Hook 依赖引用稳定。 */
const EMPTY_ACCOUNTS: readonly MultiAccount[] = [];

/** 校验来自桌宠的跨窗多开操作载荷。@param value 未知载荷。@returns 合法载荷或空值。 */
function parseActionPayload(value: unknown): PetPresetActionPayload | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (
    (record.action !== 'start' && record.action !== 'close' && record.action !== 'front') ||
    typeof record.presetId !== 'string' ||
    !record.presetId.trim()
  )
    return null;
  return { action: record.action, presetId: record.presetId.trim() };
}

/** 检测当前是否处于 Tauri 桌面客户端环境。@returns 是否存在原生桥接。 */
function isDesktopEnvironment(): boolean {
  return Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__');
}

/** 安全向桌宠回推气泡反馈，桌宠中途收起或关闭时静默忽略。@param level 级别。@param message 文案。@returns 无返回值。 */
function pushFeedback(level: 'info' | 'error', message: string): void {
  void notifyPetPresetFeedback(level, message).catch(() => {});
}

/**
 * 在主窗口轻量监听桌宠多开启停委托，仅在触发时动态加载多开执行模块，零首屏包体与零后台轮询。
 * @param accounts 应用层共享的多开账号档案列表。
 * @param enabled 桌宠当前是否开启；未开启时不订阅事件。
 * @returns 无返回值。
 */
export function usePetPresetRequest(
  accounts: readonly MultiAccount[] = EMPTY_ACCOUNTS,
  enabled = true,
): void {
  const latestAccounts = useRef(accounts);
  latestAccounts.current = accounts;
  /** busy 阻止同一时刻并发执行两次桌宠多开委托。 */
  const busy = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const stops: Array<() => void> = [];

    /** 动态加载执行器并运行单次启停委托。@param raw 未知载荷。@returns 执行任务。 */
    const execute = async (raw: unknown): Promise<void> => {
      const payload = parseActionPayload(raw);
      if (!payload) return;
      if (busy.current) {
        pushFeedback('info', '多开任务正在执行中，请稍候。');
        return;
      }
      busy.current = true;
      try {
        const { executePetPresetRequest } =
          await import('../features/multi-launch/services/pet-preset-executor');
        if (!active) return;
        const feedback = await executePetPresetRequest({
          action: payload.action,
          presetId: payload.presetId,
          accounts: latestAccounts.current,
          desktop: isDesktopEnvironment(),
          onProgress: (message) => {
            if (active) pushFeedback('info', message);
          },
        });
        if (active) pushFeedback(feedback.level, feedback.message);
      } catch (reason) {
        getClientCategoryLogger('multi').captureError(reason, '桌宠多开方案委托执行失败', {
          action: payload.action,
        });
        if (active) pushFeedback('error', `多开执行失败：${String(reason)}`);
      } finally {
        busy.current = false;
      }
    };

    const onWebAction = (event: Event): void => {
      if (event instanceof CustomEvent) void execute(event.detail);
    };
    window.addEventListener(PET_PRESET_ACTION_EVENT, onWebAction);
    if (isDesktopEnvironment()) {
      void listen<unknown>(PET_PRESET_ACTION_EVENT, (event) => {
        void execute(event.payload);
      })
        .then((unlisten) => {
          if (active) stops.push(unlisten);
          else unlisten();
        })
        .catch((reason: unknown) => {
          getClientCategoryLogger('multi').warn('订阅桌宠多开事件失败', {
            context: { reason: reason instanceof Error ? reason.message : String(reason) },
          });
        });
    }
    return () => {
      active = false;
      window.removeEventListener(PET_PRESET_ACTION_EVENT, onWebAction);
      for (const stop of stops) stop();
    };
  }, [enabled]);
}
