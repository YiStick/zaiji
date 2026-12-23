/** @file 游戏资产右侧三档宽度详情抽屉（380/440/520px）：展示御魂主副属性与逐次强化明细。 */
import { useState } from 'react';
import { Drawer, SegmentedControl } from '@zaiji/ui';
import type { DataRow } from '../../../shared/types/account-types';
import { SoulPieceCard } from '../../souls/display';

type DrawerWidthPreset = 'sm' | 'md' | 'lg';

/** 资产详情抽屉检视目标契约（当前仅支持御魂详情）。 */
export type InspectedAssetTarget = { readonly kind: 'soul'; readonly row: DataRow };

/** AssetDetailDrawer 组件属性。 */
export interface AssetDetailDrawerProps {
  /** 当前检视的御魂记录，为空时不渲染抽屉。 */
  readonly target: InspectedAssetTarget | null;
  /** 关闭抽屉回调。 */
  readonly onClose: () => void;
}

/** 渲染支持 sm(380) / md(440) / lg(520) 三档宽度切换的御魂详情抽屉。 */
export function AssetDetailDrawer({ target, onClose }: AssetDetailDrawerProps) {
  const [drawerSize, setDrawerSize] = useState<DrawerWidthPreset>('md');

  if (!target) return null;

  const row = target.row;
  const title = `${String(row.name ?? '未识别御魂')} · ${String(row.position ?? '未知号位')}`;

  return (
    <Drawer
      open
      title={title}
      subtitle="御魂主副属性与逐次强化详情"
      size={drawerSize}
      onClose={onClose}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 12, color: 'var(--z-text-2)' }}>抽屉宽度</span>
          <SegmentedControl<DrawerWidthPreset>
            ariaLabel="详情抽屉宽度"
            value={drawerSize}
            onChange={setDrawerSize}
            options={[
              { value: 'sm', label: '380px' },
              { value: 'md', label: '440px' },
              { value: 'lg', label: '520px' },
            ]}
          />
        </div>

        <SoulPieceCard
          soul={row.sourceSoul}
          as="section"
          label={`${row.name ?? '未识别御魂'} 详情`}
        />
      </div>
    </Drawer>
  );
}
