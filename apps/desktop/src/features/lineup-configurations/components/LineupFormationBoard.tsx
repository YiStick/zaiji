/**
 * @file 模式 A 中栏主体：标题/副本/难度/多档位页签顶条、自动配速顺序条与 3x2 六槽位编排卡网格。
 */
import { memo, useMemo } from 'react';
import { Button, ChoiceMenu, Input } from '@zaiji/ui';
import { LINEUP_CATEGORY_LABELS } from '../model/lineup-constants';
import type { LineupRuleReport } from '../model/lineup-rules';
import type { LineupCategory, LineupDocument, LineupVariant } from '../model/lineup-types';
import { LineupSlotCard } from './LineupSlotCard';
import { LineupSpeedBar } from './LineupSpeedBar';

/** 中栏编排画布组件入参。 */
interface LineupFormationBoardProps {
  /** 当前激活阵容文档、档位及实时体检报告。 */
  readonly doc: LineupDocument;
  readonly variant: LineupVariant;
  readonly ruleReport: LineupRuleReport;
  readonly selectedSlotId: string;
  /** 选中槽位、修改标题/分类/难度、切换或新增档位及外联动作。 */
  readonly onSelectSlot: (slotId: string) => void;
  readonly onChangeTitle: (title: string) => void;
  readonly onChangeCategory: (category: LineupCategory) => void;
  readonly onChangeDifficulty: (difficulty: number) => void;
  readonly onSelectVariant: (variantId: string) => void;
  readonly onAddVariant: () => void;
  readonly onOpenCodeModal: () => void;
  readonly onOpenExportModal: () => void;
  readonly onSendTeamToCalculator: () => void;
}

/** 副本分类与难度下拉选项数组。 */
const CATEGORY_OPTIONS = (
  Object.entries(LINEUP_CATEGORY_LABELS) as Array<[LineupCategory, string]>
).map(([value, label]) => ({ value, label }));
const DIFFICULTY_OPTIONS = [1, 2, 3, 4, 5, 6].map((star) => ({
  value: String(star),
  label: `${star}★`,
}));

/**
 * 渲染模式 A 中栏阵容元信息、配速轴与 3x2 六槽位卡。
 * @param props 当前阵容及编辑回调。
 * @returns 阵容编排面板组。
 */
export const LineupFormationBoard = memo(function LineupFormationBoard({
  doc,
  variant,
  ruleReport,
  selectedSlotId,
  onSelectSlot,
  onChangeTitle,
  onChangeCategory,
  onChangeDifficulty,
  onSelectVariant,
  onAddVariant,
  onOpenCodeModal,
  onOpenExportModal,
  onSendTeamToCalculator,
}: LineupFormationBoardProps) {
  /** 建立槽位编号到当前自动配速顺位的查找表。 */
  const rankBySlot = useMemo(() => {
    const map = new Map<string, number>();
    ruleReport.speedOrder.forEach((item, index) => map.set(item.slotId, index + 1));
    return map;
  }, [ruleReport.speedOrder]);

  const { accountHealth } = ruleReport;
  const accountSummaryText = accountHealth.linked
    ? `账号体检：${accountHealth.readyCount}/${accountHealth.totalRequired} 已达标`
    : '离线编排中（读取角色后自动体检练度）';
  let accountTagClass = 'lc-tag--neutral';
  if (accountHealth.linked) {
    accountTagClass =
      accountHealth.readyCount === accountHealth.totalRequired ? 'lc-tag--native' : 'lc-tag--warn';
  }

  return (
    <>
      <section className="lc-panel" aria-label="阵容元信息与多档位">
        <div className="lc-meta-top">
          <div className="lc-meta-title-wrap">
            <Input
              type="text"
              controlSize="sm"
              className="lc-title-input"
              aria-label="阵容名称"
              value={doc.title}
              onChange={(event) => onChangeTitle(event.target.value)}
            />
            <ChoiceMenu<LineupCategory>
              size="sm"
              className="lc-meta-select"
              ariaLabel="副本分类"
              value={doc.category}
              options={CATEGORY_OPTIONS}
              onChange={onChangeCategory}
            />
            <ChoiceMenu
              size="sm"
              className="lc-meta-select"
              ariaLabel="阵容难度"
              value={String(doc.difficulty)}
              options={DIFFICULTY_OPTIONS}
              onChange={(next) => onChangeDifficulty(Number(next))}
            />
          </div>
          <div className="lc-meta-actions">
            <Button
              size="xs"
              variant="secondary"
              className="lc-btn lc-btn--sm"
              onClick={onSendTeamToCalculator}
            >
              整队送御魂计算
            </Button>
            <Button
              size="xs"
              variant="primary"
              className="lc-btn lc-btn--sm lc-btn--primary"
              onClick={onOpenExportModal}
            >
              一图流预览
            </Button>
          </div>
        </div>
        <div className="lc-meta-sub">
          <div className="lc-variant-tabs" role="tablist" aria-label="多配档位页签">
            {doc.variants.map((item) => (
              <Button
                key={item.id}
                size="xs"
                variant="ghost"
                role="tab"
                aria-selected={item.id === variant.id}
                className={`lc-variant-pill${item.id === variant.id ? ' is-active' : ''}`}
                onClick={() => onSelectVariant(item.id)}
              >
                {item.name}
              </Button>
            ))}
            <Button
              size="xs"
              variant="ghost"
              className="lc-btn lc-btn--sm lc-btn--ghost"
              onClick={onAddVariant}
            >
              + 新增档位
            </Button>
          </div>
          <div className="lc-meta-actions">
            <Button size="xs" variant="ghost" className="lc-ta-chip" onClick={onOpenCodeModal}>
              {variant.officialShortCode
                ? `官方码 ${variant.officialShortCode.slice(0, 14)}…`
                : '未绑定 |TA| 官方码（点击管理）'}
            </Button>
            <span className={`lc-tag ${accountTagClass}`}>{accountSummaryText}</span>
          </div>
        </div>
      </section>

      <LineupSpeedBar
        speedOrder={ruleReport.speedOrder}
        relations={variant.relations}
        selectedSlotId={selectedSlotId}
        onSelectSlot={onSelectSlot}
      />

      <section className="lc-panel" aria-label="出战阵容六槽位编排">
        <div className="lc-panel-head">
          <h3>出战阵容编排（点选任意槽位在右栏精调）</h3>
          <span className="lc-panel-sub">5 式神 + 1 阴阳师/契灵 · 实时同步配速与官方阵容码</span>
        </div>
        <div className="lc-slots-grid">
          {variant.slots.map((slot, index) => (
            <LineupSlotCard
              key={slot.id}
              variant="studio"
              slotIndex={index}
              speedRank={rankBySlot.get(slot.id) ?? index + 1}
              selected={selectedSlotId === slot.id}
              slot={slot}
              health={accountHealth.bySlotId[slot.id]}
              onSelect={onSelectSlot}
            />
          ))}
          <LineupSlotCard
            variant="studio"
            slotIndex={5}
            speedRank={rankBySlot.get('onmyoji') ?? 6}
            selected={selectedSlotId === 'onmyoji'}
            onmyoji={variant.onmyoji}
            onSelect={onSelectSlot}
          />
        </div>
      </section>
    </>
  );
});
