/** @file 验证桌面端远程桌宠目录拉取经 Rust IPC 命令执行（绕开 WebView2 CSP）并遵守取消与缓存契约。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.fn();

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

import {
  fetchRemotePetCatalog,
  readCachedRemotePetCatalog,
} from '../src/features/desktop-pet/services/pet-catalog-service';

const sampleCatalog = {
  version: 1,
  models: [
    {
      id: 'ootengu',
      hero: '大天狗',
      skin: '默认',
      version: '1.0.0',
      assetFile: 'ootengu.zip',
      sha256: 'a'.repeat(64),
      sizeBytes: 1024,
    },
  ],
};

describe('fetchRemotePetCatalog（桌面端 Rust IPC 通道）', () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    });
  });

  afterEach(() => {
    invokeMock.mockReset();
    vi.unstubAllGlobals();
  });

  it('在 Tauri 环境中通过 fetch_remote_pet_catalog IPC 拉取清单并刷新离线缓存', async () => {
    invokeMock.mockResolvedValueOnce(JSON.stringify(sampleCatalog));
    const result = await fetchRemotePetCatalog({
      repo: 'YiStick/zaiji',
      releaseTag: 'v1.0.0',
      mirrorPrefix: 'https://ghproxy.net/',
    });
    expect(invokeMock).toHaveBeenCalledWith('fetch_remote_pet_catalog', {
      url: 'https://ghproxy.net/https://github.com/YiStick/zaiji/releases/download/v1.0.0/pet-catalog.json',
    });
    expect(result.models[0]?.id).toBe('ootengu');
    expect(readCachedRemotePetCatalog()?.models[0]?.id).toBe('ootengu');
  });

  it('在已取消信号下直接抛出 AbortError 且不触发 IPC', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      fetchRemotePetCatalog(
        { repo: 'YiStick/zaiji', releaseTag: 'v1.0.0', mirrorPrefix: '' },
        controller.signal,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(invokeMock).not.toHaveBeenCalled();
  });
});
