/** @file 最小窗口（960×620）全站布局治理回归护栏：覆盖 Popover 满宽、队伍预设六列紧凑子网格与跨页窄屏样式契约。 */
import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HelpPage } from '../../src/app/HelpPage';
import { PresetEquipment } from '../../src/features/team-presets/components/PresetEquipment';
import { TeamPresetCard } from '../../src/features/team-presets/components/TeamPresetCard';
import { createPresetMemberResolver } from '../../src/features/team-presets/model/preset-members';
import { LOCATION_COMPACT_THRESHOLD_PX } from '../../src/features/virtual-location/useLocationPanels';
import { AUDIT_VIEWPORTS } from '../../tools/ui-client/types';
import { presetFixture, presetSnapshot } from '../team-presets-fixture';

/** 读取相对 apps/desktop 的 UTF-8 样式文本。 */
function readCss(relPath: string): string {
  return readFileSync(relPath, 'utf8');
}

describe('960×620 最小窗口全站布局治理回归护栏', () => {
  it('PresetEquipment 启用 Popover fullWidth 且 TeamPresetCard 统一使用紧凑六列网格', () => {
    const team = presetFixture.teams[0];
    const members = createPresetMemberResolver(presetSnapshot)(team);
    const equippedMember = members.find((m) => m.role === 'hero' && m.souls.length > 0)!;

    const { container, unmount } = render(<PresetEquipment member={equippedMember} />);
    const triggerAnchor = container.querySelector<HTMLElement>('.preset-equipment > span');
    expect(triggerAnchor?.getAttribute('data-full-width')).toBe('true');
    expect(triggerAnchor?.style.width).toBe('100%');
    unmount();

    const cardView = render(<TeamPresetCard team={team} groupName="日常" members={members} />);
    const grid = cardView.container.querySelector('.lineup-member-grid');
    expect(grid?.getAttribute('data-columns')).toBe('6');
    expect(grid?.getAttribute('data-density')).toBe('compact');
    const cards = cardView.container.querySelectorAll('.lineup-member-card');
    expect(members.length).toBeGreaterThan(0);
    expect(cards.length).toBe(members.length);
    for (const card of cards) {
      expect(card.getAttribute('data-density')).toBe('compact');
    }
  });

  it('HelpPage 键值列表采用左对齐且键名禁止折行', () => {
    const { container } = render(<HelpPage onOpenSection={vi.fn()} />);
    expect(screen.getByText('Ctrl + B')).toBeTruthy();
    const dts = container.querySelectorAll<HTMLElement>('dl dt');
    const dds = container.querySelectorAll<HTMLElement>('dl dd');
    expect(dts.length).toBeGreaterThan(0);
    for (const dt of dts) expect(dt.style.whiteSpace).toBe('nowrap');
    for (const dd of dds) expect(dd.style.textAlign).toBe('left');
  });

  it('跨页窄屏响应式样式与 960×620 最小窗口审计门禁契约完整落地', () => {
    const presetEquipCss = readCss('src/features/team-presets/styles/preset-equipment.css');
    const teamPresetsCss = readCss('src/features/team-presets/styles/team-presets.css');
    const lcLayoutCss = readCss('src/features/lineup-configurations/styles/lc-layout.css');
    const lcHeaderCss = readCss('src/features/lineup-configurations/styles/lc-board-header.css');
    const shikiOverviewCss = readCss(
      'src/features/shikigami-recommendations/styles/shikigami-overview.css',
    );
    const shikiCardsCss = readCss(
      'src/features/shikigami-recommendations/styles/shikigami-cards.css',
    );
    const locationCss = readCss('src/features/virtual-location/virtual-location.css');
    const topbarCss = readCss('src/shared/styles/app-topbar.css');
    const shell20Css = readCss('src/shared/styles/zaiji-shell-20.css');
    const roleSwitcherCss = readCss(
      '../../packages/game-assets/src/styles/role-avatar-switcher.css',
    );

    expect(presetEquipCss).toMatch(/padding:\s*var\(--z-space-2\);/);
    expect(teamPresetsCss).toMatch(
      /\.team-preset-card\s+\.lineup-member-card\s*\{[\s\S]*grid-template-rows:\s*subgrid/,
    );
    expect(lcLayoutCss).toContain('@container page (max-width: 820px)');
    expect(lcHeaderCss).toMatch(/\.lc-title-input\s*\{[\s\S]*flex:\s*1\s+1\s+220px/);
    expect(shikiOverviewCss).toContain('repeat(4, minmax(0, 1fr))');
    expect(shikiOverviewCss).toContain('repeat(2, minmax(0, 1fr))');
    expect(shikiCardsCss).toContain('@container page (min-width: 640px)');
    expect(locationCss).toContain('.location-apply-footer');
    expect(locationCss).toContain('scrollbar-gutter: auto');
    expect(LOCATION_COMPACT_THRESHOLD_PX).toBe(1040);
    expect(topbarCss).toContain('@media (max-width: 1120px)');
    expect(roleSwitcherCss).toContain('@media (max-width: 1120px)');
    expect(shell20Css).toContain('.sidebar-footer small');
    expect(AUDIT_VIEWPORTS.some((v) => v.width === 960 && v.height === 620)).toBe(true);
  });
});
