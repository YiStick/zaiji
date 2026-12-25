/** @file 御魂整理主页面（2.0 catalog 紧凑骨架）：页头与三页签同行合一，释放首屏卡片空间。 */
import { useState } from 'react';
import { EmptyState, FilterChip, HelpTooltip, NoticeBanner } from '@zaiji/ui';
import { PageFrame } from '../../shared/components/PageFrame';
import { pageDefinitions } from '../../shared/page-definitions';
import type { AccountReadState } from '../account-read/overview';
import { CreatorSchemes } from './components/CreatorSchemes';
import { FullLevelReview } from './components/FullLevelReview';
import { SoulScoringConfigPage } from './components/SoulScoringConfigPage';
import { useSoulRulePresets } from './hooks/useSoulRulePresets';
import './styles/soul-discard.css';
import './styles/soul-discard-20.css';

/** 御魂整理页面使用主应用共享的账号状态、数据档案跳转与可选原地单角色重读回调。 */
interface SoulDiscardPageProps {
  readonly account: AccountReadState;
  readonly goToReading: () => void;
  readonly onRereadCurrentRole?: () => void;
}

/** 页签标识类型。 */
type DiscardTab = 'review' | 'rules' | 'schemes';

/** 页头悬浮说明正文，替代常驻 3 行描述以压缩顶部占用。 */
const SOUL_DISCARD_HELP_LINES = [
  '按角色复核 +15 满级御魂，或切换至「御魂规则」调整保留档位与「博主方案码」扫码导入。',
  '本页列出未达到当前规则方案保留线的御魂，供你筛选并生成复核清单，请在游戏内逐件核对后手动处理。',
] as const;

/**
 * 渲染升级版御魂整理页面，将三页签收进页头右侧动作槽以最大化首屏御魂卡片展示面积。
 * @param props 共享角色读取状态、数据档案跳转与可选原地重读函数。
 * @returns 御魂整理页面。
 */
export function SoulDiscardPage({
  account,
  goToReading,
  onRereadCurrentRole,
}: SoulDiscardPageProps) {
  const [tab, setTab] = useState<DiscardTab>('review');
  const [rulesVisited, setRulesVisited] = useState(false);
  const rulePresets = useSoulRulePresets();

  /** 切换至「御魂规则」页签并保持挂载状态，避免切换页签丢失未保存草稿。@returns 无返回值。 */
  function openRules(): void {
    setRulesVisited(true);
    setTab('rules');
  }

  const basePage = pageDefinitions['soul-discard'];
  const compactPage = { ...basePage, description: '' };

  return (
    <PageFrame
      page={compactPage}
      skeleton="catalog"
      headerVariant="compact"
      className="soul-discard-page"
      meta={
        <HelpTooltip
          label="查看御魂整理功能说明"
          title="御魂整理说明"
          placement="bottom"
          lines={SOUL_DISCARD_HELP_LINES}
        />
      }
      actions={
        <div className="discard-tabs" role="group" aria-label="御魂整理功能">
          <FilterChip active={tab === 'review'} onToggle={() => setTab('review')}>
            +15 满级整理
          </FilterChip>
          <FilterChip active={tab === 'rules'} onToggle={openRules}>
            御魂规则
          </FilterChip>
          <FilterChip active={tab === 'schemes'} onToggle={() => setTab('schemes')}>
            博主方案码（近半年）
          </FilterChip>
        </div>
      }
    >
      {tab === 'review' && account.data && (
        <>
          {rulePresets.error && <NoticeBanner tone="danger">{rulePresets.error}</NoticeBanner>}
          <FullLevelReview
            key={account.activePid}
            snapshot={account.data}
            goToReading={goToReading}
            onRereadCurrentRole={onRereadCurrentRole}
            preset={rulePresets.activePreset}
            onOpenRules={openRules}
          />
        </>
      )}

      {tab === 'review' && !account.data && (
        <EmptyState
          icon="folder"
          title="先选择游戏角色"
          description="读取角色后，在顶部栏切换需要清理的角色，再按御魂规则分析其 +15 御魂。"
          actionLabel="前往数据档案"
          onAction={goToReading}
        />
      )}

      {tab === 'schemes' && <CreatorSchemes />}

      {rulesVisited && (
        <div hidden={tab !== 'rules'}>
          <SoulScoringConfigPage rulePresets={rulePresets} snapshot={account.data} />
        </div>
      )}
    </PageFrame>
  );
}
