/** @file 验证技能按式神加载的请求范围、并发复用、失败重试和角色隔离。 */
import { expect, it, vi } from 'vitest';
import { createHeroSkillLoader } from '../src/shared/catalog/hero-skill-loader';

it('只加载所需分片，并发及重复请求复用已成功的同一分片', async () => {
  /** shared 包含两个式神；other 是第二个式神的另一份资料；unused 不应加载。 */
  const shared = vi.fn(async () => [
    { heroId: '1', id: '11' },
    { heroId: '2', id: '21' },
  ]);
  const other = vi.fn(async () => [{ heroId: '2', id: '22' }]);
  const unused = vi.fn(async () => [{ heroId: '3', id: '31' }]);
  const load = createHeroSkillLoader(
    { 1: ['shared'], 2: ['shared', 'other'], 3: ['unused'] },
    { shared, other, unused },
  );
  const results = await Promise.all([load(1), load('1'), load(2)]);
  expect(results[0].map((record) => record.id)).toEqual(['11']);
  expect(results[1]).toEqual(results[0]);
  expect(results[2].map((record) => record.id)).toEqual(['21', '22']);
  await load(1);
  expect(shared).toHaveBeenCalledOnce();
  expect(other).toHaveBeenCalledOnce();
  expect(unused).not.toHaveBeenCalled();
});

it('失败后只重新导入失败分片，不永久缓存错误或丢弃成功分片', async () => {
  /** ready 一直成功；retry 先失败再成功，模拟离线文件短暂加载失败。 */
  const ready = vi.fn(async () => [{ heroId: '1', id: '11' }]);
  const retry = vi
    .fn()
    .mockRejectedValueOnce(new Error('暂时不可用'))
    .mockResolvedValueOnce([{ heroId: '1', id: '12' }]);
  const load = createHeroSkillLoader({ 1: ['ready', 'retry'] }, { ready, retry });
  await expect(load(1)).rejects.toThrow('暂时不可用');
  expect((await load(1)).map((record) => record.id)).toEqual(['11', '12']);
  expect(ready).toHaveBeenCalledOnce();
  expect(retry).toHaveBeenCalledTimes(2);
});

it('未知式神不加载无关资料，已声明却缺失的分片明确报错', async () => {
  /** source 是存在的分片；index 中缺失的路径不能当成该式神没有技能。 */
  const source = vi.fn(async () => []);
  const load = createHeroSkillLoader({ 1: ['missing'], 2: ['source'] }, { source });
  await expect(load(999)).resolves.toEqual([]);
  await expect(load('__proto__')).resolves.toEqual([]);
  await expect(load('constructor')).resolves.toEqual([]);
  await expect(load(1)).rejects.toThrow('未包含');
  await expect(load(1)).rejects.toThrow('未包含');
  expect(source).not.toHaveBeenCalled();
});
