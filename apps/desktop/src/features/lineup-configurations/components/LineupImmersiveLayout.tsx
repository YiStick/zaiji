/**
 * @file 模式 B 视图外壳（沉浸式一图流画布 + 右侧滑出抽屉精调）：零重复复用公共卡片、配速链、流程、体检条与检查器。
 */
import { memo, useMemo, useState } from 'react';
import { Button, Input } from '@zaiji/ui';
import { LINEUP_CATEGORY_LABELS } from '../model/lineup-constants';
import type { LineupLayoutSharedProps } from '../utils/lineup-layout-types';
import { LineupFlowPanel } from './LineupFlowPanel';
import { LineupImmersiveCommandBar } from './LineupImmersiveCommandBar';
import { LineupImmersiveDrawer } from './LineupImmersiveDrawer';
import { LineupRuleBar } from './LineupRuleBar';
import { LineupSlotCard } from './LineupSlotCard';
import { LineupSpeedBar } from './LineupSpeedBar';

/** 沉浸一图流布局入参，在共享布局契约上补充槽位左右微调回调。 */
export interface LineupImmersiveLayoutProps extends LineupLayoutSharedProps {
  /** 沉浸画布左右微调式神槽位顺序。 */
  readonly onMoveSlot: (index: number, delta: -1 | 1) => void;
}

/**
 * 渲染模式 B：全宽 6 列所见即所得一图流画布、编辑态/预览态一键切换及右侧滑出精调抽屉。
 * @param props 共享工作台状态与回调。
 * @returns 沉浸模式容器与滑出抽屉。
 */
export const LineupImmersiveLayout = memo(function LineupImmersiveLayout(
  props: LineupImmersiveLayoutProps,
) {
  const { doc, variant, ruleReport, selectedSlotId } = props;
  /** previewMode 切换编辑态与纯净预览态；drawerOpen 控制右侧精调抽屉。 */
  const [previewMode, setPreviewMode] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [watermark, setWatermark] = useState(() => `崽记 · ${doc.author || '自建攻略'}`);
  const [wmOpacity, setWmOpacity] = useState(9);

  const rankBySlot = useMemo(() => {
    const map = new Map<string, number>();
    ruleReport.speedOrder.forEach((item, index) => map.set(item.slotId, index + 1));
    return map;
  }, [ruleReport.speedOrder]);

  /** 点击任意槽位或问题条目时，同步选中并滑出右侧抽屉精调。 */
  function openSlotDrawer(slotId: string): void {
    props.onSelectSlot(slotId);
    if (!previewMode) setDrawerOpen(true);
  }

  /** 切换预览态时自动收起精调抽屉。 */
  function togglePreview(next: boolean): void {
    setPreviewMode(next);
    if (next) setDrawerOpen(false);
  }

  return (
    <div className="lc-immersive-wrap" data-view-mode="immersive">
      <LineupImmersiveCommandBar
        documents={props.documents}
        doc={doc}
        variant={variant}
        previewMode={previewMode}
        watermark={watermark}
        wmOpacity={wmOpacity}
        onSelectDoc={props.onSelectDoc}
        onNewDoc={props.onNewDoc}
        onSelectVariant={props.onSelectVariant}
        onAddVariant={props.onAddVariant}
        onOpenCodeModal={props.onOpenCodeModal}
        onOpenImportModal={props.onOpenImportModal}
        onOpenExportModal={props.onOpenExportModal}
        onTogglePreview={togglePreview}
        onChangeWatermark={setWatermark}
        onChangeWmOpacity={setWmOpacity}
      />

      <section
        className={`lc-guide-canvas${previewMode ? ' is-preview' : ''}`}
        aria-label="沉浸一图流画布"
      >
        {previewMode && watermark.trim() && (
          <div
            className="lc-canvas-watermark"
            style={{ opacity: wmOpacity / 100 }}
            aria-hidden="true"
          >
            {Array.from({ length: 6 }, (_, idx) => (
              <span key={idx}>{watermark}</span>
            ))}
          </div>
        )}
        <header className="lc-canvas-head">
          <div>
            <div className="lc-canvas-kicker">
              <span>{LINEUP_CATEGORY_LABELS[doc.category]}</span>
              <span>·</span>
              <span>{variant.name}</span>
              <span>·</span>
              <span>{'★'.repeat(doc.difficulty)}</span>
            </div>
            <Input
              type="text"
              controlSize="sm"
              className="lc-canvas-title"
              aria-label="画布阵容标题"
              value={doc.title}
              readOnly={previewMode}
              onChange={(event) => props.onChangeTitle(event.target.value)}
            />
          </div>
          <div className="lc-cmd-right">
            <Button
              size="xs"
              variant="ghost"
              className="lc-ta-chip"
              onClick={() => props.onOpenCodeModal('generate')}
            >
              {variant.officialShortCode
                ? `官方码 ${variant.officialShortCode.slice(0, 14)}…`
                : '未绑定 |TA| 官方码'}
            </Button>
            <span className="lc-panel-sub">作者/整理：{doc.author || '本地自建'}</span>
          </div>
        </header>

        <div className="lc-slots-grid lc-slots-grid--immersive">
          {variant.slots.map((slot, index) => (
            <LineupSlotCard
              key={slot.id}
              variant="immersive"
              slotIndex={index}
              speedRank={rankBySlot.get(slot.id) ?? index + 1}
              selected={drawerOpen && selectedSlotId === slot.id}
              previewMode={previewMode}
              slot={slot}
              health={ruleReport.accountHealth.bySlotId[slot.id]}
              onSelect={openSlotDrawer}
              onMoveSlot={props.onMoveSlot}
            />
          ))}
          <LineupSlotCard
            variant="immersive"
            slotIndex={5}
            speedRank={rankBySlot.get('onmyoji') ?? 6}
            selected={drawerOpen && selectedSlotId === 'onmyoji'}
            previewMode={previewMode}
            onmyoji={variant.onmyoji}
            onSelect={openSlotDrawer}
          />
        </div>

        <LineupSpeedBar
          speedOrder={ruleReport.speedOrder}
          relations={variant.relations}
          selectedSlotId={selectedSlotId}
          previewMode={previewMode}
          onSelectSlot={openSlotDrawer}
        />
        <LineupFlowPanel
          variant={variant}
          previewMode={previewMode}
          onChangeSteps={props.onChangeFlowSteps}
        />

        {previewMode && (
          <footer className="lc-canvas-footer">
            <span>官方文字码：{variant.officialShortCode || '未绑定（可使用游戏二维码导入）'}</span>
            <span>由 崽记 · 阵容配置工作台 离线生成</span>
          </footer>
        )}
      </section>

      {!previewMode && (
        <>
          <LineupRuleBar issues={ruleReport.issues} onJumpToSlot={openSlotDrawer} />
          <div className="lc-panel lc-cmd-bar">
            <span className="lc-panel-sub">点击画布中任意槽位卡即可滑出右侧精调抽屉</span>
            <div className="lc-cmd-right">
              <Button
                size="xs"
                variant="secondary"
                className="lc-btn lc-btn--sm"
                onClick={() => props.onSendToCalculator(undefined)}
              >
                整队送御魂计算
              </Button>
              <Button
                size="xs"
                variant="primary"
                className="lc-btn lc-btn--sm lc-btn--primary"
                onClick={props.onOpenExportModal}
              >
                导出高清一图流 PNG
              </Button>
            </div>
          </div>
        </>
      )}

      {drawerOpen && !previewMode && (
        <LineupImmersiveDrawer
          {...props}
          onClose={() => setDrawerOpen(false)}
          onSendSingleCalc={(slotId) => props.onSendToCalculator(slotId)}
          onOpenCodeModal={() => props.onOpenCodeModal('generate')}
        />
      )}
    </div>
  );
});
