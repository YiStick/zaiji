/** @file UTF-16 代理对边界安全截断与孤立高/低代理项零分配清洗原语。 */

/**
 * 清洗字符串中未成对的孤立 UTF-16 高/低代理项为 U+FFFD，合法 Emoji 与生僻字代理对零分配原样保留。
 * @param input 待检查的原始字符串。
 * @returns 严格良构的 UTF-16 字符串（确保 Rust `serde_json` 反序列化永不因孤立代理项拒收）。
 */
export function toWellFormedUtf16(input: string): string {
  let out: string | null = null;
  let flushed = 0;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code < 0xd800 || code > 0xdfff) continue;
    const next = i + 1 < input.length ? input.charCodeAt(i + 1) : 0;
    if (code <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
      i += 1;
      continue;
    }
    out = (out ?? "") + input.slice(flushed, i) + "\uFFFD";
    flushed = i + 1;
  }
  return out === null ? input : out + input.slice(flushed);
}

/**
 * 按最大 UTF-16 码元上限截断字符串；若切点恰好落在合法高低代理对中间则回退 1 码元，杜绝拆裂代理对。
 * @param input 待截断字符串。
 * @param maxUnits 最大允许 UTF-16 码元数。
 * @returns 代理对边界对齐的截断结果。
 */
export function sliceUtf16Safe(input: string, maxUnits: number): string {
  if (input.length <= maxUnits) return input;
  let end = maxUnits;
  if (end > 0) {
    const prev = input.charCodeAt(end - 1);
    const next = input.charCodeAt(end);
    if (prev >= 0xd800 && prev <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
      end -= 1;
    }
  }
  return input.slice(0, end);
}

/**
 * 在普通字典对象上安全定义自有可枚举数据属性，阻断 `__proto__` 键触发原型链 setter。
 * @param target 目标字典。
 * @param key 属性名。
 * @param val 属性值。
 */
export function setOwnField(
  target: Record<string, unknown>,
  key: string,
  val: unknown,
): void {
  Object.defineProperty(target, key, {
    value: val,
    enumerable: true,
    configurable: true,
    writable: true,
  });
}
