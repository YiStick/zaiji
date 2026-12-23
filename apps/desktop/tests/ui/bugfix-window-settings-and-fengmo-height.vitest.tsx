/** @file 回归测试：逢魔浮窗防 Flex 拉伸锁死 324px 与单窗宽高清空逐位输入/点保存提交。 */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  measurePetFengmoHeight,
  PET_FENGMO_MIN_HEIGHT,
} from '../../src/features/fengmo/components/pet-fengmo-measure';
import { WindowCardSettings } from '../../src/features/multi-launch/components/WindowCardSettings';
import type { WindowProfile } from '../../src/features/multi-launch/model/window-types';

const sampleProfile: WindowProfile = {
  id: '11111111-1111-4111-8111-111111111111',
  selected: true,
  title: '窗口 1',
  width: 960,
  height: 540,
  x: 10,
  y: 20,
};

describe('多开宽高草稿保存与逢魔小窗回缩回归核验', () => {
  it('逢魔小窗外层拉伸至 324px 时仍按真实子元素高度回缩，且样式阻断 .app-shell Flex 拉伸', async () => {
    const css = await readFile(
      resolve(process.cwd(), 'src/features/fengmo/styles/pet-fengmo.css'),
      'utf8',
    );
    expect(css).toMatch(/\.app-shell\.pet-fengmo-shell[\s\S]*display:\s*block/);
    expect(css).toMatch(/\.app-shell\.pet-fengmo-shell[\s\S]*min-height:\s*0/);

    const popupEl = document.createElement('div');
    popupEl.style.borderTop = '1px solid transparent';
    popupEl.style.borderBottom = '1px solid transparent';
    const headerEl = document.createElement('header');
    const controlsEl = document.createElement('div');
    const bodyEl = document.createElement('main');
    const listEl = document.createElement('ul');
    bodyEl.style.paddingTop = '2px';
    bodyEl.style.paddingBottom = '10px';
    bodyEl.appendChild(listEl);
    popupEl.append(headerEl, controlsEl, bodyEl);

    /** 模拟多条结果撑满后外层把 popupEl 拉在 324px，实际仅剩 1 条回答（58px）。 */
    Object.defineProperty(popupEl, 'offsetHeight', { value: 324 });
    Object.defineProperty(bodyEl, 'clientHeight', { value: 70 });
    Object.defineProperty(bodyEl, 'scrollHeight', { value: 70 });
    vi.spyOn(popupEl, 'getBoundingClientRect').mockReturnValue({ height: 324 } as DOMRect);
    vi.spyOn(headerEl, 'getBoundingClientRect').mockReturnValue({ height: 30 } as DOMRect);
    vi.spyOn(controlsEl, 'getBoundingClientRect').mockReturnValue({ height: 48 } as DOMRect);
    vi.spyOn(bodyEl, 'getBoundingClientRect').mockReturnValue({ height: 70 } as DOMRect);
    vi.spyOn(listEl, 'getBoundingClientRect').mockReturnValue({ height: 58 } as DOMRect);

    /** 真实高度 = border(2) + header(30) + controls(48) + list(58) + padding(12) = 150px。 */
    expect(measurePetFengmoHeight(popupEl, bodyEl, true)).toBe(150);

    /** 收起态无 bodyEl 时即使 popupEl 仍残留 324px 也必须缩回 86px。 */
    bodyEl.remove();
    expect(measurePetFengmoHeight(popupEl, null, false)).toBe(PET_FENGMO_MIN_HEIGHT);
  });

  it('单窗设置宽高可清空后逐位输入不反弹最小值，取消不写入，点保存一次性提交', () => {
    const onUpdate = vi.fn();
    const onResize = vi.fn();
    const onDismiss = vi.fn();
    const accountController = {
      accounts: [],
      loaded: true,
      busy: false,
      error: '',
      message: '',
      save: vi.fn(async () => true),
      remove: vi.fn(async () => true),
      identify: vi.fn(async () => true),
      refresh: vi.fn(async () => {}),
    };
    render(
      <WindowCardSettings
        profile={sampleProfile}
        index={0}
        title="窗口 1"
        running={false}
        busy={false}
        resizing={false}
        fixedRatio={true}
        custom={false}
        accountController={accountController}
        profiles={[sampleProfile]}
        onSelect={vi.fn()}
        onUpdate={onUpdate}
        onStart={vi.fn()}
        onClose={vi.fn()}
        onResize={onResize}
        onRemove={vi.fn()}
        onDismiss={onDismiss}
      />,
    );

    const widthInput = screen.getByLabelText('宽度（像素）') as HTMLInputElement;
    const heightInput = screen.getByLabelText('高度（像素）') as HTMLInputElement;

    fireEvent.change(widthInput, { target: { value: '' } });
    expect(widthInput.value).toBe('');
    fireEvent.change(widthInput, { target: { value: '8' } });
    expect(widthInput.value).toBe('8');
    fireEvent.change(widthInput, { target: { value: '80' } });
    expect(widthInput.value).toBe('80');
    fireEvent.change(widthInput, { target: { value: '800' } });
    expect(widthInput.value).toBe('800');
    expect(heightInput.value).toBe('450');

    // 高度也可自由清空与逐位编辑
    fireEvent.change(heightInput, { target: { value: '' } });
    expect(heightInput.value).toBe('');
    fireEvent.change(heightInput, { target: { value: '7' } });
    expect(heightInput.value).toBe('7');
    fireEvent.change(heightInput, { target: { value: '720' } });
    expect(heightInput.value).toBe('720');
    expect(widthInput.value).toBe('1280');

    // 编辑全过程未触发外层 onUpdate
    expect(onUpdate).not.toHaveBeenCalled();

    // 点击关闭不写入草稿
    fireEvent.click(screen.getByRole('button', { name: '关闭' }));
    expect(onUpdate).not.toHaveBeenCalled();
    expect(onDismiss).toHaveBeenCalledTimes(1);

    // 点击保存后一次性提交规整结果
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate).toHaveBeenCalledWith({ width: 1280, height: 720 });
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });
});
