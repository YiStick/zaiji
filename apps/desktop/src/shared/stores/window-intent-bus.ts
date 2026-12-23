/** @file 跨窗口与跨功能强类型意图总线：解耦导航跳转、局部单读与漫游引导触发。 */
import { emit } from '@tauri-apps/api/event';
import type { SyncScopeId } from '@zaiji/game-assets';
import type { pageDefinitions } from '../page-definitions';

/** 全站可导航页面唯一标识类型。 */
export type PageId = keyof typeof pageDefinitions;

/** 全站允许广播的结构化意图联合契约。 */
export type ClientIntent =
  | { readonly type: 'navigate-page'; readonly pageId: PageId }
  | { readonly type: 'trigger-scoped-sync'; readonly scopes?: readonly SyncScopeId[] }
  | { readonly type: 'start-roaming-tour'; readonly tourId: string }
  | { readonly type: 'open-connection-dialog' };

const LOCAL_INTENT_EVENT = 'zaiji:client-intent';

/** 发送一条客户端结构化意图（同窗口即时派发并在 Tauri 环境同步广播）。 */
export function dispatchClientIntent(intent: ClientIntent, crossWindow = false): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ClientIntent>(LOCAL_INTENT_EVENT, { detail: intent }));
  if (crossWindow && Object.hasOwn(window, '__TAURI_INTERNALS__')) {
    void emit(LOCAL_INTENT_EVENT, intent).catch(() => {});
  }
}

/** 订阅客户端结构化意图并返回取消监听句柄。 */
export function subscribeClientIntent(handler: (intent: ClientIntent) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const listener = (event: Event): void => {
    const custom = event as CustomEvent<ClientIntent>;
    if (custom.detail) handler(custom.detail);
  };
  window.addEventListener(LOCAL_INTENT_EVENT, listener);
  return () => window.removeEventListener(LOCAL_INTENT_EVENT, listener);
}
