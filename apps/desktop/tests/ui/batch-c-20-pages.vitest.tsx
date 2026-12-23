/** @file 验证 W3.3 批次 C：日历极·逢魔词条、博主名录、逢魔微窗、懒加载 3D 舞台实验室、帮助页与分组总览。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GroupHubPage } from '../../src/app/GroupHubPage';
import { HelpPage } from '../../src/app/HelpPage';
import { navigation } from '../../src/app/navigation';
import { CreatorRecommendationsPage } from '../../src/features/creator-recommendations/CreatorRecommendationsPage';
import { PetHeaderActions } from '../../src/features/desktop-pet/components/PetHeaderActions';
import { FengmoPage } from '../../src/features/fengmo/FengmoPage';
import { SoulDropWeek } from '../../src/features/growth-calendar/components/SoulDropWeek';
import { calendarWeek } from '../../src/features/growth-calendar/model/calendar-week';
import { subscribeClientIntent } from '../../src/shared/stores/window-intent-bus';

describe('W3.3 批次 C 资料、3D 舞台实验室、帮助中心与分组入口验收', () => {
  it('御魂日历整周视图集成 SoulDropWeekStrip 与极·逢魔 7 词条提示', () => {
    const days = calendarWeek('2026-12-04');
    render(<SoulDropWeek days={days} today="2026-12-04" />);
    expect(screen.getByRole('table', { name: '四个副本的整周掉落' })).toBeTruthy();
    expect(screen.getAllByText(/^极·/).length).toBeGreaterThanOrEqual(7);
  });

  it('博主推荐页支持打开全平台速达名录抽屉', async () => {
    render(<CreatorRecommendationsPage />);
    fireEvent.click(screen.getByRole('button', { name: '全平台名录' }));
    const drawer = await screen.findByRole('dialog', { name: '全平台博主速达名录' });
    expect(drawer).toBeTruthy();
    fireEvent.click(within(drawer).getByRole('button', { name: '关闭抽屉' }));
  });

  it('逢魔答题页支持打开 300px 贴边微窗预览抽屉并实时检索', async () => {
    render(<FengmoPage />);
    fireEvent.click(screen.getByRole('button', { name: '悬浮微窗预览' }));
    const drawer = await screen.findByRole('dialog', { name: /逢魔密信微窗预览/ });
    expect(within(drawer).getByRole('searchbox')).toBeTruthy();
    fireEvent.click(within(drawer).getByRole('button', { name: '关闭抽屉' }));
  });

  it('桌崽顶栏展示统一 4 档渲染精度控件且已移除冗余 3D 舞台实验室按钮', () => {
    const onChangePrecision = vi.fn();
    render(
      <PetHeaderActions
        petReady
        petEnabled={false}
        petBusy={false}
        totalBytes={0}
        activeCharacter={null}
        renderPrecision="balanced"
        onChangeRenderPrecision={onChangePrecision}
        onTogglePet={vi.fn()}
        onOpenActiveDetail={vi.fn()}
        onOpenMenuSettings={vi.fn()}
        onOpenPositionSettings={vi.fn()}
        onOpenStorage={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: '3D 舞台实验室' })).toBeNull();
    const group = screen.getByRole('radiogroup', { name: '桌崽渲染精度' });
    fireEvent.click(within(group).getByRole('radio', { name: '极致' }));
    expect(onChangePrecision).toHaveBeenCalledWith('ultra');
  });

  it('帮助中心与一级分组总览页支持漫游导览重播、日志诊断与子页直达', async () => {
    const intents: string[] = [];
    const unsub = subscribeClientIntent((intent) => intents.push(intent.type));
    const onOpenSection = vi.fn();

    const h1 = render(<HelpPage onOpenSection={onOpenSection} />);
    fireEvent.click(screen.getByRole('button', { name: '重播主界面漫游引导' }));
    expect(intents).toContain('start-roaming-tour');

    fireEvent.click(screen.getByRole('button', { name: '打开日志文件夹' }));
    expect(await screen.findByRole('status')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '导出脱敏诊断包 (.zip)' }));
    fireEvent.click(screen.getByRole('button', { name: '前往工作台导览' }));
    expect(onOpenSection).toHaveBeenCalledWith('workbench');
    h1.unmount();

    const growthItem = navigation.find((item) => item.id === 'growth')!;
    render(<GroupHubPage page={growthItem} onOpenSection={onOpenSection} />);
    fireEvent.click(screen.getByText('御魂日历'));
    expect(onOpenSection).toHaveBeenCalledWith('growth-calendar');
    unsub();
  });
});
