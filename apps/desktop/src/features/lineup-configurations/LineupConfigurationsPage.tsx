/**
 * @file 阵容配置主页面：顶部提供「专业工作台 | 沉浸一图流」一键切换，共享唯一数据模型、规则体检与四大弹窗。
 */
import { useState, useSyncExternalStore } from 'react';
import { Button, NoticeBanner } from '@zaiji/ui';
import { PageFrame } from '../../shared/components/PageFrame';
import { pageDefinitions } from '../../shared/page-definitions';
import type { AccountSnapshot } from '../../shared/types/account-types';
import { LineupAssetPickerDialog } from './components/LineupAssetPickerDialog';
import { LineupCodeDialog } from './components/LineupCodeDialog';
import { LineupExportCardDialog } from './components/LineupExportCardDialog';
import { LineupImmersiveLayout } from './components/LineupImmersiveLayout';
import { LineupImportPresetDialog } from './components/LineupImportPresetDialog';
import { LineupSpeedAndBoardDrawer } from './components/LineupSpeedAndBoardDrawer';
import { LineupStudioLayout } from './components/LineupStudioLayout';
import { useLineupDialogs } from './hooks/useLineupDialogs';
import { useLineupWorkbench } from './hooks/useLineupWorkbench';
import type { BattleFlowStep, LineupCategory } from './model/lineup-types';
import {
  downloadCorruptedLineupsBackup,
  getCorruptedLineups,
  subscribeCorruptedLineups,
} from './services/lineup-storage';
import './styles/index.css';
import './styles/lineup-20.css';

/** 阵容配置主页面入参。 */
export interface LineupConfigurationsPageProps {
  /** 当前选中角色快照，未读取时为 null（支持完全离线编排）。 */
  readonly snapshot?: AccountSnapshot | null;
  /** 当前应用主题标识，用于同步一图流导出配色。 */
  readonly theme?: string;
  /** 跨页跳转回调（用于一键发送至「御魂计算」）。 */
  readonly onOpenSection?: (section: string) => void;
}

/**
 * 渲染阵容配置完整工作台，同时支持模式 A（专业三栏）与模式 B（沉浸一图流 + 抽屉精调）。
 * @param props 账号快照、主题与导航回调。
 * @returns 阵容配置功能页。
 */
export function LineupConfigurationsPage({
  snapshot = null,
  theme = 'dream',
  onOpenSection,
}: LineupConfigurationsPageProps) {
  const [boardDrawerOpen, setBoardDrawerOpen] = useState(false);
  const wb = useLineupWorkbench({ snapshot, onOpenSection });
  const corruptedLineups = useSyncExternalStore(subscribeCorruptedLineups, getCorruptedLineups);
  const dialogs = useLineupDialogs({
    activeDocId: wb.activeDoc.id,
    activeVariant: wb.activeVariant,
    updateSlot: wb.updateSlot,
    updateDocumentSlot: wb.updateDocumentSlot,
    updateOnmyoji: wb.updateOnmyoji,
    updateActiveVariant: wb.updateActiveVariant,
    showToast: wb.showToast,
  });

  /** 共享给两种布局外壳的公共业务属性包。 */
  const sharedProps = {
    documents: wb.store.documents,
    doc: wb.activeDoc,
    variant: wb.activeVariant,
    ruleReport: wb.ruleReport,
    selectedSlotId: wb.selectedSlotId,
    onSelectDoc: wb.selectDocument,
    onNewDoc: wb.createNewLineup,
    onSelectSlot: wb.setSelectedSlotId,
    onChangeTitle: (title: string) => wb.updateActiveDocument((prev) => ({ ...prev, title })),
    onSelectVariant: (variantId: string) =>
      wb.updateActiveDocument((prev) => ({ ...prev, activeVariantId: variantId })),
    onAddVariant: wb.addVariant,
    onUpdateSlot: wb.updateSlot,
    onUpdateOnmyoji: wb.updateOnmyoji,
    onChangeFlowSteps: (flowSteps: readonly BattleFlowStep[]) =>
      wb.updateActiveVariant((prev) => ({ ...prev, flowSteps })),
    onPickMainHero: (slotId: string) => dialogs.openHeroPicker(slotId, 'mainHero'),
    onPickSubHero: (slotId: string) => dialogs.openHeroPicker(slotId, 'subHero'),
    onPickSoul: dialogs.openSoulPicker,
    onPickHunling: dialogs.openHunlingPicker,
    onOpenCodeModal: dialogs.setCodeModalTab,
    onOpenImportModal: dialogs.setImportModalTab,
    onOpenExportModal: () => dialogs.setExportModalOpen(true),
    onSendToCalculator: wb.sendToSoulCalculator,
  };

  return (
    <PageFrame
      page={pageDefinitions['lineup-configurations']}
      className="lc-page-frame"
      skeleton="studio"
      actions={
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Button size="sm" variant="secondary" onClick={() => setBoardDrawerOpen(true)}>
            配速与看板速览
          </Button>
          <div className="lc-mode-switch" role="group" aria-label="切换阵容配置工作台模式">
            <Button
              size="xs"
              variant="ghost"
              active={wb.viewMode === 'studio'}
              className={`lc-mode-btn${wb.viewMode === 'studio' ? ' is-active' : ''}`}
              onClick={() => wb.setViewMode('studio')}
            >
              专业工作台
            </Button>
            <Button
              size="xs"
              variant="ghost"
              active={wb.viewMode === 'immersive'}
              className={`lc-mode-btn${wb.viewMode === 'immersive' ? ' is-active' : ''}`}
              onClick={() => wb.setViewMode('immersive')}
            >
              沉浸一图流
            </Button>
          </div>
        </div>
      }
    >
      <div className="lc-root">
        {corruptedLineups.length > 0 && (
          <NoticeBanner
            tone="warning"
            action={
              <Button size="xs" variant="secondary" onClick={downloadCorruptedLineupsBackup}>
                导出原始损坏 JSON
              </Button>
            }
          >
            检测到 {corruptedLineups.length}{' '}
            条本地阵容记录结构损坏已原位隔离（未静默删除），可导出原始备份排查。
          </NoticeBanner>
        )}
        {wb.viewMode === 'studio' ? (
          <LineupStudioLayout
            {...sharedProps}
            onDuplicateDoc={wb.duplicateActiveLineup}
            onDeleteDoc={wb.removeLineup}
            onChangeCategory={(category: LineupCategory) =>
              wb.updateActiveDocument((prev) => ({ ...prev, category }))
            }
            onChangeDifficulty={(difficulty: number) =>
              wb.updateActiveDocument((prev) => ({ ...prev, difficulty }))
            }
          />
        ) : (
          <LineupImmersiveLayout {...sharedProps} onMoveSlot={wb.moveSlot} />
        )}
      </div>

      {dialogs.pickerState && (
        <LineupAssetPickerDialog
          kind={dialogs.pickerState.kind}
          title={dialogs.pickerState.title}
          currentValue={dialogs.pickerState.currentValue}
          onSelect={dialogs.applyPickedAsset}
          onClose={() => dialogs.setPickerState(null)}
        />
      )}
      {dialogs.codeModalTab && (
        <LineupCodeDialog
          initialTab={dialogs.codeModalTab}
          doc={wb.activeDoc}
          variant={wb.activeVariant}
          localDocuments={wb.store.documents}
          onImportDocument={wb.importDocument}
          onBindShortCode={dialogs.handleBindShortCode}
          onCopyText={dialogs.handleCopyText}
          onClose={() => dialogs.setCodeModalTab(null)}
        />
      )}
      {dialogs.importModalTab && (
        <LineupImportPresetDialog
          initialTab={dialogs.importModalTab}
          snapshot={snapshot}
          onImportDocument={wb.importDocument}
          onClose={() => dialogs.setImportModalTab(null)}
        />
      )}
      {dialogs.exportModalOpen && (
        <LineupExportCardDialog
          doc={wb.activeDoc}
          variant={wb.activeVariant}
          speedOrder={wb.ruleReport.speedOrder}
          theme={theme}
          onExported={wb.showToast}
          onClose={() => dialogs.setExportModalOpen(false)}
        />
      )}
      <LineupSpeedAndBoardDrawer
        open={boardDrawerOpen}
        onClose={() => setBoardDrawerOpen(false)}
        doc={wb.activeDoc}
        variant={wb.activeVariant}
        speedOrder={wb.ruleReport.speedOrder}
      />
      {wb.toast && (
        <div className="lc-toast" role="status" aria-live="polite">
          {wb.toast}
        </div>
      )}
    </PageFrame>
  );
}
