/** @file 验证角色头像安全白名单校验、本地头像框图鉴映射与 Unicode 安全首字提取。 */
import { describe, expect, it } from 'vitest';
import {
  extractRoleInitial,
  resolveRoleAvatarFrameUrl,
  resolveSafeRoleAvatarUrl,
  resolveSafeRoleFrameUrl,
} from '../src/shared/identity/role-avatar';

/** 64 位小写十六进制哈希样本，用于验证受限本地头像协议格式。 */
const VALID_HASH = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';

describe('extractRoleInitial', () => {
  it('提取首个完整 Unicode 字符，空值与空白兜底为阴', () => {
    expect(extractRoleInitial('晴明测试')).toBe('晴');
    expect(extractRoleInitial('  为砚  ')).toBe('为');
    expect(extractRoleInitial('𠀀景')).toBe('𠀀');
    expect(extractRoleInitial('🌟星辉')).toBe('🌟');
    expect(extractRoleInitial('')).toBe('阴');
    expect(extractRoleInitial('   ')).toBe('阴');
    expect(extractRoleInitial(null)).toBe('阴');
    expect(extractRoleInitial(undefined)).toBe('阴');
  });
});

describe('resolveSafeRoleAvatarUrl', () => {
  it('放行本地打包静态图片与受限本地头像协议地址', () => {
    expect(resolveSafeRoleAvatarUrl('/assets/roles/10.png')).toBe('/assets/roles/10.png');
    expect(resolveSafeRoleAvatarUrl(' /assets/shikigami/219.webp ')).toBe(
      '/assets/shikigami/219.webp',
    );
    expect(resolveSafeRoleAvatarUrl('/assets/cosmetics/a-b_1.JPEG')).toBe(
      '/assets/cosmetics/a-b_1.JPEG',
    );
    expect(resolveSafeRoleAvatarUrl('/assets/nested/sub/icon.avif')).toBe(
      '/assets/nested/sub/icon.avif',
    );
    expect(resolveSafeRoleAvatarUrl(`http://avatar.localhost/${VALID_HASH}.png`)).toBe(
      `http://avatar.localhost/${VALID_HASH}.png`,
    );
    expect(resolveSafeRoleAvatarUrl(`http://avatar.localhost/${VALID_HASH}.jpg`)).toBe(
      `http://avatar.localhost/${VALID_HASH}.jpg`,
    );
    expect(resolveSafeRoleAvatarUrl(`http://avatar.localhost/${VALID_HASH}.webp`)).toBe(
      `http://avatar.localhost/${VALID_HASH}.webp`,
    );
  });

  it('严格拒绝外链、危险协议、SVG Data URI、目录穿越与畸形哈希', () => {
    const invalidInputs = [
      null,
      undefined,
      '',
      '   ',
      'http://onmyoji.fp.ps.netease.com/file/123456',
      'https://example.com/avatar.png',
      'javascript:alert(1)',
      'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      'data:image/png;base64,iVBORw0KGgo=',
      '/assets/../secret.png',
      '/assets/roles/10.svg',
      `https://avatar.localhost/${VALID_HASH}.png`,
      `http://avatar.localhost/${VALID_HASH.toUpperCase()}.png`,
      `http://avatar.localhost/${VALID_HASH.slice(0, 63)}.png`,
      `http://avatar.localhost/${VALID_HASH}0.png`,
      `http://avatar.localhost/${VALID_HASH}.gif`,
      `http://avatar.localhost/../${VALID_HASH}.png`,
      `http://avatar.localhost/${VALID_HASH}.png?x=1`,
    ];
    for (const raw of invalidInputs) {
      expect(resolveSafeRoleAvatarUrl(raw)).toBeNull();
    }
  });
});

describe('resolveSafeRoleFrameUrl 与 resolveRoleAvatarFrameUrl', () => {
  it('头像框地址仅放行本地静态资产，拒绝自定义协议和外链', () => {
    expect(resolveSafeRoleFrameUrl('/assets/cosmetics/frame-901756.png')).toBe(
      '/assets/cosmetics/frame-901756.png',
    );
    expect(resolveSafeRoleFrameUrl(`http://avatar.localhost/${VALID_HASH}.png`)).toBeNull();
    expect(resolveSafeRoleFrameUrl('https://cbg-yys.res.netease.com/101.png')).toBeNull();
    expect(resolveSafeRoleFrameUrl(null)).toBeNull();
  });

  it('按先 item_id 后 frame_id 顺序查本地头像框图鉴，无匹配返回 null', () => {
    /** 义手携心：headSkin=756, itemid=901756 -> 命中 frame-901756.png。 */
    expect(resolveRoleAvatarFrameUrl({ avatar_frame_id: 756, avatar_frame_item_id: 901756 })).toBe(
      '/assets/cosmetics/frame-901756.png',
    );

    /** 常青藤：headSkin=201, itemid=901780（本地图鉴以 201 索引）-> 回退命中 frame-201.png。 */
    expect(resolveRoleAvatarFrameUrl({ avatar_frame_id: 201, avatar_frame_item_id: 901780 })).toBe(
      '/assets/cosmetics/frame-201.png',
    );

    /** 默认头像框：headSkin=101, itemid=null -> 命中 frame-101.png。 */
    expect(resolveRoleAvatarFrameUrl({ avatar_frame_id: 101, avatar_frame_item_id: null })).toBe(
      '/assets/cosmetics/frame-101.png',
    );

    /** 缺失、非法值与未知编号均返回 null，不凭空猜测路径。 */
    expect(resolveRoleAvatarFrameUrl(null)).toBeNull();
    expect(resolveRoleAvatarFrameUrl({})).toBeNull();
    expect(resolveRoleAvatarFrameUrl({ avatar_frame_id: 0, avatar_frame_item_id: -1 })).toBeNull();
    expect(
      resolveRoleAvatarFrameUrl({ avatar_frame_id: 1.5, avatar_frame_item_id: Number.NaN }),
    ).toBeNull();
    expect(
      resolveRoleAvatarFrameUrl({ avatar_frame_id: 9999999, avatar_frame_item_id: 8888888 }),
    ).toBeNull();
  });
});
