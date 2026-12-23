/** @file 验证资源盘点不会把缺失值当成零，并正确显示同名资源的数量。 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ResourceInventory } from '../../src/features/account-read/components/ResourceInventory';

describe('资源盘点', () => {
  it('按名称分类并保留各自的数量', () => {
    render(
      <ResourceInventory
        items={[
          { id: 1, name: '勾玉', amount: 0 },
          { id: 2, name: '勾玉', amount: 1234 },
          { id: 3, name: '神秘的符咒', amount: 8 },
        ]}
      />,
    );
    expect(screen.getAllByText('勾玉')).toHaveLength(2);
    expect(screen.getByText('0')).toBeTruthy();
    expect(screen.getByText('1,234')).toBeTruthy();
    expect(screen.getByText('神秘的符咒').parentElement?.textContent).toContain('8');
    expect(screen.queryByText(/资源 ID/)).toBeNull();
    expect(screen.getAllByText('未匹配').length).toBeGreaterThan(0);
  });
});
