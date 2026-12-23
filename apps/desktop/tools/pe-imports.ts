/** @file 提供安装包验收共用的 Windows PE 导入表解析、SHA-256 计算与 Ed25519 发布公钥核验。 */
import { ok } from 'node:assert/strict';
import { createHash, createPublicKey } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** Ed25519 SPKI DER 固定 12 字节 ASN.1 算法前缀（RFC 8410）。 */
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

/**
 * 读取 Windows PE 的直接依赖，确认主程序与读取组件为 x64 且不依赖额外动态 VC 运行库。
 * @param data 完整程序文件字节。
 * @returns 程序机器架构码与导入 DLL 名称列表。
 */
export function peImports(data: Buffer): { machine: number; imports: string[] } {
  const pe = data.readUInt32LE(60);
  ok(data.toString('ascii', pe, pe + 4) === 'PE\0\0', '不是有效 PE 程序');
  const optional = pe + 24;
  const size = data.readUInt16LE(pe + 20);
  const count = data.readUInt16LE(pe + 6);
  const sections = Array.from({ length: count }, (_, index) => {
    const position = optional + size + index * 40;
    return {
      size: Math.max(data.readUInt32LE(position + 8), data.readUInt32LE(position + 16)),
      rva: data.readUInt32LE(position + 12),
      raw: data.readUInt32LE(position + 20),
    };
  });
  function offset(rva: number): number {
    const section = sections.find((item) => rva >= item.rva && rva < item.rva + item.size);
    return section ? section.raw + rva - section.rva : rva;
  }
  const directory = optional + (data.readUInt16LE(optional) === 0x20b ? 112 : 96);
  const imports: string[] = [];
  let position = offset(data.readUInt32LE(directory + 8));
  while (position && data.readUInt32LE(position + 12)) {
    const start = offset(data.readUInt32LE(position + 12));
    const end = data.indexOf(0, start);
    ok(end >= start, 'PE 依赖名称未结束');
    imports.push(data.toString('ascii', start, end));
    position += 20;
  }
  return { machine: data.readUInt16LE(pe + 4), imports };
}

/**
 * 计算完整内容 SHA-256 摘要。
 * @param data 文件字节。
 * @returns 小写十六进制 SHA-256 字符串。
 */
export function sha256(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * 校验正式发版内置的 `updater.pub` 是否已配置合法的 32 字节 Ed25519 公钥。
 * @param pubkeyPath 公钥文件路径。
 */
export function verifyUpdaterPublicKeyFile(pubkeyPath: string): void {
  const raw = readFileSync(pubkeyPath, 'utf8');
  const keyLine = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith('#'));
  ok(keyLine, '正式版打包前必须在 src-tauri/updater.pub 配置有效的 Ed25519 发布公钥');
  ok(
    /^[A-Za-z0-9+/]{43}=$/.test(keyLine),
    'src-tauri/updater.pub 公钥不是合法的 32 字节 Base64 编码',
  );
  const rawBytes = Buffer.from(keyLine, 'base64');
  ok(rawBytes.length === 32, 'src-tauri/updater.pub 解码长度必须为 32 字节');
  const keyObj = createPublicKey({
    key: Buffer.concat([ED25519_SPKI_PREFIX, rawBytes]),
    format: 'der',
    type: 'spki',
  });
  ok(keyObj.asymmetricKeyType === 'ed25519', 'src-tauri/updater.pub 不是有效 Ed25519 公钥');
}
