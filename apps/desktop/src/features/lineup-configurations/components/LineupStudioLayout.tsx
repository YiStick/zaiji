/**
 * @file 模式 A 视图外壳（专业三栏工作台）：左栏阵容库 + 中栏编排画布与规则体检 + 右栏常驻精调检查器。
 */
import { memo } from 'react';
import type { LineupCategory } from '../model/lineup-types';
import type { LineupLayoutSharedProps } from '../utils/lineup-layout-types';
import { LineupFlowPanel } from './LineupFlowPanel';
import { LineupFormationBoard } from './LineupFormationBoard';
import { LineupLibrarySidebar } from './LineupLibrarySidebar';
import { LineupRuleBar } from './LineupRuleBar';
import { LineupSlotInspector } from './LineupSlotInspector';

/** 专业三栏工作台布局入参，在共享契约上补充复制/删除及分类难度编辑。 */
export interface LineupStudioLayoutProps extends LineupLayoutSharedProps {
  /** 左栏复制/删除阵容及中栏分类/难度变更回调。 */
  readonly onDuplicateDoc: () => void;
  readonly onDeleteDoc: (docId: string) => void;
  readonly onChangeCategory: (category: LineupCategory) => void;
  readonly onChangeDifficulty: (difficulty: number) => void;
}

/**
 * 渲染模式 A 专业三栏编排工作台。
 * @param props 共享工作台状态与回调。
 * @returns 三栏工作台栅格。
 */
export const LineupStudioLayout = memo(function LineupStudioLayout({
  documents,
  doc,
  variant,
  ruleReport,
  selectedSlotId,
  onSelectDoc,
  onNewDoc,
  onDuplicateDoc,
  onDeleteDoc,
  onSelectSlot,
  onChangeTitle,
  onChangeCategory,
  onChangeDifficulty,
  onSelectVariant,
  onAddVariant,
  onUpdateSlot,
  onUpdateOnmyoji,
  onChangeFlowSteps,
  onPickMainHero,
  onPickSubHero,
  onPickSoul,
  onPickHunling,
  onOpenCodeModal,
  onOpenImportModal,
  onOpenExportModal,
  onSendToCalculator,
}: LineupStudioLayoutProps) {
  return (
    <div className="lc-studio-grid" data-view-mode="studio">
      <LineupLibrarySidebar
        documents={documents}
        activeDocId={doc.id}
        onSelectDoc={onSelectDoc}
        onNewDoc={onNewDoc}
        onDuplicateDoc={onDuplicateDoc}
        onDeleteDoc={onDeleteDoc}
        onOpenCodeImport={() => onOpenCodeModal('read')}
        onOpenPresetImport={() => onOpenImportModal('presets')}
        onOpenRecommendationImport={() => onOpenImportModal('recommendations')}
      />

      <section className="lc-col" aria-label="阵容主编排区">
        <LineupFormationBoard
          doc={doc}
          variant={variant}
          ruleReport={ruleReport}
          selectedSlotId={selectedSlotId}
          onSelectSlot={onSelectSlot}
          onChangeTitle={onChangeTitle}
          onChangeCategory={onChangeCategory}
          onChangeDifficulty={onChangeDifficulty}
          onSelectVariant={onSelectVariant}
          onAddVariant={onAddVariant}
          onOpenCodeModal={() => onOpenCodeModal('generate')}
          onOpenExportModal={onOpenExportModal}
          onSendTeamToCalculator={() => onSendToCalculator(undefined)}
        />
        <LineupFlowPanel variant={variant} onChangeSteps={onChangeFlowSteps} />
        <LineupRuleBar issues={ruleReport.issues} onJumpToSlot={onSelectSlot} />
      </section>

      <aside className="lc-col lc-col--inspector" aria-label="选中槽位精调检查器">
        <section className="lc-panel lc-inspector-sticky">
          <LineupSlotInspector
            variant={variant}
            selectedSlotId={selectedSlotId}
            onUpdateSlot={onUpdateSlot}
            onUpdateOnmyoji={onUpdateOnmyoji}
            onPickMainHero={onPickMainHero}
            onPickSubHero={onPickSubHero}
            onPickSoul={onPickSoul}
            onPickHunling={onPickHunling}
            onSendSingleCalc={(slotId) => onSendToCalculator(slotId)}
            onOpenCodeModal={() => onOpenCodeModal('generate')}
            onOpenExportModal={onOpenExportModal}
          />
        </section>
      </aside>
    </div>
  );
});
