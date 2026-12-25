/** @file 验证桌崽右键扇形菜单组装器的全员和风图标映射、多开子扇面意图图标与式神小头像破图回退。 */
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { buildPetFanMenuItems } from '../../src/features/desktop-pet/components/build-pet-fan-items';
import { defaultPetMenuConfig } from '../../src/features/desktop-pet/model/pet-menu-config';

describe('桌崽右键扇形菜单图标统一映射', () => {
  it('多开二级子扇面按启动、前置、前往配置与关闭意图映射统一和风图标', () => {
    const items = buildPetFanMenuItems({
      visibleItems: defaultPetMenuConfig().items,
      installed: [],
      character: 'shiranui',
      isSwitching: false,
      presetMenu: {
        kind: 'submenu',
        label: '多开 · 日常6开',
        submenuLabel: '多开方案控制',
        items: [
          {
            kind: 'action',
            id: 'start-a',
            label: '启动方案',
            intent: { kind: 'start', presetId: 'p1' },
          },
          {
            kind: 'action',
            id: 'front-a',
            label: '前置方案',
            intent: { kind: 'front', presetId: 'p1' },
          },
          {
            kind: 'action',
            id: 'cfg-a',
            label: '前往配置',
            intent: { kind: 'open-multi-launch' },
          },
          { kind: 'divider', id: 'd1' },
          {
            kind: 'action',
            id: 'close-a',
            label: '关闭方案',
            danger: true,
            intent: { kind: 'close', presetId: 'p1' },
          },
        ],
      },
      frontMenu: {
        kind: 'action',
        label: '前置多开窗口',
        disabled: true,
        danger: false,
        intent: { kind: 'none' },
      },
      onSelectAction: vi.fn(),
      onSelectCharacter: vi.fn(),
      onPresetIntent: vi.fn(),
    });

    const multiLaunch = items.find((item) => item.id === 'multiLaunch');
    const switchEntry = items.find((item) => item.id === 'switch');
    const { container } = render(
      <div>
        <section data-testid="main">
          {items.map((item) => (
            <span key={item.id}>{item.icon}</span>
          ))}
        </section>
        <section data-testid="multi">
          {multiLaunch?.children?.map((child) => (
            <span key={child.id}>{child.icon}</span>
          ))}
        </section>
        <section data-testid="switch-empty">
          {switchEntry?.children?.map((child) => (
            <span key={child.id}>{child.icon}</span>
          ))}
        </section>
      </div>,
    );

    const iconNames = (selector: string): (string | null)[] =>
      Array.from(container.querySelectorAll(`${selector} svg[data-pet-icon]`)).map((node) =>
        node.getAttribute('data-pet-icon'),
      );

    expect(container.querySelectorAll('svg.z-icon')).toHaveLength(0);
    expect(iconNames('[data-testid="main"]')).toEqual([
      'workbench',
      'fengmo',
      'switch',
      'multi-launch',
      'multi-front',
      'hide',
      'quit',
    ]);
    expect(iconNames('[data-testid="multi"]')).toEqual([
      'preset-start',
      'multi-front',
      'multi-launch',
      'preset-close',
    ]);
    expect(iconNames('[data-testid="switch-empty"]')).toEqual(['gallery', 'gallery']);
  });

  it('已下载形象展示本地式神小头像并在加载失败或未知形象时诚实回退和风狐面标', () => {
    const items = buildPetFanMenuItems({
      visibleItems: defaultPetMenuConfig().items,
      installed: [
        {
          id: 'shiranui',
          version: '1.0.0',
          sizeBytes: 1000,
          sha256: '',
          source: 'local-dev',
          installedAt: '',
        },
        {
          id: 'custom-no-avatar',
          version: '1.0.0',
          sizeBytes: 1000,
          sha256: '',
          source: 'local-dev',
          installedAt: '',
        },
      ],
      character: 'shiranui',
      isSwitching: false,
      presetMenu: {
        kind: 'action',
        label: '一键启停多开',
        disabled: false,
        danger: false,
        intent: { kind: 'open-multi-launch' },
      },
      frontMenu: {
        kind: 'action',
        label: '前置多开窗口',
        disabled: true,
        danger: false,
        intent: { kind: 'none' },
      },
      onSelectAction: vi.fn(),
      onSelectCharacter: vi.fn(),
      onPresetIntent: vi.fn(),
    });

    const switchChildren = items.find((item) => item.id === 'switch')?.children ?? [];
    const { container } = render(
      <div>
        {switchChildren.map((child) => (
          <div key={child.id} data-child={child.id}>
            {child.icon}
          </div>
        ))}
      </div>,
    );

    const shiranuiAvatar = container.querySelector(
      '[data-child="char-shiranui"] [data-pet-avatar="true"] img',
    );
    expect(shiranuiAvatar).toBeTruthy();
    fireEvent.error(shiranuiAvatar!);
    expect(
      container.querySelector('[data-child="char-shiranui"] svg[data-pet-icon="switch"]'),
    ).toBeTruthy();
    expect(
      container.querySelector('[data-child="char-custom-no-avatar"] svg[data-pet-icon="switch"]'),
    ).toBeTruthy();
    expect(
      container.querySelector('[data-child="switch-gallery"] svg[data-pet-icon="gallery"]'),
    ).toBeTruthy();
  });
});
