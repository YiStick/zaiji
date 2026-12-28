/** @file 预设与推荐库一键导入弹窗（复用 @zaiji/ui Dialog）：支持当前账号「我的预设」与内置「阵容推荐」目录，严格区分诚实四态。 */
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
  /** 初始激活的来源页签。 */
  readonly initialTab: 'presets' | 'recommendations';
  /** 当前角色快照，未读取时为 null。 */
  readonly snapshot: AccountSnapshot | null;
  /** 导入转换后的阵容文档并关闭弹窗。 */
  readonly onImportDocument: (doc: LineupDocument, notice?: string) => void;
  readonly onClose: () => void;
}

/** 按「未读角色 -> 读取失败 -> 结构异常 -> 未读取域 -> 真实 0 支 -> 关键词未命中」解析诚实四态提示。 */
function resolvePresetBanner(
  snapshot: AccountSnapshot | null,
  readError: string,
  parsed: ReturnType<typeof parseTeamPresets>,
  matchedCount: number,
): { readonly tone: 'warning' | 'danger' | 'info'; readonly text: string } | null {
  if (!snapshot) {
    return {
      tone: 'warning',
      text: '尚未读取角色快照。请先在「数据档案」读取账号后再导入游戏内队伍预设，或切换至「内置阵容推荐」离线导入。',
    };
  }
  if (readError) return { tone: 'danger', text: `队伍预设读取失败：${readError}` };
  if (parsed.status !== 'ready') {
    return parsed.status === 'invalid'
      ? { tone: 'danger', text: '队伍预设读取失败：数据结构异常，请重新读取角色快照。' }
      : {
          tone: 'info',
          text: '当前角色快照尚未读取队伍预设（未读取），请在「数据档案」勾选队伍预设后同步。',
        };
  }
  if (parsed.data.teams.length === 0) {
    return { tone: 'info', text: '当前账号在游戏内暂无队伍预设（共 0 支）。' };
  }
  return matchedCount === 0 ? { tone: 'info', text: '当前快照中未匹配到队伍预设。' } : null;
}

/** 渲染当前账号「我的预设」与内置「阵容推荐」导入弹窗，按「读取失败 -> 未读取 -> 真实 0 -> 关键词未命中」诚实分流。 */
export const LineupImportPresetDialog = memo(function LineupImportPresetDialog({
  initialTab,
  snapshot,
  onImportDocument,
  onClose,
}: LineupImportPresetDialogProps) {
  const [activeTab, setActiveTab] = useState<'presets' | 'recommendations'>(initialTab);
  const [query, setQuery] = useState('');
  const keyword = query.trim().toLowerCase();
  const presetReadError = snapshot?.errors?.team_presets?.trim() || '';
  const parsedPresets = useMemo(
    () => parseTeamPresets(snapshot?.team_presets),
    [snapshot?.team_presets],
  );

  const presetRows = useMemo(() => {
    if (presetReadError || parsedPresets.status !== 'ready') return [];
    const groupByTeam = new Map<string, string>();
    for (const group of parsedPresets.data.groups) {
      for (const id of group.teamIds) if (!groupByTeam.has(id)) groupByTeam.set(id, group.name);
    }
    return parsedPresets.data.teams
      .map((team) => ({ team, groupName: groupByTeam.get(team.id) ?? '默认分组' }))
      .filter(
        ({ team, groupName }) =>
          !keyword ||
          team.name.toLowerCase().includes(keyword) ||
          groupName.toLowerCase().includes(keyword),
      );
  }, [parsedPresets, presetReadError, keyword]);

  const filteredRecs = useMemo(
    () =>
      lineupRecommendations.filter(
        (rec) =>
          !keyword ||
          `${rec.title} ${rec.composition} ${rec.schemeCode}`.toLowerCase().includes(keyword),
      ),
    [keyword],
  );

  const presetTabSuffix = !snapshot
    ? '未读取'
    : presetReadError || parsedPresets.status === 'invalid'
      ? '读取失败'
      : parsedPresets.status === 'missing'
        ? '未读取'
        : String(presetRows.length);
  const banner = resolvePresetBanner(snapshot, presetReadError, parsedPresets, presetRows.length);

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
            当前账号「我的预设」（{presetTabSuffix}）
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
            {banner && <NoticeBanner tone={banner.tone}>{banner.text}</NoticeBanner>}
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
                      onImportDocument(
                        convertPresetToLineupDocument(team, snapshot, groupName),
                        `已从账号预设导入「${team.name}」`,
                      );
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
                    onImportDocument(
                      convertRecommendationToLineupDocument(rec),
                      `已导入推荐阵容「${rec.title}」`,
                    );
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
