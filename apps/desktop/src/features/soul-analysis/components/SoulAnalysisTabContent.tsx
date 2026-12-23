/** @file 御魂分析三大板块内容视图切换器（一速御魂 / PVE 达标矩阵 / 御魂雷达）。 */
import type { ComponentProps } from 'react';
import type { SoulAnalysisTab } from '../hooks/useSoulAnalysisTypes';
import type { SpeedSetResult } from '../model/speed-types';
import type { SoulLibraryJumpTarget } from './LoadoutDetailDrawer';
import type { PveInspectPayload } from './pve-display-format';
import { PveSection } from './PveSection';
import { RadarSection, type RadarInspectPayload } from './RadarSection';
import { SpeedSection } from './SpeedSection';

/** 板块内容切换器属性契约。 */
export interface SoulAnalysisTabContentProps {
  readonly activeTab: SoulAnalysisTab;
  readonly report: {
    readonly speedReport: ComponentProps<typeof SpeedSection>['report'];
    readonly pveResult: ComponentProps<typeof PveSection>['batchResult'];
    readonly radarReport: ComponentProps<typeof RadarSection>['report'];
  };
  readonly speedModes: ComponentProps<typeof SpeedSection>['modes'];
  readonly onSpeedModesChange: ComponentProps<typeof SpeedSection>['onModesChange'];
  readonly matrixOptions: ComponentProps<typeof PveSection>['matrixOptions'];
  readonly onMatrixOptionsChange: ComponentProps<typeof PveSection>['onMatrixOptionsChange'];
  readonly busy: boolean;
  readonly pveProgress: ComponentProps<typeof PveSection>['progress'];
  readonly fromCache: boolean;
  readonly error: string | null;
  readonly digits: number;
  readonly onRecomputePve: () => void;
  readonly onCancelAnalysis: () => void;
  readonly onInspectSpeed: (item: SpeedSetResult) => void;
  readonly onInspectPve: (payload: PveInspectPayload) => void;
  readonly onInspectRadar: (payload: RadarInspectPayload) => void;
  readonly onJumpToSouls: (target: SoulLibraryJumpTarget) => void;
}

/** 按当前激活页签渲染对应的御魂分析板块内容。 */
export function SoulAnalysisTabContent({
  activeTab,
  report,
  speedModes,
  onSpeedModesChange,
  matrixOptions,
  onMatrixOptionsChange,
  busy,
  pveProgress,
  fromCache,
  error,
  digits,
  onRecomputePve,
  onCancelAnalysis,
  onInspectSpeed,
  onInspectPve,
  onInspectRadar,
  onJumpToSouls,
}: SoulAnalysisTabContentProps) {
  if (activeTab === 'speed') {
    return (
      <SpeedSection
        report={report.speedReport}
        modes={speedModes}
        onModesChange={onSpeedModesChange}
        digits={digits}
        onInspectItem={onInspectSpeed}
      />
    );
  }
  if (activeTab === 'pve') {
    return (
      <PveSection
        matrixOptions={matrixOptions}
        onMatrixOptionsChange={onMatrixOptionsChange}
        batchResult={report.pveResult}
        busy={busy}
        progress={pveProgress}
        fromCache={fromCache}
        error={error}
        digits={digits}
        onRecompute={onRecomputePve}
        onCancel={onCancelAnalysis}
        onInspect={onInspectPve}
      />
    );
  }
  return (
    <RadarSection
      report={report.radarReport}
      digits={digits}
      onJumpToSouls={onJumpToSouls}
      onInspectLoadout={onInspectRadar}
    />
  );
}
