/** @file 验证虚拟定位的搜索解析：粘贴坐标的识别、越界拒绝，以及名称查询的失败与空结果。 */
import { afterEach, expect, it, vi } from 'vitest';
import { parseCoordinateText, searchPlace } from '../src/features/virtual-location/location-search';
import { formatCurrent } from '../src/features/virtual-location/location-format';

afterEach(() => vi.restoreAllMocks());

it('识别逗号、中文逗号和空格分隔的坐标，纬度在前', () => {
  expect(parseCoordinateText('29.656608, 106.47892')).toMatchObject({
    lat: 29.656608,
    lng: 106.47892,
  });
  expect(parseCoordinateText(' 31.23，121.47 ')).toMatchObject({ lat: 31.23, lng: 121.47 });
  expect(parseCoordinateText('-33.9 151.2')).toMatchObject({ lat: -33.9, lng: 151.2 });
});

it('越界、缺项或带文字的内容不当作坐标', () => {
  expect(parseCoordinateText('91, 10')).toBeNull();
  expect(parseCoordinateText('10, 181')).toBeNull();
  expect(parseCoordinateText('10')).toBeNull();
  expect(parseCoordinateText('上海 31.2, 121.4')).toBeNull();
});

it('名称查询返回首条结果；无结果为空；网络失败给出中文提示', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch');
  fetchMock.mockResolvedValueOnce(
    new Response(
      JSON.stringify([{ lat: '31.2', lon: '121.4', display_name: '五角场, 杨浦区, 上海' }]),
    ),
  );
  expect(await searchPlace('五角场')).toEqual({ name: '五角场', lat: 31.2, lng: 121.4 });
  fetchMock.mockResolvedValueOnce(new Response('[]'));
  expect(await searchPlace('不存在的地方')).toBeNull();
  fetchMock.mockRejectedValueOnce(new TypeError('offline'));
  await expect(searchPlace('上海')).rejects.toThrow('地点搜索失败');
});

it('游戏当前坐标按绝对值大于 90 的一项判断经度，缺失与空值分别表达', () => {
  const outcome = (current?: Record<string, unknown>) => ({
    status: 'ok',
    applied: false,
    current,
  });
  expect(formatCurrent(outcome({ win32_pos: { values: [106.47892, 29.656608] } }))).toBe(
    '29.656608, 106.478920',
  );
  expect(formatCurrent(outcome({ win32_pos: { values: [29.656608, 106.47892] } }))).toBe(
    '29.656608, 106.478920',
  );
  expect(formatCurrent(outcome({ win32_pos: null }))).toBe('暂无定位');
  expect(formatCurrent(outcome())).toBe('');
});
