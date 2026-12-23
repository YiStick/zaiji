/** @file 验证表格里的结界卡图文显示、加载失败和未知类型，不借用其他卡片图片。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { DataTableCell } from '../../src/features/account-read/components/DataTableCell';
import { RealmCardIdentity } from '../../src/features/assets/RealmCardIdentity';

it('结界卡名称列显示原版图标和文字，数量列继续显示实际数值', () => {
  /** rerender 与 container 模拟同一表格单元格切换列，图标不代替数量。 */
  const { container, rerender } = render(
    <DataTableCell tab="realm_cards" field="name" row={{ name: '食趣', total: 2 }} />,
  );
  expect(screen.getByText('食趣')).toBeTruthy();
  expect(container.querySelector('img')?.getAttribute('src')).toBe(
    '/assets/realm-cards/200511.png',
  );
  rerender(<DataTableCell tab="realm_cards" field="total" row={{ name: '食趣', total: 2 }} />);
  expect(screen.getByText('2')).toBeTruthy();
  expect(container.querySelector('img')).toBeNull();
});

it('缺失及未知类型显示明确占位，名称和编号始终保留', () => {
  /** rerender 模拟已知缺图、未知编号及缺失名称，不制造图片映射。 */
  const { container, rerender } = render(<RealmCardIdentity name="伞结界" />);
  expect(screen.getByRole('img', { name: '伞结界图标暂缺' })).toBeTruthy();
  expect(screen.getByText('伞结界')).toBeTruthy();
  expect(container.querySelector('img')).toBeNull();
  rerender(<RealmCardIdentity name="未知结界卡（999999）" />);
  expect(screen.getByText('未知结界卡（999999）')).toBeTruthy();
  rerender(<DataTableCell tab="realm_cards" field="name" row={{}} />);
  expect(screen.getByText('未知结界卡')).toBeTruthy();
});

it('图片失败时保留名称，切换到其他卡片后正常加载新的图标', () => {
  /** rerender、container 用于模拟图片出错后账号或卡片切换。 */
  const { container, rerender } = render(<RealmCardIdentity name="太鼓" />);
  /** image 是当前真实渲染的图片元素，用错误事件模拟素材加载失败。 */
  const image = container.querySelector('img');
  expect(image).toBeTruthy();
  fireEvent.error(image!);
  expect(screen.getByRole('img', { name: '太鼓图标暂缺' })).toBeTruthy();
  expect(screen.getByText('太鼓')).toBeTruthy();
  rerender(<RealmCardIdentity name="蜜意珍馐" />);
  expect(container.querySelector('img')?.getAttribute('src')).toBe(
    '/assets/realm-cards/200526.png',
  );
});
