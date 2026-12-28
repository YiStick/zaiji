/**
 * @file 验证阵容配置一图流 Canvas 渲染、三主题色板、二维码编解码与槽位不可变变更逻辑。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBuiltinLineupDocuments } from '../../src/features/lineup-configurations/data/lineup-builtins';
import { computeSpeedOrder } from '../../src/features/lineup-configurations/model/lineup-speed-order';
import {
  drawCircleAvatar,
  drawDiagonalWatermark,
  drawRoundRect,
  loadLogicalImage,
  resolveExportPalette,
} from '../../src/features/lineup-configurations/utils/lineup-canvas-primitives';
import { renderGuideCardCanvas } from '../../src/features/lineup-configurations/utils/lineup-export-canvas';
import {
  appendClonedVariant,
  mapActiveVariant,
  swapVariantSlots,
} from '../../src/features/lineup-configurations/utils/lineup-mutations';
import {
  createQrCanvas,
  decodeQrFromImageFile,
  downloadCanvasPng,
  drawQrToCanvas,
} from '../../src/features/lineup-configurations/utils/lineup-qr';

/** 创建记录所有 2D 绘图调用的伪造上下文。@returns 上下文与调用记录。 */
function createMockContext(withRoundRect = true) {
  const texts: string[] = [];
  const rects: number[][] = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    scale: vi.fn(),
    fillRect: vi.fn((x: number, y: number, w: number, h: number) => rects.push([x, y, w, h])),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    rect: vi.fn(),
    ...(withRoundRect ? { roundRect: vi.fn() } : {}),
    fill: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    clip: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    drawImage: vi.fn(),
    fillText: vi.fn((text: string) => texts.push(text)),
    getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(16), width: 2, height: 2 })),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts, rects };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('一图流 Canvas 渲染、二维码与槽位不可变变更', () => {
  it('覆盖三套主题色板、绘图原语、图片加载兜底与攻略一图流完整渲染', async () => {
    expect(resolveExportPalette('dream').main).toBe('#bd1658');
    expect(resolveExportPalette('phoenix').main).toBe('#ab4b23');
    expect(resolveExportPalette('fox').main).toBe('#286c98');
    expect(resolveExportPalette('unknown').main).toBe('#bd1658');
    expect(await loadLogicalImage(null)).toBeNull();

    const { ctx: plainCtx } = createMockContext(false);
    drawRoundRect(plainCtx, 0, 0, 100, 50, 8);
    expect(plainCtx.rect).toHaveBeenCalledWith(0, 0, 100, 50);
    drawCircleAvatar(plainCtx, {} as HTMLImageElement, 20, 20, 10, '#bd1658', '雪御前');
    expect(plainCtx.drawImage).toHaveBeenCalledTimes(1);
    drawDiagonalWatermark(plainCtx, 500, 400, '#bd1658', '', 10);
    drawDiagonalWatermark(plainCtx, 500, 400, '#bd1658', '测试水印', 0);

    const { ctx, texts } = createMockContext(true);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    const fakeImg = class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        queueMicrotask(() => this.onerror?.());
      }
    };
    vi.stubGlobal('Image', fakeImg);

    const doc = createBuiltinLineupDocuments()[0];
    const variant = doc.variants[0];
    const speedOrder = computeSpeedOrder(variant);
    const canvas = document.createElement('canvas');
    await renderGuideCardCanvas(canvas, doc, variant, speedOrder, '#TA#SAMPLE_CODE', 'phoenix', {
      showSpeed: true,
      showFlow: true,
      showCodes: true,
      watermark: '崽记攻略组',
      watermarkOpacity: 15,
    });
    expect(canvas.width).toBe(2080);
    expect(texts.some((t) => t.includes(doc.title))).toBe(true);
    expect(texts.some((t) => t.includes('配速顺序：'))).toBe(true);
    expect(texts.some((t) => t.includes('战斗操作流程要点'))).toBe(true);
    expect(texts.some((t) => t.includes('#TA# 长码'))).toBe(true);
    expect(texts.some((t) => t.includes('崽记攻略组'))).toBe(true);

    vi.unstubAllGlobals();
  });

  it('覆盖二维码绘制、下载触发、空文本兜底与图片解码路径', async () => {
    const { ctx, rects } = createMockContext(true);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AA');
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const canvas = document.createElement('canvas');
    expect(drawQrToCanvas(canvas, '   ')).toBe(false);
    expect(drawQrToCanvas(canvas, '#TA#VALID_TEST_PAYLOAD', 120)).toBe(true);
    expect(rects.length).toBeGreaterThan(20);
    expect(createQrCanvas('')).toBeNull();
    expect(createQrCanvas('#TA#VALID')).not.toBeNull();
    downloadCanvasPng(canvas, 'lineup.png');
    expect(clickSpy).toHaveBeenCalledTimes(1);

    const revokeSpy = vi.fn();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:mock-qr'),
      revokeObjectURL: revokeSpy,
    });
    vi.stubGlobal(
      'Image',
      class {
        naturalWidth = 2;
        naturalHeight = 2;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_v: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );
    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const decoded = await decodeQrFromImageFile(
      new File([pngHeader], 'qr.png', { type: 'image/png' }),
    );
    expect(decoded).toBeNull();
    expect(revokeSpy).toHaveBeenCalledWith('blob:mock-qr');
    vi.unstubAllGlobals();
  });

  it('覆盖档位克隆、激活档位不可变更新与相邻槽位互换边界', () => {
    const doc = createBuiltinLineupDocuments()[0];
    const cloned = appendClonedVariant(doc);
    expect(cloned.variants).toHaveLength(doc.variants.length + 1);
    expect(cloned.activeVariantId).toBe(cloned.variants[cloned.variants.length - 1].id);
    const updated = mapActiveVariant(cloned, (v) => ({ ...v, name: '新档位名称' }));
    expect(updated.variants.find((v) => v.id === updated.activeVariantId)?.name).toBe('新档位名称');

    const variant = doc.variants[0];
    expect(swapVariantSlots(variant, 0, -1)).toBe(variant);
    expect(swapVariantSlots(variant, variant.slots.length - 1, 1)).toBe(variant);
    const swapped = swapVariantSlots(variant, 0, 1);
    expect(swapped.slots[0].id).toBe(variant.slots[1].id);
    expect(swapped.slots[1].id).toBe(variant.slots[0].id);
  });
});
