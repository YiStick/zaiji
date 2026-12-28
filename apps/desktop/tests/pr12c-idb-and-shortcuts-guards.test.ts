// @vitest-environment jsdom
/** @file 验证 PR-12C（M-11、L-13 & L-14）：二维码光栅/面积守卫、打卡库 IDB 关库，以及快捷键防硬刷新与叠栈模态隔离。 */
import { fireEvent, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useGlobalShortcuts } from '../src/app/useGlobalShortcuts';
import { loadTaskProgress } from '../src/features/workbench/services/progress-store';
import { decodeQrFromImageFile } from '../src/shared/utils/qr-code';
import { isRasterQrImageBytes } from '../src/shared/utils/qr-preprocess';

describe('PR-12C M-11 二维码光栅守卫、L-13 IndexedDB 关库与 L-14 全局快捷键叠栈模态隔离', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it('M-11: 放行 5 类光栅魔数，并在创建 ObjectURL 或分配 Canvas 前拦截伪装 SVG 与 >36M 像素炸弹', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
    expect(isRasterQrImageBytes(png)).toBe(true);
    expect(isRasterQrImageBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(isRasterQrImageBytes(new TextEncoder().encode('RIFFxxxxWEBP'))).toBe(true);
    expect(isRasterQrImageBytes(new TextEncoder().encode('GIF89a'))).toBe(true);
    expect(isRasterQrImageBytes(Object.assign(new Uint8Array(28), { 0: 0x42, 1: 0x4d }))).toBe(
      true,
    );
    expect(isRasterQrImageBytes(new TextEncoder().encode('<svg/>'))).toBe(false);

    const [createUrlSpy, revokeUrlSpy] = [vi.fn(() => 'blob:qr-test'), vi.fn()];
    vi.stubGlobal('URL', { ...URL, createObjectURL: createUrlSpy, revokeObjectURL: revokeUrlSpy });
    const fakeSvg = new File(['<svg><script>1</script></svg>'], 'fake.png', { type: 'image/png' });
    await expect(decodeQrFromImageFile(fakeSvg)).rejects.toThrow(/仅支持.*光栅/);
    expect(createUrlSpy).not.toHaveBeenCalled();

    const getCtxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    vi.stubGlobal(
      'Image',
      class {
        naturalWidth = 7000;
        naturalHeight = 6000;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_v: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );
    await expect(decodeQrFromImageFile(new File([png], 'bomb.png'))).rejects.toThrow(/安全上限/);
    expect(getCtxSpy).not.toHaveBeenCalled();
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:qr-test');
  });

  it('L-13: IDB open 在 onblocked 迟到 onsuccess、onversionchange 升级让路与同步事务抛错时均幂等关闭 db', async () => {
    const closeBlocked = vi.fn();
    let openReq!: {
      result?: unknown;
      onblocked?: () => void;
      onsuccess?: () => void;
      onerror?: () => void;
      onupgradeneeded?: () => void;
    };
    vi.stubGlobal('indexedDB', {
      open: vi.fn(() => {
        openReq = {};
        queueMicrotask(() => {
          openReq.onblocked?.();
          openReq.result = { close: closeBlocked };
          openReq.onsuccess?.();
        });
        return openReq;
      }),
    });
    await expect(loadTaskProgress('10001:1')).rejects.toThrow(/其他窗口占用/);
    await Promise.resolve();
    expect(closeBlocked).toHaveBeenCalledTimes(1);

    const closeSyncThrow = vi.fn();
    vi.stubGlobal('indexedDB', {
      open: vi.fn(() => {
        const req: typeof openReq = {};
        queueMicrotask(() => {
          const dbObj = {
            onversionchange: null as (() => void) | null,
            close: closeSyncThrow,
            transaction: () => {
              dbObj.onversionchange?.();
              throw new Error('tx-init-boom');
            },
          };
          req.result = dbObj;
          req.onsuccess?.();
        });
        return req;
      }),
    });
    await expect(loadTaskProgress('10001:1')).rejects.toThrow('tx-init-boom');
    expect(closeSyncThrow).toHaveBeenCalledTimes(1);
  });

  it('L-14: 遵循最近 contenteditable 边界、禁 Ctrl+R 硬刷新、排除闭合 details 折叠框，并在叠栈模态框下按 LIFO 锁定栈顶', () => {
    const [onToggleSidebar, onOpenSettings, onRereadRole] = [vi.fn(), vi.fn(), vi.fn()];
    const shortcuts = renderHook(() =>
      useGlobalShortcuts({ onToggleSidebar, onOpenSettings, onRereadRole }),
    );
    const main = document.createElement('main');
    const hiddenWrap = Object.assign(document.createElement('div'), { hidden: true });
    hiddenWrap.append(Object.assign(document.createElement('input'), { type: 'search' }));
    const closedDetails = document.createElement('details');
    closedDetails.append(Object.assign(document.createElement('input'), { type: 'search' }));
    const visibleSearch = Object.assign(document.createElement('input'), { type: 'search' });
    const ceOuter = document.createElement('div');
    ceOuter.setAttribute('contenteditable', 'true');
    const ceInnerFalse = document.createElement('button');
    ceInnerFalse.setAttribute('contenteditable', 'false');
    ceOuter.append(ceInnerFalse);
    main.append(hiddenWrap, closedDetails, visibleSearch, ceOuter);
    document.body.append(main);

    visibleSearch.focus();
    const editReload = new KeyboardEvent('keydown', {
      key: 'r',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    visibleSearch.dispatchEvent(editReload);
    expect(editReload.defaultPrevented).toBe(true);
    expect(onRereadRole).not.toHaveBeenCalled();

    visibleSearch.blur();
    const nonEditInner = new KeyboardEvent('keydown', {
      key: 'r',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    ceInnerFalse.dispatchEvent(nonEditInner);
    expect(nonEditInner.defaultPrevented).toBe(true);
    expect(onRereadRole).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(document.activeElement).toBe(visibleSearch);

    const bottomModal = document.createElement('div');
    bottomModal.setAttribute('aria-modal', 'true');
    const bottomSearch = Object.assign(document.createElement('input'), { type: 'search' });
    bottomModal.append(bottomSearch);
    const topModal = document.createElement('div');
    topModal.setAttribute('aria-modal', 'true');
    const topBtn = document.createElement('button');
    topModal.append(topBtn);
    document.body.append(bottomModal, topModal);
    topBtn.focus();

    const modalReload = new KeyboardEvent('keydown', {
      key: 'r',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    topBtn.dispatchEvent(modalReload);
    expect(modalReload.defaultPrevented).toBe(true);
    expect(onRereadRole).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: ',', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(onOpenSettings).not.toHaveBeenCalled();
    expect(onToggleSidebar).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(topBtn);

    topModal.remove();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(document.activeElement).toBe(bottomSearch);
    shortcuts.unmount();
  });
});
