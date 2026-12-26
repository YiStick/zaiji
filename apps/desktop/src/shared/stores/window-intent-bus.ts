/** @file 同窗口强类型意图总线：解耦导航跳转、局部单读与漫游引导触发。 */
import type { SyncScopeId } from '@zaiji/game-assets';
import type { pageDefinitions } from '../page-definitions';

/** 全站可导航页面唯一标识类型。 */
export type PageId = keyof typeof pageDefinitions;

/** 全站允许派发的结构化意图联合契约。 */
export type ClientIntent =
  | { readonly type: 'navigate-page'; readonly pageId: PageId }
  | { readonly type: 'trigger-scoped-sync'; readonly scopes?: readonly SyncScopeId[] }
  | { readonly type: 'start-roaming-tour'; readonly tourId: string }
  | { readonly type: 'open-connection-dialog' };

const LOCAL_INTENT_EVENT = 'zaiji:client-intent';

/** 在当前窗口同步派发一条结构化客户端意图。 */
export function dispatchClientIntent(intent: ClientIntent): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ClientIntent>(LOCAL_INTENT_EVENT, { detail: intent }));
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
