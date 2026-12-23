/** @file 验证常用资源按编号对应当前快照数量，而不依赖快照中的名称。 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ResourceInventory } from '../../src/features/account-read/components/ResourceInventory';
import { nameResources } from '../../src/features/account-read/model/name-resources';

describe('资源编号映射', () => {
  it('同一编号在不同快照显示各自的数量，包括零', () => {
    const { rerender } = render(
      <ResourceInventory
        items={[
          { id: 900002, amount: 1234 },
          { id: 490001, amount: 0 },
        ]}
      />,
    );
    expect(screen.getByText('1,234')).toBeTruthy();
    expect(screen.getByText('勾玉').parentElement?.textContent).toContain('1,234');
    expect(screen.queryByText(/资源 ID/)).toBeNull();
    expect(screen.getByText('神秘的符咒').parentElement?.textContent).toContain('0');
    rerender(<ResourceInventory items={[{ id: '900002', amount: 9 }]} />);
    expect(screen.getByText('勾玉').parentElement?.textContent).toContain('9');
    expect(screen.queryByText('1,234')).toBeNull();
  });

  it('未知编号保留名称和数量，不套用已知映射', () => {
    expect(nameResources([{ id: 123, amount: 42, name: '其他道具' }])).toEqual([
      { id: 123, amount: 42, name: '其他道具' },
    ]);
    expect(nameResources(null)).toBeNull();
  });
});
