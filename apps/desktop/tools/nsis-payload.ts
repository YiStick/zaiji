/** @file 按 Tauri 的 NSIS 类型标记补丁计算包内主程序哈希，源文件保持只读。 */
import { ok } from 'node:assert/strict';
import { createHash } from 'node:crypto';

/**
 * 计算 Tauri 打包时的实际主程序哈希；只接受唯一的已知类型标记。
 * tauri-utils 2.10.2 的 platform.rs 定义 UNK 为未打包、NSS 为 NSIS；打包器完成后恢复源文件。
 * @param source 打包后恢复为 UNK 的主程序原文。
 * @returns 用替换后标记和原有字节视图计算的完整 SHA-256。
 */
export function nsisPayloadSha256(source: Buffer): string {
  /** marker 是 Tauri 保留标记，不搜索或忽略任意二进制差异。 */
  const marker = Buffer.from('__TAURI_BUNDLE_TYPE_VAR_UNK', 'ascii');
  const index = source.indexOf(marker);
  ok(index >= 0 && source.indexOf(marker, index + 1) < 0, 'Tauri 类型标记缺失或重复');
  /** suffix 指向类型后缀起点；两段 subarray 共享原有缓冲区。 */
  const suffix = index + marker.length - 3;
  return createHash('sha256')
    .update(source.subarray(0, suffix))
    .update('NSS', 'ascii')
    .update(source.subarray(suffix + 3))
    .digest('hex');
}
