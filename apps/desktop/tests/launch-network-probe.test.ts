/** @file 校验启动网络诊断的解析：只保留合法耗时、假 IP 标记和固定失败类别。 */
import { expect, it } from 'vitest';
import { parseNetworkProbe } from '../src/features/multi-launch/model/network-probe';

it('汇总连接耗时与假 IP 数量', () => {
  const probe = parseNetworkProbe([
    { host: 'mpay.netease.com', dns_ms: 12, connect_ms: 30, fake_ip: true, error: null },
    { host: 'www.163.com', dns_ms: 3, connect_ms: 120, fake_ip: false, error: null },
  ]);
  expect(probe?.fakeIpCount).toBe(1);
  expect(probe?.slowestConnectMs).toBe(120);
  expect(probe?.items[0]).toMatchObject({ host: 'mpay.netease.com', connectMs: 30, fakeIp: true });
});

it('失败项缺省连接耗时并保留固定失败类别，未知类别被丢弃', () => {
  const probe = parseNetworkProbe([
    { host: 'a.netease.com', dns_ms: null, connect_ms: null, fake_ip: false, error: 'dns_failed' },
    {
      host: 'b.netease.com',
      dns_ms: 1,
      connect_ms: null,
      fake_ip: false,
      error: '10.0.0.1 refused',
    },
  ]);
  expect(probe?.items[0]).toMatchObject({ error: 'dns_failed', connectMs: undefined });
  expect(probe?.items[1]?.error).toBeUndefined();
  expect(probe?.slowestConnectMs).toBeUndefined();
});

it('拒绝非数组、损坏耗时和无效域名，没有合法项时缺省', () => {
  expect(parseNetworkProbe('x')).toBeUndefined();
  expect(parseNetworkProbe([{ host: '', connect_ms: 5 }, null, 7])).toBeUndefined();
  const probe = parseNetworkProbe([
    { host: 'ok.netease.com', dns_ms: -1, connect_ms: Number.NaN, fake_ip: 'yes' },
    { host: 'slow.netease.com', connect_ms: 999_999 },
  ]);
  expect(probe?.items.map((item) => item.connectMs)).toEqual([undefined, undefined]);
  expect(probe?.fakeIpCount).toBe(0);
});
