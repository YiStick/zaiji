/** @file 逢魔答题 300px 贴边微窗预览抽屉（复用 FengmoMiniWindow 组件）。 */
import { useMemo } from 'react';
import { FengmoMiniWindow } from '@zaiji/game-assets';
import { Drawer } from '@zaiji/ui';
import { builtinQuestions } from '../question-bank';

/** FengmoMiniPreviewDrawer 属性。 */
export interface FengmoMiniPreviewDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

/** 渲染 300px × 86~324px 紧凑逢魔密信悬浮微窗预览抽屉。 */
export function FengmoMiniPreviewDrawer({ open, onClose }: FengmoMiniPreviewDrawerProps) {
  const miniItems = useMemo(
    () =>
      builtinQuestions.map((entry) => ({
        question: entry.question,
        answer: entry.variants[0]?.answer ?? '',
      })),
    [],
  );

  return (
    <Drawer open={open} onClose={onClose} title="逢魔密信微窗预览（300px）" size="sm">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
        <FengmoMiniWindow items={miniItems} />
      </div>
    </Drawer>
  );
}
