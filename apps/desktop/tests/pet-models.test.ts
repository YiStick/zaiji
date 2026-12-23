/** @file 验证按需桌宠模型协议地址、全式神图鉴聚合、下载源拼装与动作清单解析。 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildGitHubReleaseAssetUrl,
  buildPetCatalogUrl,
  validatePetDownloadSourceInput,
} from '../src/features/desktop-pet/model/pet-download-source';
import {
  isValidPetModelId,
  resolvePetAssetUrl,
} from '../src/features/desktop-pet/model/pet-model-url';
import {
  labelForPetAnimation,
  parsePetAnimationsJson,
} from '../src/features/desktop-pet/model/pet-performances';
import {
  buildPetShikigamiCatalog,
  parseRemotePetCatalog,
} from '../src/features/desktop-pet/model/pet-shikigami-catalog';

describe('桌宠模型协议地址与动态标识校验', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('桌面端返回 petmodel.localhost 地址，网页端动态拼接开发路径并拦截越权路径', () => {
    expect(resolvePetAssetUrl('ootengu', 'ootengu.glb', true)).toBe(
      'http://petmodel.localhost/ootengu/ootengu.glb',
    );
    expect(resolvePetAssetUrl('shiranui', 'backdrop/moon.png', false)).toBe(
      '/assets/pets/shiranui-3d/backdrop/moon.png',
    );
    expect(isValidPetModelId('sp-huojinshen')).toBe(true);
    expect(isValidPetModelId('../bad')).toBe(false);
    expect(() => resolvePetAssetUrl('ootengu', '../secret.json', true)).toThrow('非法');
  });
});

describe('全式神图鉴聚合与远程清单合并', () => {
  it('覆盖全量 282 式神与笼梦祸津神，支持远程清单覆盖校验及动态扩展新角色', () => {
    const base = buildPetShikigamiCatalog();
    expect(base.length).toBeGreaterThanOrEqual(283);
    const withModels = base.filter((item) => item.hasModel);
    expect(withModels.map((item) => item.skins[0]?.id).sort()).toEqual([
      'ootengu',
      'shiranui',
      'sp-huojinshen',
    ]);
    const pendingEntry = base.find((item) => !item.hasModel);
    expect(pendingEntry?.skins).toEqual([]);

    const digest = 'a'.repeat(64);
    const remote = parseRemotePetCatalog({
      version: 1,
      models: [
        {
          id: 'ootengu',
          shikigamiId: '611',
          hero: '大天狗',
          skin: '高天铁羽',
          version: '1.2.0',
          assetFile: 'ootengu.zip',
          sizeBytes: 123456,
          sha256: digest,
          actionCount: 23,
        },
        {
          id: 'tamamo-summer',
          hero: '玉藻前',
          skin: '夏日测试',
          rarity: 'SSR',
          version: '1.0.0',
          assetFile: 'tamamo-summer.zip',
          sizeBytes: 98765,
          sha256: digest,
        },
      ],
    });
    const merged = buildPetShikigamiCatalog(remote);
    const ootenguEntry = merged.find((item) => item.shikigamiId === '611');
    expect(ootenguEntry?.skins[0]?.sha256).toBe(digest);
    expect(ootenguEntry?.skins[0]?.version).toBe('1.2.0');
    const dynamicSkin = merged.flatMap((item) => item.skins).find((s) => s.id === 'tamamo-summer');
    expect(dynamicSkin?.character.modelFile).toBe('tamamo-summer.glb');
  });

  it('按需拼装 GitHub Release 与镜像前缀，拦截非法下载源', () => {
    expect(
      buildGitHubReleaseAssetUrl(
        { repo: 'zaiji/models', releaseTag: 'pet-models-v1', mirrorPrefix: '' },
        'ootengu.zip',
      ),
    ).toBe('https://github.com/zaiji/models/releases/download/pet-models-v1/ootengu.zip');
    expect(
      buildPetCatalogUrl({
        repo: 'zaiji/models',
        releaseTag: 'v2',
        mirrorPrefix: 'https://ghproxy.net',
      }),
    ).toBe(
      'https://ghproxy.net/https://github.com/zaiji/models/releases/download/v2/pet-catalog.json',
    );
    expect(
      buildPetCatalogUrl({ repo: '', releaseTag: 'pet-models-v1', mirrorPrefix: '' }),
    ).toBeNull();
    expect(
      validatePetDownloadSourceInput({ repo: 'bad repo', releaseTag: 'v1', mirrorPrefix: '' }),
    ).toBeTruthy();
  });

  it('解析 animations.json 并过滤静态口型短帧，保留中文名称与常用排序', () => {
    const clips = parsePetAnimationsJson('shiranui', [
      { name: 'walk', duration: 1.6, frames: 51 },
      { name: 'book2', duration: 5.2, frames: 157 },
      { name: 'a', duration: 0.03, frames: 2 },
    ]);
    expect(clips.map((c) => c.id)).toEqual(['book2', 'walk']);
    expect(clips[0]?.label).toBe('蝶舞');
    expect(clips[0]?.featured).toBe(true);
    expect(labelForPetAnimation('future-pet', 'touch_head')).toBe('摸头互动');
  });
});
