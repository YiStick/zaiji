/** @file 全仓统一的前端 HTTPS 镜像加速前缀安全校验器（防凭据泄露、查询截断与本地私网 SSRF）。 */

const MAX_MIRROR_PREFIX_LENGTH = 200;

function hasAsciiControlOrSpace(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f || /\s/.test(value[i] ?? '')) return true;
  }
  return false;
}

function isForbiddenIpv4Octets(a: number, b: number, c: number, d: number): boolean {
  if ([a, b, c, d].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  return false;
}

function isForbiddenIpv6Literal(bracketedHost: string): boolean {
  const inner = bracketedHost.slice(1, -1).toLowerCase();
  if (!inner || inner === '::' || inner === '::1') return true;
  if (
    inner.startsWith('fe8') ||
    inner.startsWith('fe9') ||
    inner.startsWith('fea') ||
    inner.startsWith('feb') ||
    inner.startsWith('fc') ||
    inner.startsWith('fd') ||
    inner.startsWith('ff')
  ) {
    return true;
  }
  const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(inner);
  if (mappedHex) {
    const hi = Number.parseInt(mappedHex[1]!, 16);
    const lo = Number.parseInt(mappedHex[2]!, 16);
    return isForbiddenIpv4Octets((hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff);
  }
  const mappedDots = /^::ffff:(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(inner);
  if (mappedDots) {
    return isForbiddenIpv4Octets(
      Number(mappedDots[1]),
      Number(mappedDots[2]),
      Number(mappedDots[3]),
      Number(mappedDots[4]),
    );
  }
  return false;
}

function isForbiddenMirrorHost(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase();
  if (!host) return true;
  if (host.startsWith('[') && host.endsWith(']')) {
    return isForbiddenIpv6Literal(host);
  }
  const cleanHost = host.endsWith('.') ? host.slice(0, -1) : host;
  if (!cleanHost) return true;
  const ipv4Match = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(cleanHost);
  if (ipv4Match) {
    return isForbiddenIpv4Octets(
      Number(ipv4Match[1]),
      Number(ipv4Match[2]),
      Number(ipv4Match[3]),
      Number(ipv4Match[4]),
    );
  }
  if (
    cleanHost === 'localhost' ||
    cleanHost.endsWith('.localhost') ||
    cleanHost.endsWith('.local') ||
    cleanHost.endsWith('.internal') ||
    cleanHost.endsWith('.home.arpa') ||
    !cleanHost.includes('.')
  ) {
    return true;
  }
  return cleanHost.split('.').some((label) => label.length === 0);
}

/**
 * 校验 GitHub Release 加速镜像前缀：
 * 留空合法（表示直连官方源）；非空时必须为无内嵌凭据、无 `?`/`#`、指向公网域名的 `https://` 地址。
 * @param raw 用户输入或存储读取的原始镜像前缀字符串。
 * @returns 合法时返回 `null`，非法时返回面向用户的中文错误说明。
 */
export function validateHttpsMirrorPrefix(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_MIRROR_PREFIX_LENGTH) {
    return `镜像加速前缀长度不能超过 ${MAX_MIRROR_PREFIX_LENGTH} 个字符。`;
  }
  if (hasAsciiControlOrSpace(trimmed)) {
    return '镜像加速前缀必须以 https:// 开头且不能包含空白或控制字符。';
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '镜像加速前缀必须以 https:// 开头且为合法的 URL 地址。';
  }
  if (parsed.protocol !== 'https:' || !/^https:\/\//i.test(trimmed)) {
    return '镜像加速前缀必须以 https:// 开头。';
  }
  if (parsed.username !== '' || parsed.password !== '') {
    return '镜像加速前缀严禁包含账号或密码凭据。';
  }
  if (parsed.search !== '' || parsed.hash !== '') {
    return '镜像加速前缀不能包含查询参数（?）或片段锚点（#）。';
  }
  if (isForbiddenMirrorHost(parsed.hostname)) {
    return '镜像加速前缀仅支持公网 HTTPS 域名，禁止使用本地回环或内网地址。';
  }
  return null;
}
