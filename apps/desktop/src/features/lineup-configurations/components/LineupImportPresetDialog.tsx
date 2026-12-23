/**
 * @file 预设与推荐库一键导入弹窗（复用 @zaiji/ui Dialog）：支持当前账号「我的预设」与内置「阵容推荐」目录。
 */
import { memo, useMemo, useState } from 'react';
import { Badge, Button, Dialog, Input, NoticeBanner } from '@zaiji/ui';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { lineupRecommendations } from '../../lineup-recommendations/catalog';
import { parseTeamPresets } from '../../team-presets/validation';
import {
  convertPresetToLineupDocument,
  convertRecommendationToLineupDocument,
} from '../model/lineup-bridge';
import type { LineupDocument } from '../model/lineup-types';

/** 预设/推荐导入弹窗入参。 */
interface LineupImportPresetDialogProps {
  /** 初始打开的来源页签。 */
  readonly initialTab: 'presets' | 'recommendations';
  /** 当前角色快照，可为空。 */
  readonly snapshot: AccountSnapshot | null;
  /** 导入转换后的阵容文档并关闭弹窗。 */
  readonly onImportDocument: (doc: LineupDocument, notice?: string) => void;
  readonly onClose: () => void;
}

/**
 * 渲染当前账号「我的预设」与内置「阵容推荐」导入弹窗。
 * @param props 初始页签、快照及导入回调。
 * @returns 原生模态详情弹窗。
 */
export const LineupImportPresetDialog = memo(function LineupImportPresetDialog({
  initialTab,
  snapshot,
  onImportDocument,
  onClose,
}: LineupImportPresetDialogProps) {
  /** activeTab 切换账号预设与推荐库，query 过滤条目名称或式神构成。 */
  const [activeTab, setActiveTab] = useState<'presets' | 'recommendations'>(initialTab);
  const [query, setQuery] = useState('');
  const keyword = query.trim().toLowerCase();

  /** 整理当前账号快照中的队伍预设及其所属游戏分组名（经运行时校验区分缺失与空列表）。 */
  const presetRows = useMemo(() => {
    const parsed = parseTeamPresets(snapshot?.team_presets);
    if (parsed.status !== 'ready') return [];
    const { data } = parsed;
    const groupByTeam = new Map<string, string>();
    for (const group of data.groups) {
      for (const teamId of group.teamIds) {
        if (!groupByTeam.has(teamId)) groupByTeam.set(teamId, group.name);
      }
    }
    return data.teams
      .map((team) => ({ team, groupName: groupByTeam.get(team.id) ?? '默认分组' }))
      .filter(
        ({ team, groupName }) =>
          !keyword ||
          team.name.toLowerCase().includes(keyword) ||
          groupName.toLowerCase().includes(keyword),
      );
  }, [snapshot, keyword]);

  /** 过滤内置阵容推荐目录。 */
  const filteredRecs = useMemo(
    () =>
      lineupRecommendations.filter((rec) => {
        if (!keyword) return true;
        return `${rec.title} ${rec.composition} ${rec.schemeCode}`.toLowerCase().includes(keyword);
      }),
    [keyword],
  );

  return (
    <Dialog
      open
      title={`从账号预设或内置阵容推荐（${lineupRecommendations.length} 套）一键导入`}
      onClose={onClose}
      closeLabel="关闭"
      size="xl"
      className="lc-dialog"
    >
      <div className="lc-dialog-stack">
        <div className="lc-tab-bar" role="tablist">
          <Button
            size="sm"
            variant="ghost"
            role="tab"
            aria-selected={activeTab === 'presets'}
            className={`lc-tab-pill${activeTab === 'presets' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('presets')}
          >
            当前账号「我的预设」（{presetRows.length}）
          </Button>
          <Button
            size="sm"
            variant="ghost"
            role="tab"
            aria-selected={activeTab === 'recommendations'}
            className={`lc-tab-pill${activeTab === 'recommendations' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('recommendations')}
          >
            内置阵容推荐（{lineupRecommendations.length} 套）
          </Button>
        </div>

        <Input
          type="search"
          controlSize="sm"
          aria-label="搜索预设或推荐阵容"
          placeholder="搜索队伍名称、分组、式神名或 |TA| 码..."
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />

        {activeTab === 'presets' ? (
          <div className="lc-import-list">
            {!snapshot && (
              <NoticeBanner tone="warning">
                尚未读取角色快照。请先在「数据档案」读取账号后再导入游戏内队伍预设，或切换至「内置阵容推荐」离线导入。
              </NoticeBanner>
            )}
            {snapshot && presetRows.length === 0 && (
              <NoticeBanner tone="info">当前快照中未匹配到队伍预设。</NoticeBanner>
            )}
            {snapshot &&
              presetRows.map(({ team, groupName }) => (
                <div key={team.id} className="lc-import-card">
                  <div>
                    <strong>{team.name}</strong> <Badge tone="neutral">{groupName}</Badge>
                    <div className="lc-panel-sub">
                      已配 {team.heroUids.filter(Boolean).length}/5 式神 ·
                      导入后自动反填实穿御魂与技能锁
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      const doc = convertPresetToLineupDocument(team, snapshot, groupName);
                      onImportDocument(doc, `已从账号预设导入「${team.name}」`);
                      onClose();
                    }}
                  >
                    一键导入
                  </Button>
                </div>
              ))}
          </div>
        ) : (
          <div className="lc-import-list">
            {filteredRecs.slice(0, 60).map((rec) => (
              <div key={rec.id} className="lc-import-card">
                <div>
                  <strong>{rec.title}</strong> <Badge tone="brand">{rec.difficulty}★</Badge>
                  <div className="lc-panel-sub">{rec.composition}</div>
                  <div className="lc-panel-sub">{rec.schemeCode}</div>
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    const doc = convertRecommendationToLineupDocument(rec);
                    onImportDocument(doc, `已导入推荐阵容「${rec.title}」`);
                    onClose();
                  }}
                >
                  导入二改
                </Button>
              </div>
            ))}
            {filteredRecs.length === 0 && (
              <NoticeBanner tone="info">未找到匹配的推荐阵容。</NoticeBanner>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
});
