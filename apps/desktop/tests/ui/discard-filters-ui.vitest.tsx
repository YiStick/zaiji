/** @file 验证御魂整理筛选条的网格布局、fullWidth 下拉、可搜索流派、清空搜索、重置筛选与 CSS 防回退护栏。 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DiscardFilters } from '../../src/features/soul-discard/components/DiscardFilters';
import { DiscardSummary } from '../../src/features/soul-discard/components/DiscardSummary';
import {
  applyDiscardSelectFilter,
  DISCARD_SELECT_FIELDS,
} from '../../src/features/soul-discard/components/discard-filter-options';
import {
  defaultRuleDiscardFilters,
  hasActiveRuleDiscardFilters,
  type RuleDiscardFilters,
} from '../../src/features/soul-discard/model/rule-preset-filter';
import { getChoiceTrigger, selectChoiceOption } from './ui-test-helpers';

const STYLES_DIR = resolve(import.meta.dirname, '../../src/features/soul-discard/styles');

describe('DiscardFilters 布局对齐、可搜索流派与重置筛选回归', () => {
  it('6 个下拉均铺满列宽且「式神流派」支持按代表式神直输搜索', () => {
    const onChange = vi.fn();
    render(<DiscardFilters value={defaultRuleDiscardFilters} onChange={onChange} />);

    /** 默认态不显示重置按钮；全部 6 个下拉容器挂载 .z-choice-wrap 且无内联宽锁死。 */
    expect(screen.queryByRole('button', { name: '重置筛选' })).toBeNull();
    for (const field of DISCARD_SELECT_FIELDS) {
      const trigger = getChoiceTrigger(field.label);
      const wrap = trigger.parentElement as HTMLElement;
      expect(wrap.className).toContain('z-choice-wrap');
      expect(wrap.className).toContain('z-choice-wrap--full');
      expect(wrap.style.minWidth).toBe('');
    }

    /** 式神流派下拉启用顶框搜索，输入代表式神名「须佐」可直接定位 A1 攻暴输出。 */
    const archetypeInput = screen.getByRole('combobox', { name: '式神流派' });
    fireEvent.change(archetypeInput, { target: { value: '须佐' } });
    const listbox = screen.getByRole('listbox', { name: '式神流派' });
    const options = within(listbox).getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0].textContent).toContain('A1 攻暴输出');
    fireEvent.click(options[0]);
    expect(onChange).toHaveBeenCalledWith({ ...defaultRuleDiscardFilters, archetype: 'A1' });

    /** 普通下拉（如主属性、首领固有）保持单选切换正常。 */
    selectChoiceOption('主属性', '速度');
    expect(onChange).toHaveBeenLastCalledWith({
      ...defaultRuleDiscardFilters,
      mainAttr: 'speedAdditionVal',
    });
  });

  it('搜索框支持一键清空与 Escape 清空，存在激活筛选时展示「重置筛选」按钮', () => {
    const onChange = vi.fn();
    const activeFilters: RuleDiscardFilters = {
      ...defaultRuleDiscardFilters,
      severity: 'strong',
      position: '2',
      query: '招财',
    };
    render(<DiscardFilters value={activeFilters} onChange={onChange} />);

    const searchInput = screen.getByLabelText('搜索套装 / 主属性 / 式神');
    expect(searchInput.parentElement?.style.minHeight).toBe('32px');

    /** 点击尾部清空按钮仅清除搜索词。 */
    fireEvent.click(screen.getByRole('button', { name: '清空搜索关键词' }));
    expect(onChange).toHaveBeenCalledWith({ ...activeFilters, query: '' });

    /** 按下 Escape 同样触发清空搜索词。 */
    fireEvent.keyDown(searchInput, { key: 'Escape' });
    expect(onChange).toHaveBeenLastCalledWith({ ...activeFilters, query: '' });

    /** 点击「重置筛选」一次性恢复至默认筛选条件。 */
    fireEvent.click(screen.getByRole('button', { name: '重置筛选' }));
    expect(onChange).toHaveBeenLastCalledWith(defaultRuleDiscardFilters);
  });

  it('hasActiveRuleDiscardFilters 与 applyDiscardSelectFilter 覆盖全部维度分支', () => {
    expect(hasActiveRuleDiscardFilters(defaultRuleDiscardFilters)).toBe(false);
    expect(hasActiveRuleDiscardFilters({ ...defaultRuleDiscardFilters, query: '   ' })).toBe(false);
    expect(hasActiveRuleDiscardFilters({ ...defaultRuleDiscardFilters, sort: 'speed-desc' })).toBe(
      true,
    );

    expect(
      applyDiscardSelectFilter(defaultRuleDiscardFilters, 'initialLegs', '4').initialLegs,
    ).toBe('4');
    expect(
      applyDiscardSelectFilter(defaultRuleDiscardFilters, 'effectiveUpgrades', '3')
        .effectiveUpgrades,
    ).toBe('3');
    expect(
      applyDiscardSelectFilter(defaultRuleDiscardFilters, 'innateStat', 'Crit').innateStat,
    ).toBe('Crit');
    expect(applyDiscardSelectFilter(defaultRuleDiscardFilters, 'sort', 'upgrades-asc').sort).toBe(
      'upgrades-asc',
    );
  });

  it('御魂整理 CSS 护栏：禁止强覆写 .z-input-shell 高度且补齐字段与网格规则', () => {
    const baseCss = readFileSync(resolve(STYLES_DIR, 'soul-discard.css'), 'utf8');
    const reviewCss = readFileSync(resolve(STYLES_DIR, 'full-level-v2.css'), 'utf8');
    const kpiCss = readFileSync(resolve(STYLES_DIR, 'discard-kpi-strip.css'), 'utf8');
    const policyCss = readFileSync(resolve(STYLES_DIR, 'rule-policy-bar.css'), 'utf8');

    expect(baseCss).toContain('.discard-filter-field');
    expect(baseCss).toContain('.discard-search-field');
    expect(baseCss).not.toMatch(/\.discard-filters\s+\.z-input-shell[\s\S]*?min-height:\s*40px/);

    expect(reviewCss).toContain('.discard-filters.discard-filters--review');
    expect(reviewCss).toContain('grid-template-columns: repeat(4, minmax(0, 1fr))');
    expect(reviewCss).toContain('@container page (max-width: 919px)');
    expect(reviewCss).toContain('@container page (max-width: 599px)');
    expect(kpiCss).toContain('.discard-kpi-card--danger.active');

    expect(policyCss).toContain('.rule-field-stack');
    expect(policyCss).not.toMatch(/\.rule-param-pill\s+\.z-input-shell[\s\S]*?min-height:\s*34px/);
  });

  it('交互式 KPI 严重度条可直接切换四档严重度并同步 aria-pressed 状态', () => {
    const onSeverityChange = vi.fn();
    render(
      <DiscardSummary
        rows={[]}
        summary={{
          totalAnalyzed: 100,
          skippedInPlan: 20,
          keepCount: 55,
          keptCount: 60,
          protectedCount: 5,
          candidateCount: 20,
          strongDiscardCount: 10,
          strongCandidateCount: 10,
          moderateDiscardCount: 6,
          redundancyDiscardCount: 4,
          normalCandidateCount: 10,
          needsDataCount: 0,
        }}
        kept={[]}
        totalCandidates={20}
        strongCount={10}
        moderateCount={6}
        redundancyCount={4}
        severity="strong"
        onSeverityChange={onSeverityChange}
      />,
    );

    const strongBtn = screen.getByRole('button', { name: /强烈建议弃置 10/ });
    expect(strongBtn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /一般建议弃置 6/ }));
    expect(onSeverityChange).toHaveBeenCalledWith('moderate');
    fireEvent.click(screen.getByRole('button', { name: /轻度建议弃置（同款冗余） 4/ }));
    expect(onSeverityChange).toHaveBeenLastCalledWith('redundancy');
    fireEvent.click(screen.getByRole('button', { name: /全部候选 20/ }));
    expect(onSeverityChange).toHaveBeenLastCalledWith('');
  });
});
