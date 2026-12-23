/** @file 启动网络诊断的纯数据模型：校验原生探测结果，只保留耗时、假 IP 标记和固定失败类别。 */

/** 允许记录的失败类别，原生层只会返回这三种固定短语。 */
const allowedErrors = ['dns_failed', 'connect_timeout', 'connect_failed'] as const;
/** 毫秒数上限，超过一分钟的数值视为损坏而丢弃。 */
const maxMs = 60_000;

/** 单个网易域名的探测结果；未知值缺省，不保存解析出的地址。 */
export interface NetworkProbeItem {
  /** 目标域名。 */
  readonly host: string;
  /** 域名解析耗时和 TCP 连接耗时，单位毫秒；失败时缺省。 */
  readonly dnsMs?: number;
  readonly connectMs?: number;
  /** 解析结果是否在代理假 IP 网段，说明流量可能被代理软件接管。 */
  readonly fakeIp: boolean;
  /** 固定失败类别；成功时缺省。 */
  readonly error?: (typeof allowedErrors)[number];
}

/** 一次启动的网络诊断汇总。 */
export interface NetworkProbe {
  readonly items: readonly NetworkProbeItem[];
  /** 被识别为假 IP 的域名数量，以及成功连接中最慢的一次，单位毫秒。 */
  readonly fakeIpCount: number;
  readonly slowestConnectMs?: number;
}

/** 读取合法毫秒数。@param value 原生字段。@returns 有限且在范围内的数值，否则缺省。 */
function readMs(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= maxMs
    ? value
    : undefined;
}

/** 校验原生探测返回值。@param raw invoke 的未信任结果。@returns 至少含一个合法项的汇总，否则缺省。 */
export function parseNetworkProbe(raw: unknown): NetworkProbe | undefined {
  if (!Array.isArray(raw)) return undefined;
  const items: NetworkProbeItem[] = [];
  for (const entry of raw.slice(0, 10)) {
    if (typeof entry !== 'object' || entry === null) continue;
    const record = entry as Record<string, unknown>;
    const host = record.host;
    if (typeof host !== 'string' || host.length === 0 || host.length > 64) continue;
    const error = allowedErrors.find((item) => item === record.error);
    items.push({
      host,
      dnsMs: readMs(record.dns_ms),
      connectMs: readMs(record.connect_ms),
      fakeIp: record.fake_ip === true,
      error,
    });
  }
  if (items.length === 0) return undefined;
  const connects = items.flatMap((item) => (item.connectMs === undefined ? [] : [item.connectMs]));
  return {
    items,
    fakeIpCount: items.filter((item) => item.fakeIp).length,
    slowestConnectMs: connects.length ? Math.max(...connects) : undefined,
  };
}
