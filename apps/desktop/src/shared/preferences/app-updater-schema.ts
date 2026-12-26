/** @file 应用增量更新本机设置载荷校验（供 `client-settings-schema.ts` 白名单同步验证）。 */
import { validateHttpsMirrorPrefix } from './https-mirror-url';

/**
 * 校验 `zaiji-app-updater-v1` 独立设置对象结构与镜像加速前缀合法性。
 * @param parsed 已反序列化的未知 JSON 对象。
 * @returns 无返回值，格式非法时抛出明确错误。
 */
export function validateAppUpdaterConfigPayload(parsed: unknown): void {
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('应用更新配置格式无效。');
  }
  const record = parsed as Record<string, unknown>;
  if (record.version !== 1) {
    throw new Error('应用更新配置版本无效。');
  }
  if (typeof record.autoCheckOnStartup !== 'boolean') {
    throw new Error('启动自动检查更新开关无效。');
  }
  if (typeof record.mirrorPrefix !== 'string' || record.mirrorPrefix.length > 200) {
    throw new Error('更新镜像加速前缀格式无效。');
  }
  const mirrorErr = validateHttpsMirrorPrefix(record.mirrorPrefix);
  if (mirrorErr) {
    throw new Error(mirrorErr);
  }
}
