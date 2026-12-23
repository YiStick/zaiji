/** @file 核对共享御魂套装索引的方向映射、首领/助势集合与名称兜底规则。 */
import { describe, expect, it } from 'vitest';
import {
  assistSuitIds,
  assistSuitNames,
  bossSuitIds,
  bossSuitNames,
  EMPTY_SUIT_ID_SET,
  isAssistSuitId,
  isBossSuitId,
  suitDirectionById,
  suitIdsByDirection,
  suitNameById,
  suitNameOf,
} from '../src/shared/catalog/soul-suit-index';

describe('shared soul-suit-index', () => {
  it('按目录完整映射套装名称、属性方向与首领/助势编号', () => {
    expect(suitNameOf('300030')).toBe('破势');
    expect(suitNameOf(300052)).toBe('荒骷髅');
    expect(suitNameOf(null)).toBe('未知御魂');
    expect(suitNameOf('999999', '未收录')).toBe('未收录');

    expect(suitDirectionById.get('300030')).toBe('暴击套');
    expect(suitDirectionById.get('300052')).toBe('首领御魂');
    expect(isBossSuitId('300052')).toBe(true);
    expect(isBossSuitId('300030')).toBe(false);
    expect(bossSuitNames.has('荒骷髅')).toBe(true);
    expect(bossSuitIds.size).toBe(bossSuitNames.size);

    expect(assistSuitNames.size).toBeGreaterThan(0);
    expect(assistSuitIds.size).toBe(assistSuitNames.size);
    for (const id of assistSuitIds) {
      expect(isAssistSuitId(id)).toBe(true);
      expect(assistSuitNames.has(suitNameById[id])).toBe(true);
    }
    expect(isAssistSuitId('300030')).toBe(false);
    expect(suitIdsByDirection.get('暴击套')?.has('300030')).toBe(true);
    expect(EMPTY_SUIT_ID_SET.size).toBe(0);
  });
});
