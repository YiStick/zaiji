/** @file 验证外观卡片持有判断及灰度状态边界。 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AppearanceCard } from '../../src/features/appearance/AppearanceCard';
import type { AppearanceEntry } from '../../src/features/appearance/catalog';
import { appearanceOwnership } from '../../src/features/appearance/ownership';

/** 代表一件已核对编号的皮肤资料。 */
const skin: AppearanceEntry = {
  id: '413412',
  kind: 'skin',
  name: '灭道殉神',
  ownerName: '鬼王酒吞童子',
  imageSource: 'https://example.test/skin.png',
};

describe('外观资产', () => {
  it('按角色资源判断皮肤持有，缺失快照保留未知', () => {
    expect(appearanceOwnership(skin, new Map([['413412', { id: 413412, amount: 1 }]]))).toBe(
      'owned',
    );
    expect(appearanceOwnership(skin, new Map())).toBe('missing');
    expect(appearanceOwnership(skin, null)).toBe('unknown');
    expect(
      appearanceOwnership(
        { ...skin, kind: 'frame' },
        new Map([['413412', { id: 413412, amount: 1 }]]),
      ),
    ).toBe('unknown');
  });
  it('限时头像框按游戏到期时间与快照时间判断，缺少日期保留未知', () => {
    /** frame 和 entries 对应游戏中读取的限时头像框。 */
    const frame: AppearanceEntry = { id: '901163', kind: 'frame', name: '守护者.初级' };
    const entries = new Map([['901163', { id: 901163, amount: 12, expiresAt: 1798421174 }]]);
    expect(appearanceOwnership(frame, entries, '2026-10-31T00:00:00Z')).toBe('owned');
    expect(appearanceOwnership(frame, entries, '2027-01-01T00:00:00Z')).toBe('missing');
    expect(appearanceOwnership(frame, entries)).toBe('unknown');
  });
  it('未持有卡片使用灰度类，已持有卡片保留彩色', () => {
    const { rerender } = render(<AppearanceCard entry={skin} ownership="missing" />);
    expect(screen.getByText('未持有').closest('article')?.classList.contains('missing')).toBe(true);
    rerender(<AppearanceCard entry={skin} ownership="owned" />);
    expect(screen.getByText('已持有').closest('article')?.classList.contains('owned')).toBe(true);
  });
});
