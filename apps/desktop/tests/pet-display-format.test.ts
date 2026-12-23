/** @file 验证桌崽展示用纯格式化与图鉴筛选排序工具的全部边界分支。 */
import { describe, expect, it } from 'vitest';
import {
  filterPetEntries,
  formatDownloadProgress,
  formatPetBytes,
  formatPetSource,
  isCollaborationShikigami,
} from '../src/features/desktop-pet/components/pet-display-format';
import { petCharacters } from '../src/features/desktop-pet/model/pet-catalog';
import type { PetShikigamiEntry } from '../src/features/desktop-pet/model/pet-shikigami-catalog';
import type { InstalledPetModel } from '../src/features/desktop-pet/services/pet-model-bridge';

/** 构造最小化的测试图鉴条目。@param id 编号。@param name 式神名。@param rarity 稀有度。@param skinId 可选皮肤。@returns 式神条目。 */
function makeEntry(
  id: string,
  name: string,
  rarity: string,
  skinId?: 'ootengu' | 'shiranui',
): PetShikigamiEntry {
  const char = skinId ? petCharacters[skinId] : undefined;
  return {
    shikigamiId: id,
    name,
    rarity,
    avatar: '/assets/shikigami/test.png',
    hasModel: Boolean(char),
    skins: char
      ? [
          {
            id: char.id,
            name: char.skin,
            badge: char.badge,
            description: char.description,
            portrait: char.portrait,
            version: '1.0.0',
            assetFile: `${char.id}.zip`,
            sizeBytes: 10_000_000,
            sha256: '',
            actionCount: 10,
            character: char,
          },
        ]
      : [],
  };
}

describe('桌崽展示格式化工具', () => {
  it('字节体积格式化覆盖零值、无效值、KB 与 MB 区间', () => {
    expect(formatPetBytes(0)).toBe('0 MB');
    expect(formatPetBytes(-10)).toBe('0 MB');
    expect(formatPetBytes(Number.NaN)).toBe('0 MB');
    expect(formatPetBytes(512)).toBe('1 KB');
    expect(formatPetBytes(1024 * 250)).toBe('250 KB');
    expect(formatPetBytes(1024 * 1024 * 12.5)).toBe('12.5 MB');
  });

  it('模型来源标签覆盖空值、本地导入、网页预览、GitHub 与自定义来源', () => {
    expect(formatPetSource(undefined)).toBe('未下载');
    expect(formatPetSource('local-dev')).toBe('本机测试素材');
    expect(formatPetSource('dev-import')).toBe('本机测试素材');
    expect(formatPetSource('web-preview')).toBe('网页预览');
    expect(formatPetSource('github-release')).toBe('GitHub 远程下载');
    expect(formatPetSource('https://github.com/org/repo')).toBe('GitHub 远程下载');
    expect(formatPetSource('custom-mirror')).toBe('custom-mirror');
  });

  it('下载进度文案覆盖 downloading（已知/未知总大小）、verifying、extracting 与 done', () => {
    expect(
      formatDownloadProgress({
        modelId: 'ootengu',
        stage: 'downloading',
        downloadedBytes: 500,
        totalBytes: 1000,
      }),
    ).toEqual({ percent: 50, label: '下载中 50%' });
    expect(
      formatDownloadProgress({
        modelId: 'ootengu',
        stage: 'downloading',
        downloadedBytes: 2 * 1024 * 1024,
        totalBytes: null,
      }),
    ).toEqual({ percent: 0, label: '已下载 2.0 MB' });
    expect(
      formatDownloadProgress({
        modelId: 'ootengu',
        stage: 'verifying',
        downloadedBytes: 1000,
        totalBytes: 1000,
      }),
    ).toEqual({ percent: 92, label: '正在校验完整性…' });
    expect(
      formatDownloadProgress({
        modelId: 'ootengu',
        stage: 'extracting',
        downloadedBytes: 1000,
        totalBytes: 1000,
      }),
    ).toEqual({ percent: 97, label: '正在解压模型包…' });
    expect(
      formatDownloadProgress({
        modelId: 'ootengu',
        stage: 'done',
        downloadedBytes: 1000,
        totalBytes: 1000,
      }),
    ).toEqual({ percent: 100, label: '下载完成' });
  });

  it('联动判定与图鉴筛选排序正确处理稀有度、安装态、关键词及激活置顶', () => {
    expect(isCollaborationShikigami('294')).toBe(true);
    expect(isCollaborationShikigami('999999')).toBe(false);
    const entries = [
      makeEntry('294', '奴良陆生', 'SSR'),
      makeEntry('1', '大天狗', 'UR', 'ootengu'),
      makeEntry('2', '不知火', 'SSR', 'shiranui'),
    ];
    const installedMap: Record<string, InstalledPetModel> = {
      ootengu: {
        id: 'ootengu',
        version: '1.0.0',
        sizeBytes: 1000,
        sha256: '',
        source: 'local-dev',
        installedAt: '',
      },
      shiranui: {
        id: 'shiranui',
        version: '1.0.0',
        sizeBytes: 1000,
        sha256: '',
        source: 'local-dev',
        installedAt: '',
      },
    };
    const sorted = filterPetEntries({
      entries,
      installedMap,
      activeId: 'shiranui',
      rarity: 'all',
      status: 'all',
      query: '',
    });
    expect(sorted.map((e) => e.name)).toEqual(['不知火', '大天狗', '奴良陆生']);
    expect(
      filterPetEntries({
        entries,
        installedMap,
        activeId: 'shiranui',
        rarity: 'SSR',
        status: 'not-installed',
        query: '奴良',
      }).map((e) => e.name),
    ).toEqual(['奴良陆生']);
    expect(
      filterPetEntries({
        entries,
        installedMap,
        activeId: null,
        rarity: 'all',
        status: 'installed',
        query: '高天铁羽',
      }).map((e) => e.name),
    ).toEqual(['大天狗']);
  });
});
