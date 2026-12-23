/** @file 校验桌崽位置设置模型：默认值、5 点锚点识别、坐标清洗与损坏配置回退。 */
import { describe, expect, it } from 'vitest';
import {
  defaultPetPositionConfig,
  isPetPositionAnchor,
  parsePetPositionConfig,
  PET_POSITION_ANCHOR_OPTIONS,
  petPositionAnchorLabel,
  type PetPositionAnchor,
} from '../src/features/desktop-pet/model/pet-position-config';

describe('pet-position-config 纯函数校验', () => {
  it('默认配置为右下角且开启记忆上次关闭位置，并包含 5 个锚点', () => {
    expect(defaultPetPositionConfig()).toEqual({
      anchor: 'bottom-right',
      rememberLastPosition: true,
      lastPosition: null,
    });
    expect(PET_POSITION_ANCHOR_OPTIONS.map((item) => item.id)).toEqual([
      'top-left',
      'top-right',
      'center',
      'bottom-left',
      'bottom-right',
    ]);
    expect(isPetPositionAnchor('top-left')).toBe(true);
    expect(isPetPositionAnchor('top-right')).toBe(true);
    expect(isPetPositionAnchor('bottom-left')).toBe(true);
    expect(isPetPositionAnchor('bottom-right')).toBe(true);
    expect(isPetPositionAnchor('center')).toBe(true);
    expect(isPetPositionAnchor('left')).toBe(false);
    expect(isPetPositionAnchor(null)).toBe(false);
  });

  it('清洗合法坐标、保留多屏负坐标，并拦截越界与哨兵坐标', () => {
    expect(
      parsePetPositionConfig({
        anchor: 'center',
        rememberLastPosition: false,
        lastPosition: { x: -1200.4, y: 240.6 },
      }),
    ).toEqual({
      anchor: 'center',
      rememberLastPosition: false,
      lastPosition: { x: -1200, y: 241 },
    });

    // 拦截 Windows 最小化哨兵 -32000、非有限数值与越界大数。
    for (const badPos of [
      null,
      [],
      { x: '1', y: 2 },
      { x: Number.NaN, y: 10 },
      { x: Number.POSITIVE_INFINITY, y: 10 },
      { x: -32000, y: -32000 },
      { x: 40000, y: 100 },
    ]) {
      expect(
        parsePetPositionConfig({
          anchor: 'top-right',
          rememberLastPosition: true,
          lastPosition: badPos,
        }).lastPosition,
      ).toBeNull();
    }
  });

  it('非对象或非法字段安全回退默认值，锚点文案含兜底', () => {
    expect(parsePetPositionConfig(null)).toEqual(defaultPetPositionConfig());
    expect(parsePetPositionConfig([])).toEqual(defaultPetPositionConfig());
    expect(
      parsePetPositionConfig({
        anchor: 'invalid',
        rememberLastPosition: 'yes',
        lastPosition: 'bad',
      }),
    ).toEqual(defaultPetPositionConfig());
    expect(petPositionAnchorLabel('top-left')).toBe('左上角');
    expect(petPositionAnchorLabel('center')).toBe('屏幕中间');
    expect(petPositionAnchorLabel('unknown' as PetPositionAnchor)).toBe('右下角');
  });
});
