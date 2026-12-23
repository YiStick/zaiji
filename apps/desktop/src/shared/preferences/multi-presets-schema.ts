/** @file 校验多开方案配置结构，阻止损坏的方案或窗口数据覆盖本机文件。 */

/** UUID 校验正则，与窗口和账号标识格式一致。 */
const uuidPattern = /^[0-9a-f-]{36}$/i;

/** 校验单个排列设置对象的类型和范围。
 * @param value 待校验的排列对象。
 * @param requireAll 是否要求包含全部字段；旧键允许缺失 mode/margin。
 * @returns 结构合法返回真。
 */
export function isValidLayoutSetting(value: unknown, requireAll: boolean): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  /** record 保留未受信任键，逐项核对整数范围与枚举值。 */
  const record = value as Record<string, unknown>;
  if (
    !Number.isInteger(record.columns) ||
    Number(record.columns) < 1 ||
    Number(record.columns) > 50 ||
    !Number.isInteger(record.gap) ||
    Number(record.gap) < 0 ||
    Number(record.gap) > 200
  )
    return false;
  if (record.mode !== undefined || requireAll) {
    if (record.mode !== 'grid' && record.mode !== 'cascade' && record.mode !== 'custom')
      return false;
  }
  if (record.margin !== undefined || requireAll) {
    if (
      !Number.isInteger(record.margin) ||
      Number(record.margin) < 0 ||
      Number(record.margin) > 500
    )
      return false;
  }
  return true;
}

/** 校验单个窗口配置的基本标识与绑定字段。
 * @param value 待校验的窗口配置条目。
 * @returns 标识和可选绑定均合法时返回真。
 */
export function isValidWindowProfileRecord(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  /** profile 仅验证核心身份和绑定格式，防止损坏配置打开错误环境。 */
  const profile = value as Record<string, unknown>;
  if (typeof profile.id !== 'string' || !uuidPattern.test(profile.id)) return false;
  if (
    profile.accountId !== undefined &&
    profile.accountId !== null &&
    (typeof profile.accountId !== 'string' || !uuidPattern.test(profile.accountId))
  )
    return false;
  return true;
}

/** 校验单个多开方案对象。
 * @param value 待校验的方案条目。
 * @returns 方案字段完整且在边界内时返回真。
 */
function isValidPresetRecord(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  /** item 逐项校验方案标识、名称、窗口列表、排列和显示器字段。 */
  const item = value as Record<string, unknown>;
  if (typeof item.id !== 'string' || !item.id.trim() || item.id.length > 64) return false;
  if (typeof item.name !== 'string' || !item.name.trim() || item.name.length > 40) return false;
  if (
    item.description !== undefined &&
    (typeof item.description !== 'string' || item.description.length > 120)
  )
    return false;
  if (typeof item.pinned !== 'boolean') return false;
  if (!Number.isSafeInteger(item.updatedAt) || Number(item.updatedAt) < 0) return false;
  if (typeof item.monitorId !== 'string' || item.monitorId.length > 128) return false;
  if (!isValidLayoutSetting(item.layout, true)) return false;
  if (!Array.isArray(item.profiles) || item.profiles.length > 50) return false;
  return item.profiles.every(isValidWindowProfileRecord);
}

/** 校验多开方案整体持久化结构。
 * @param parsed 已解析的 JSON 根对象。
 * @returns 失败时抛出明确错误。
 */
export function validateMultiPresetsPayload(parsed: unknown): void {
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    throw new Error('多开方案配置格式无效。');
  /** payload 核对版本、活动方案标识、数量上限与唯一性。 */
  const payload = parsed as Record<string, unknown>;
  if (
    payload.version !== 1 ||
    typeof payload.activeId !== 'string' ||
    !Array.isArray(payload.presets) ||
    payload.presets.length < 1 ||
    payload.presets.length > 20 ||
    !payload.presets.every(isValidPresetRecord)
  )
    throw new Error('多开方案列表或版本无效。');
  /** ids 用于确认方案标识唯一且 activeId 指向已存在方案。 */
  const ids = new Set(payload.presets.map((item) => (item as { id: string }).id));
  if (ids.size !== payload.presets.length || !ids.has(payload.activeId))
    throw new Error('多开方案标识重复或当前方案不存在。');
}
