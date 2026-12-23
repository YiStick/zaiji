/** @file 全客户端共用图片映射缓存；开发的空加载器保持原始逻辑路径。 */
import loaders from 'virtual:published-images';
import { createImageResolver } from './image-resolver';

/** publishedImages 只按实际使用类别加载独立离线模块，不包含账号数据。 */
export const publishedImages = createImageResolver(loaders);
