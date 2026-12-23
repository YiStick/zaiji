/** @file 把界面逻辑图片地址解析为发布文件，保留原生属性和调用方的失败占位。 */
import { useEffect, useState, type ComponentProps } from 'react';
import { publishedImages } from '../images/published-images';

/** 显示离线图片并隔离旧请求。
 * @param props 原生 img 属性，src 使用原来的逻辑地址。
 * @returns 保留替代文本、加载方式和错误回调的原生图片。
 */
export function AssetImage({ src, ...props }: ComponentProps<'img'>) {
  /** resolved 绑定原输入，地址变化时不短暂显示上一张图片。 */
  const [resolved, setResolved] = useState<{ input: string; output: string } | null>(null);
  /** cached、current 分别为同步缓存和当前有效地址；映射待加载时不请求已移除的旧 PNG。 */
  const cached = publishedImages.peek(src);
  const current = cached ?? (resolved && resolved.input === src ? resolved.output : undefined);
  useEffect(() => {
    if (src === undefined || publishedImages.peek(src) !== undefined) return undefined;
    /** active 在输入变化或卸载时隔离迟到的映射结果。 */
    let active = true;
    void publishedImages.resolve(src).then((output) => {
      if (active) setResolved({ input: src, output });
    });
    return () => {
      active = false;
    };
  }, [src]);
  return <img {...props} src={current} />;
}
