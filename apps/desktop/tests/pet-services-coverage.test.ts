// @vitest-environment jsdom
/** @file 补齐下载源解析、远程清单服务、动作加载回退与桌宠设置白名单校验的边界分支覆盖。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildGitHubReleaseAssetUrl,
  defaultPetDownloadSource,
  parsePetDownloadSource,
  serializePetDownloadSource,
  validatePetDownloadSourceInput,
} from '../src/features/desktop-pet/model/pet-download-source';
import { loadPetAnimations } from '../src/features/desktop-pet/services/pet-animations-service';
import {
  fetchRemotePetCatalog,
  readCachedRemotePetCatalog,
  readPetDownloadSource,
  savePetDownloadSource,
} from '../src/features/desktop-pet/services/pet-catalog-service';
import {
  validatePetDownloadSourcePayload,
  validatePetMenuConfigPayload,
} from '../src/shared/preferences/pet-settings-schema';

describe('下载源模型与远程清单服务边界', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('覆盖 parsePetDownloadSource 与 validatePetDownloadSourceInput 的全部异常回退', () => {
    expect(defaultPetDownloadSource().repo).toBe('YiStick/zaiji');
    expect(parsePetDownloadSource(null)).toEqual(defaultPetDownloadSource());
    expect(parsePetDownloadSource('[]')).toEqual(defaultPetDownloadSource());
    expect(parsePetDownloadSource('{bad')).toEqual(defaultPetDownloadSource());
    expect(
      parsePetDownloadSource(
        JSON.stringify({ repo: 'bad repo', releaseTag: 'v1', mirrorPrefix: '' }),
      ),
    ).toEqual(defaultPetDownloadSource());
    const serialized = serializePetDownloadSource({
      repo: ' org/repo ',
      releaseTag: ' v2 ',
      mirrorPrefix: ' https://mirror.example/ ',
    });
    expect(parsePetDownloadSource(serialized)).toEqual({
      repo: 'org/repo',
      releaseTag: 'v2',
      mirrorPrefix: 'https://mirror.example/',
    });
    expect(
      validatePetDownloadSourceInput({
        repo: 'org/repo',
        releaseTag: 'bad tag!',
        mirrorPrefix: '',
      }),
    ).toContain('Release 标签');
    expect(
      validatePetDownloadSourceInput({
        repo: 'org/repo',
        releaseTag: 'v1',
        mirrorPrefix: 'http://plain.example/',
      }),
    ).toContain('https://');
    expect(
      buildGitHubReleaseAssetUrl(
        { repo: 'org/repo', releaseTag: 'v1', mirrorPrefix: 'https://m.example/' },
        '../bad.zip',
      ),
    ).toBeNull();
    expect(
      buildGitHubReleaseAssetUrl(
        { repo: 'org/repo', releaseTag: 'v1', mirrorPrefix: 'https://m.example/' },
        'ootengu.zip',
      ),
    ).toBe('https://m.example/https://github.com/org/repo/releases/download/v1/ootengu.zip');
  });

  it('覆盖 pet-catalog-service 读写、缓存降级与远程 fetch 正常及失败分支', async () => {
    expect(readCachedRemotePetCatalog()).toBeNull();
    localStorage.setItem('zaiji-pet-remote-catalog-cache-v1', '{broken');
    expect(readCachedRemotePetCatalog()).toBeNull();

    await expect(
      savePetDownloadSource({ repo: 'invalid', releaseTag: 'v1', mirrorPrefix: '' }),
    ).rejects.toThrow();
    const saved = await savePetDownloadSource({
      repo: 'zaiji/models',
      releaseTag: 'v1',
      mirrorPrefix: '',
    });
    expect(readPetDownloadSource()).toEqual(saved);

    await expect(
      fetchRemotePetCatalog({ repo: '', releaseTag: 'v1', mirrorPrefix: '' }),
    ).rejects.toThrow('owner/repo');

    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValueOnce({ ok: false, status: 502 });
    await expect(fetchRemotePetCatalog(saved)).rejects.toThrow('HTTP 502');

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        version: 1,
        models: [
          {
            id: 'ootengu',
            hero: '大天狗',
            skin: '高天铁羽',
            version: '1.0.0',
            assetFile: 'ootengu.zip',
            sizeBytes: 100,
            sha256: 'c'.repeat(64),
          },
        ],
      }),
    });
    const catalog = await fetchRemotePetCatalog(saved);
    expect(catalog.models).toHaveLength(1);
    expect(readCachedRemotePetCatalog()?.models[0]?.id).toBe('ootengu');
  });

  it('覆盖 loadPetAnimations 成功解析、空列表回退、HTTP 失败、网络异常与 AbortError 透传', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => [{ name: 'book', duration: 4.5, frames: 135 }],
    });
    const okClips = await loadPetAnimations('shiranui');
    expect(okClips[0]?.id).toBe('book');

    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => [] });
    const emptyFallback = await loadPetAnimations('ootengu');
    expect(emptyFallback.length).toBeGreaterThan(0);

    fetchMock.mockResolvedValueOnce({ ok: false, status: 404 });
    const notFoundFallback = await loadPetAnimations('ootengu');
    expect(notFoundFallback.length).toBeGreaterThan(0);

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    const netFallback = await loadPetAnimations('shiranui');
    expect(netFallback.length).toBeGreaterThan(0);

    fetchMock.mockRejectedValueOnce(new DOMException('aborted', 'AbortError'));
    await expect(loadPetAnimations('shiranui')).rejects.toThrow('aborted');
  });

  it('覆盖 pet-settings-schema 全部拒绝分支', () => {
    expect(() => validatePetMenuConfigPayload(null)).toThrow();
    expect(() => validatePetMenuConfigPayload({ version: 1, items: [] })).toThrow();
    expect(() => validatePetMenuConfigPayload({ version: 1, items: [null] })).toThrow();
    expect(() =>
      validatePetMenuConfigPayload({
        version: 1,
        items: [
          { id: 'workbench', visible: true },
          { id: 'workbench', visible: false },
        ],
      }),
    ).toThrow();
    expect(() =>
      validatePetMenuConfigPayload({ version: 1, items: [{ id: 'workbench', visible: 'yes' }] }),
    ).toThrow();
    expect(() =>
      validatePetMenuConfigPayload({
        version: 1,
        items: [{ id: 'workbench', visible: true, label: '   ' }],
      }),
    ).toThrow();

    expect(() => validatePetDownloadSourcePayload(null)).toThrow();
    expect(() =>
      validatePetDownloadSourcePayload({
        version: 2,
        repo: '',
        releaseTag: 'v1',
        mirrorPrefix: '',
      }),
    ).toThrow();
    expect(() =>
      validatePetDownloadSourcePayload({ repo: 123, releaseTag: 'v1', mirrorPrefix: '' }),
    ).toThrow();
    expect(() =>
      validatePetDownloadSourcePayload({ repo: 'bad', releaseTag: 'v1', mirrorPrefix: '' }),
    ).toThrow();
    expect(() =>
      validatePetDownloadSourcePayload({ repo: '', releaseTag: 'bad tag', mirrorPrefix: '' }),
    ).toThrow();
  });
});
