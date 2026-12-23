/** @file 按资源家族惰性载入图片地址映射，保留查询参数、未知地址及失败语义。 */

/** 逻辑文件名到经过核实的发布文件名。 */
export type ImageAliases = Readonly<Record<string, string>>;
/** 每个资源家族对应独立离线模块。 */
export type ImageLoaders = Readonly<Record<string, () => Promise<{ default: ImageAliases }>>>;

/** 创建共享解析器。@param loaders 构建生成的家族导入。@returns 同步缓存查询及异步解析。 */
export function createImageResolver(loaders: ImageLoaders) {
  /** loaded、pending 保存已完成映射与共享请求；失败后允许重试。 */
  const loaded = new Map<string, ImageAliases>();
  const pending = new Map<string, Promise<ImageAliases>>();

  /** 拆开内部地址。@param src 图片地址。@returns 可加载家族、文件名和原始后缀。 */
  function parse(src: string) {
    /** match 只接受内部一层家族目录，外部地址和 data URI 保持原样。 */
    const match = /^\/assets\/([^/]+)\/([^/?#]+)([?#].*)?$/.exec(src);
    return match && Object.hasOwn(loaders, match[1])
      ? { family: match[1], name: match[2], suffix: match[3] ?? '' }
      : null;
  }

  /** 获取映射。@param src 原地址。@param entry 拆分结果。@param aliases 类别映射。@returns 发布地址或原地址。 */
  function mapped(
    src: string,
    entry: NonNullable<ReturnType<typeof parse>>,
    aliases: ImageAliases,
  ): string {
    /** file 仅接受内容寻址文件名，拒绝坏记录中的任意外部 URL。 */
    const file = aliases[entry.name];
    return typeof file === 'string' && /^[a-f0-9]{24}\.(png|webp)$/.test(file)
      ? `/assets/images/${file}${entry.suffix}`
      : src;
  }

  /** 查询已载入结果。@param src 可选逻辑地址。@returns 已知地址，需要加载时为空。 */
  function peek(src?: string): string | undefined {
    if (src === undefined) return undefined;
    /** entry、aliases 为当前逻辑路径及已完成的类别映射。 */
    const entry = parse(src);
    if (!entry) return src;
    const aliases = loaded.get(entry.family);
    return aliases ? mapped(src, entry, aliases) : undefined;
  }

  /** 解析逻辑图片。@param src 原地址。@returns 发布地址；加载失败时保留原来的占位处理路径。 */
  async function resolve(src: string): Promise<string> {
    /** entry、existing 为路径和已经完成的结果。 */
    const entry = parse(src);
    if (!entry) return src;
    const existing = loaded.get(entry.family);
    if (existing) return mapped(src, entry, existing);
    try {
      /** request 对同一类别只发一次，不缓存失败的 Promise。 */
      let request = pending.get(entry.family);
      if (!request) {
        request = loaders[entry.family]().then((module) => {
          loaded.set(entry.family, module.default);
          return module.default;
        });
        pending.set(entry.family, request);
      }
      return mapped(src, entry, await request);
    } catch {
      return src;
    } finally {
      pending.delete(entry.family);
    }
  }
  return { peek, resolve };
}
