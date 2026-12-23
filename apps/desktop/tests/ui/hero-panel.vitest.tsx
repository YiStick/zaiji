/** @file 验证同等级不同星级的真实面板、觉醒差异和手动覆盖恢复。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { useHeroPanel } from '../../src/features/soul-calculator/hooks/useHeroPanel';

it('五星35级和六星35级分别加载准确数据；降星限制等级，手动输入可恢复', async () => {
  const { result } = renderHook(useHeroPanel);
  expect(result.current.base.attack).toBe(4154);
  act(() => result.current.select({ star: 5 }));
  expect(result.current.selection.level).toBe(35);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.base.attack).toBe(2498.6);
  expect(result.current.base.hp).toBe(8368.72);
  act(() => result.current.select({ star: 6 }));
  expect(result.current.selection.level).toBe(35);
  await waitFor(() => expect(result.current.base.attack).toBe(3179.05));
  expect(result.current.base.hp).toBe(9533.65);
  act(() => result.current.edit({ ...result.current.base, attack: 1234 }));
  expect(result.current.edited).toBe(true);
  act(() => result.current.restore());
  await waitFor(() => expect(result.current.base.attack).toBe(3179.05));
  act(() => result.current.select({ star: 2, level: 1, awake: 'unawakened' }));
  await waitFor(() => expect(result.current.base.attack).toBe(184.15));
  act(() => result.current.select({ awake: 'awake' }));
  await waitFor(() => expect(result.current.base.attack).toBe(196.85));
});

it('快速切换后旧请求不覆盖新形态，SP没有觉醒形态；手动模式清空旧面板', async () => {
  const { result } = renderHook(useHeroPanel);
  act(() => result.current.select({ star: 2, level: 1 }));
  act(() => result.current.select({ name: '少羽大天狗', star: 6, level: 40 }));
  await waitFor(() => expect(result.current.base.attack).toBe(3484));
  expect(result.current.selection.awake).toBe('none');
  act(() => result.current.select({ name: '' }));
  expect(result.current.base.attack).toBe(0);
});
