/** @file 验证逻辑图片映射按类别载入、同请求复用、后缀保留和失败重试。 */
import { expect, it, vi } from 'vitest';
import { createImageResolver } from '../src/shared/images/image-resolver';

it('只载入实际使用类别，重复逻辑编号共享地址，查询参数和片段不丢失', async () => {
  /** load、unused、resolver 是实际使用类别、未使用类别及共享缓存。 */
  const load = vi.fn(async () => ({
    default: { 'one.png': 'a'.repeat(24) + '.webp', 'two.png': 'a'.repeat(24) + '.webp' },
  }));
  const unused = vi.fn(async () => ({ default: {} }));
  const resolver = createImageResolver({ cosmetics: load, skills: unused });
  expect(resolver.peek('/assets/cosmetics/one.png')).toBeUndefined();
  expect(
    await Promise.all([
      resolver.resolve('/assets/cosmetics/one.png?v=9#one'),
      resolver.resolve('/assets/cosmetics/two.png'),
    ]),
  ).toEqual([
    `/assets/images/${'a'.repeat(24)}.webp?v=9#one`,
    `/assets/images/${'a'.repeat(24)}.webp`,
  ]);
  expect(load).toHaveBeenCalledTimes(1);
  expect(unused).not.toHaveBeenCalled();
  expect(resolver.peek('/assets/cosmetics/two.png')).toContain('/assets/images/');
  expect(await resolver.resolve('/assets/cosmetics/missing.png')).toBe(
    '/assets/cosmetics/missing.png',
  );
});

it('失败不污染缓存，后续可重试；外部地址、空值和不合法映射保持原样', async () => {
  /** attempts 控制一次真实拒绝后恢复，resolver 不把失败 Promise 永久缓存。 */
  let attempts = 0;
  const resolver = createImageResolver({
    skills: async () => {
      if (++attempts === 1) throw new Error('chunk unavailable');
      return {
        default: { '1.png': `${'b'.repeat(24)}.png`, 'bad.png': 'https://unexpected.test/a.webp' },
      };
    },
  });
  expect(await resolver.resolve('/assets/skills/1.png')).toBe('/assets/skills/1.png');
  expect(await resolver.resolve('/assets/skills/1.png')).toContain('/assets/images/');
  expect(attempts).toBe(2);
  expect(resolver.peek(undefined)).toBeUndefined();
  expect(await resolver.resolve('data:image/png;base64,abc')).toBe('data:image/png;base64,abc');
  expect(await resolver.resolve('https://images.test/a.png')).toBe('https://images.test/a.png');
  expect(await resolver.resolve('/assets/skills/bad.png')).toBe('/assets/skills/bad.png');
  expect(resolver.peek('/assets/unlisted/1.png')).toBe('/assets/unlisted/1.png');
});
