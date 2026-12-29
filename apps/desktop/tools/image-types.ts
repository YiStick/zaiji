/** @file 图片转码、缓存和发布结果的内部类型，不含账号状态。 */

/** 可选的缩略图物理像素边界；省略时严格保持原始尺寸。 */
export interface ImageBounds {
  /** 最大物理宽度。 */ width: number;
  /** 最大物理高度。 */ height: number;
}

/** 已验证的单张发布图片；缩略图与原尺寸无损压缩单独记录。 */
export interface EncodedImage {
  /** 发布字节和实际格式，二者一致。 */ data: Buffer;
  /** 实际发布格式。 */ format: 'png' | 'webp';
  /** 发布宽、高。 */ width: number;
  /** 发布高度。 */ height: number;
  /** 原始宽、高用于审计缩放范围。 */ sourceWidth: number;
  /** 原始高度。 */ sourceHeight: number;
  /** 解码后可见像素（alpha>0）视觉等价 RGBA 哈希。 */ pixelHash: string;
  /** 是否真正改变分辨率。 */ resized: boolean;
  /** 选择格式或保留原件的实际原因。 */ reason: string;
}

/** 单个逻辑资源与发布文件的关联。 */
export interface PublishedImageRecord {
  /** 原来由界面使用的相对资源地址。 */ logical: string;
  /** 按发布内容寻址的实际路径。 */ published: string;
  /** 去除 XMP 后的源字节数。 */ sourceBytes: number;
  /** 发布字节数。 */ bytes: number;
  /** 原始像素尺寸。 */ sourceWidth: number;
  /** 原始高度。 */ sourceHeight: number;
  /** 发布像素尺寸。 */ width: number;
  /** 发布高度。 */ height: number;
  /** 发布文件及其解码像素校验值。 */ sha256: string;
  /** 解码后可见像素（alpha>0）视觉等价 RGBA 校验值。 */ pixelHash: string;
  /** 是否经过缩略图尺寸调整。 */ resized: boolean;
  /** 编码选择原因。 */ reason: string;
}
