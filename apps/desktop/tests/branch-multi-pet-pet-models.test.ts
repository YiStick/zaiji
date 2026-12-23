/** @file 覆盖桌宠式神图鉴、动作解析、菜单配置与角色目录模型中未命中的分支。 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/shared/catalog/shikigami-catalog', () => ({
  shikigamiCatalog: {
    '101': { name: '  ', rarity: ' ', avatar: ' ' },
    '102': { name: '重名式神', rarity: 'SSR', avatar: '/a.png' },
    '103': { name: '重名式神', rarity: 'SSR', avatar: '/b.png' },
    '201': { name: '不知火', rarity: 'SSR', avatar: '/shiranui.png' },
  },
}));

import {
  buildAnimationClipsFromNames,
  labelForPetAnimation,
  parsePetAnimationsJson,
} from '../src/features/desktop-pet/model/pet-animations';
import {
  getPetCharacter,
  type PetModelManifestItem,
} from '../src/features/desktop-pet/model/pet-catalog';
import {
  defaultPetMenuConfig,
  movePetMenuItem,
  parsePetMenuConfig,
  reorderPetMenuItems,
} from '../src/features/desktop-pet/model/pet-menu-config';
import { buildPetShikigamiCatalog } from '../src/features/desktop-pet/model/pet-shikigami-catalog';

/** 构造远程桌宠模型清单测试条目。
 * @param id 模型标识。
 * @param overrides 需覆盖的可选字段。
 * @returns 远程清单条目。
 */
function makeRemoteItem(
  id: string,
  overrides: Partial<PetModelManifestItem> = {},
): PetModelManifestItem {
  return {
    id,
    hero: id,
    skin: '初始',
    version: '1.0.0',
    assetFile: `${id}.zip`,
    sizeBytes: 0,
    sha256: '',
    ...overrides,
  };
}

describe('pet-catalog 分支覆盖', () => {
  it('覆盖未知模型的远程字段覆盖与全部缺省回退路径', () => {
    const fallbackOnly = getPetCharacter('custom-fox');
    expect(fallbackOnly.hero).toBe('custom-fox');
    expect(fallbackOnly.skin).toBe('默认');
    expect(fallbackOnly.badge).toBe('3D');
    expect(fallbackOnly.replies.length).toBeGreaterThan(0);
    expect(fallbackOnly.idleSequence).toEqual(['idle', 'watch', 'win']);
    expect(fallbackOnly.interactions).toEqual(['touch_head', 'touch_leg']);

    const remoteFull = getPetCharacter(
      'custom-fox',
      makeRemoteItem('custom-fox', {
        hero: '妖狐',
        skin: '逐月照君',
        rarity: 'SR',
        replies: ['风起。'],
        idleSequence: ['idle2'],
        interactions: ['touch_body'],
      }),
    );
    expect(remoteFull.hero).toBe('妖狐');
    expect(remoteFull.skin).toBe('逐月照君');
    expect(remoteFull.badge).toBe('SR');
    expect(remoteFull.replies).toEqual(['风起。']);
    expect(remoteFull.idleSequence).toEqual(['idle2']);
    expect(remoteFull.interactions).toEqual(['touch_body']);
  });
});

describe('pet-shikigami-catalog 分支覆盖', () => {
  it('覆盖空图鉴字段回退、重名去重、无 rarity 皮肤、非数字编号排序与重复皮肤跳过', () => {
    const noSize = makeRemoteItem('custom-zeta', {
      hero: '自定义甲',
      badge: '典藏',
      sizeBytes: undefined as unknown as number,
    });
    const nonNumericA = makeRemoteItem('custom-alpha', { hero: '阿修罗外传', rarity: 'SSR' });
    const nonNumericB = makeRemoteItem('custom-beta', { hero: '白藏主外传', rarity: 'SSR' });
    const entries = buildPetShikigamiCatalog({
      version: 1,
      models: [noSize, nonNumericA, nonNumericB],
    });
    const blankInfo = entries.find((item) => item.shikigamiId === '101');
    expect(blankInfo).toMatchObject({ name: '101', rarity: '其他', avatar: '' });

    const customZeta = entries.find((item) => item.shikigamiId === 'custom-custom-zeta');
    expect(customZeta?.rarity).toBe('典藏');
    expect(customZeta?.skins[0].sizeBytes).toBe(0);

    const alphaIdx = entries.findIndex((item) => item.shikigamiId === 'custom-custom-alpha');
    const betaIdx = entries.findIndex((item) => item.shikigamiId === 'custom-custom-beta');
    expect(alphaIdx).toBeGreaterThanOrEqual(0);
    expect(betaIdx).toBeGreaterThan(alphaIdx);
  });
});

describe('pet-animations 分支覆盖', () => {
  it('覆盖非内置角色动作译名、未知动作原名回退及非法输入过滤', () => {
    expect(labelForPetAnimation('ootengu', 'custom_unmapped_clip')).toBe('custom_unmapped_clip');
    expect(labelForPetAnimation('custom-hero', 'skill1')).toBe('技能 1');
    expect(labelForPetAnimation('custom-hero', 'mystery_pose')).toBe('mystery_pose');
    expect(parsePetAnimationsJson('custom-hero', 'not-array')).toEqual([]);

    const parsed = parsePetAnimationsJson('custom-hero', [
      null,
      ['nested'],
      { name: 'bad name!' },
      { name: 'idle', duration: Number.NaN, frames: 24 },
      { name: 'skill2', duration: 1.2 },
    ]);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({ id: 'idle', duration: 0, featured: true });
    expect(parsed[1]).toMatchObject({ id: 'skill2', label: '技能 2', featured: false });

    const fromGltf = buildAnimationClipsFromNames('custom-hero', [
      { name: 'win', duration: 1.5 },
      { name: 'tiny', duration: 0.01 },
    ]);
    expect(fromGltf.map((clip) => clip.id)).toEqual(['win']);
  });
});

describe('pet-menu-config 分支覆盖', () => {
  it('覆盖非法顶层结构、脏条目跳过、缺省显隐/标签、未知项移动及重排重复项', () => {
    const def = defaultPetMenuConfig();
    expect(parsePetMenuConfig(JSON.stringify({ version: 2, items: [] }))).toEqual(def);
    expect(parsePetMenuConfig(JSON.stringify([1, 2]))).toEqual(def);

    const parsed = parsePetMenuConfig(
      JSON.stringify({
        version: 1,
        items: [null, ['bad'], { id: 'workbench', visible: 'yes', label: '   ' }],
      }),
    );
    const workbench = parsed.items.find((item) => item.id === 'workbench');
    expect(workbench).toEqual({ id: 'workbench', label: '打开工作台', visible: true });

    expect(movePetMenuItem(def, 'unknown' as never, 'up')).toBe(def);
    const reordered = reorderPetMenuItems(def, ['quit', 'quit', 'workbench']);
    expect(reordered.items[0].id).toBe('quit');
    expect(reordered.items[1].id).toBe('workbench');
    expect(reordered.items).toHaveLength(def.items.length);
  });
});
