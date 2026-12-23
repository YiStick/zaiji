/**
 * @file 阵容配置二维码辅助薄入口：统一转发共享层二维码生成与游戏截图解码实现。
 */
export {
  createQrCanvas,
  createTitledQrCanvas,
  decodeQrFromImageFile,
  decodeQrFromRgba,
  downloadCanvasPng,
  drawQrToCanvas,
} from '../../../shared/utils/qr-code';
