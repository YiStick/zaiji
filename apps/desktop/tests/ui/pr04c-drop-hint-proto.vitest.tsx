/** @file PR-04C UI 回归测试：验证含 __proto__/toString 原型键散件的「短板胚子」抽屉渲染零白屏崩溃。 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { SoulRecord } from '../../src/shared/types/account-types';
import { LoadoutUpgradePane } from '../../src/features/soul-analysis/components/LoadoutUpgradePane';
import { buildSoulBuckets } from '../../src/features/soul-analysis/model/soul-buckets';
import { diagnoseLoadoutUpgrade } from '../../src/features/soul-analysis/model/upgrade-advisor';

describe('PR-04C 原型键御魂在 LoadoutUpgradePane 渲染安全性', () => {
  it('散件配装含 __proto__/toString/constructor/valueOf suitId 时渲染刷本指引字符串且不崩溃', () => {
    const protoKeys = ['__proto__', 'toString', 'constructor', 'valueOf', '__proto__', 'toString'];
    const pieces: SoulRecord[] = ([1, 2, 3, 4, 5, 6] as const).map((pos, idx) => ({
      uid: `proto-${pos}`,
      suitId: protoKeys[idx],
      name: '',
      equipId: (10 + pos) * 10000 + 6,
      strongLevel: 15,
      baseAttrs: { defenseAdditionVal: 100 },
      randomAttrs: { speedAdditionVal: 10 + pos },
      randomAttrRolls: [['speedAdditionVal', 1]],
    }));
    const buckets = buildSoulBuckets(pieces);
    const advice = diagnoseLoadoutUpgrade(
      {
        targetId: 'scatter-1',
        targetLabel: '散件一速',
        pieces,
        focusKeys: ['speedAdditionVal'],
        mode: 'speed',
      },
      buckets,
    );
    expect(() => render(<LoadoutUpgradePane advice={advice} />)).not.toThrow();
    expect(screen.getByText('未知套装(__proto__)')).toBeTruthy();
  });
});
