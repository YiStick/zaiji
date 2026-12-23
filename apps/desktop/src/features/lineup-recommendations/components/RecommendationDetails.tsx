/** @file 配置详情使用公共模态框，展示原始成员、操作说明及可复制的真实阵容码。 */
import { useId } from 'react';
import { LineupMemberSummary } from '@zaiji/game-assets';
import { CopyButton, Dialog, Textarea } from '@zaiji/ui';
import { recommendationMembers } from '../model/recommendation-members';
import type { LineupRecommendation } from '../model/recommendation-types';
import { RecommendationCredits } from './RecommendationCredits';
import {
  hasVerifiedMemberLoadouts,
  RecommendationMemberDetailList,
} from './RecommendationMemberDetailList';
import { RecommendationNotes } from './RecommendationNotes';
import { RecommendationQrSection } from './RecommendationQrSection';

/** 详情与卡片共用相同的资料和成员转换。 */
interface RecommendationDetailsProps {
  /** 当前打开的资料。 */
  readonly entry: LineupRecommendation;
  /** 关闭详情并由公共弹框恢复触发焦点。 */
  readonly onClose: () => void;
}

/** 展示详情。@param props 资料及页面控制函数。@returns 支持键盘与焦点恢复的弹框。 */
export function RecommendationDetails({ entry, onClose }: RecommendationDetailsProps) {
  /** codeId 关联只读阵容码；members 使用与卡片相同的成员转换。 */
  const codeId = useId();
  const members = recommendationMembers(entry);
  const showLoadoutDetails = hasVerifiedMemberLoadouts(members);
  return (
    <Dialog
      open
      title="阵容详情"
      size="xl"
      closeLabel="关闭"
      onClose={onClose}
      footer={<CopyButton value={entry.schemeCode} label="复制阵容码" variant="primary" />}
    >
      <div className="recommendation-detail-intro">
        <h3>{entry.title}</h3>
      </div>
      {members.length > 0 && <LineupMemberSummary members={members} />}
      {showLoadoutDetails && <RecommendationMemberDetailList members={members} />}
      <section className="recommendation-detail-section">
        <h3>阵容与替换关系</h3>
        <p>{entry.composition || '成员构成未注明，请在游戏中核对阵容码。'}</p>
      </section>
      <RecommendationNotes
        notes={entry.notes}
        title="配置与操作说明"
        level={3}
        emptyText="暂无补充操作说明。"
      />
      <p className="recommendation-help">
        {showLoadoutDetails
          ? '以上御魂、配速与契灵来自已核实原稿或作者公开说明；未注明项请结合阵容码在游戏中核对。'
          : '成员卡未列出完整配装，具体技能、御魂和配速请结合上述说明在游戏中核对。'}
      </p>
      <RecommendationQrSection entry={entry} />
      <section className="recommendation-detail-section">
        <label htmlFor={codeId}>阵容码</label>
        <Textarea id={codeId} rows={2} readOnly value={entry.schemeCode} />
      </section>
      <RecommendationCredits
        originalAuthor={entry.originalAuthor}
        authorUrl={entry.authorUrl}
        curator={entry.curator}
        curatorUrl={entry.curatorUrl}
      />
    </Dialog>
  );
}
