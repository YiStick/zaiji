/** @file 主玩号偏好的独立持久化与跨组件订阅存储，严格仅保存稳定身份键 `server_id:short_id`。 */
import { isValidAccountKey } from '../identity/account-key';
import { readClientSetting, removeClientSetting, writeClientSetting } from './client-settings';

/** 持久化主玩号稳定身份键的客户端设置键，与原生白名单保持一致。 */
export const primaryAccountStorageKey = 'zaiji-primary-account-v1';

/** 订阅主玩号变更的监听集合，保证顶栏与数据档案页即时同步。 */
const listeners = new Set<() => void>();

/**
 * 解析存储中的主玩号原始文本，缺失或损坏时安全回退为 null。
 * @param raw 原始设置字符串或空值。
 * @returns 合法的 `server_id:short_id` 稳定身份键，或未设置时的 null。
 */
export function resolvePrimaryAccountKey(raw: string | null): string | null {
  if (raw === null) return null;
  /** trimmed 去除意外首尾空白后再校验稳定身份格式。 */
  const trimmed = raw.trim();
  return isValidAccountKey(trimmed) ? trimmed : null;
}

/**
 * 读取本机已保存的主玩号稳定身份键，兼容缺失配置与异常存储环境。
 * @returns 当前主玩号 `server_id:short_id`，未设置时返回 null。
 */
export function readPrimaryAccountKey(): string | null {
  try {
    return resolvePrimaryAccountKey(readClientSetting(primaryAccountStorageKey));
  } catch {
    return null;
  }
}

/**
 * 写入或清除主玩号稳定身份键；传入 null 时从本机配置移除该项并恢复缺省。
 * @param accountKey 目标稳定身份键（`server_id:short_id`）或 null。
 * @returns 写入或清除成功时返回 true，非法身份键或存储失败返回 false。
 */
export function writePrimaryAccountKey(accountKey: string | null): boolean {
  if (accountKey !== null && !isValidAccountKey(accountKey)) return false;
  try {
    if (accountKey === null) removeClientSetting(primaryAccountStorageKey);
    else writeClientSetting(primaryAccountStorageKey, accountKey);
  } catch {
    return false;
  }
  listeners.forEach((listener) => listener());
  return true;
}

/**
 * 订阅主玩号偏好变更，同时监听跨窗口 storage 同步事件。
 * @param listener 状态变化后的通知回调。
 * @returns 取消订阅的清理函数。
 */
export function subscribePrimaryAccountKey(listener: () => void): () => void {
  listeners.add(listener);
  /** 仅响应主玩号设置键或清空存储事件，避免无关配置触发重渲染。 */
  function handleStorage(event: StorageEvent): void {
    if (event.key !== null && event.key !== primaryAccountStorageKey) return;
    listener();
  }
  window.addEventListener('storage', handleStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', handleStorage);
  };
}
