/** @file 右侧常驻决策助手栏：交互式每周预算试算、空相面灵气致谢出处卡与三大误区快检。 */
import { memo, useCallback, useMemo, useState } from 'react';
import { Button, Checkbox } from '@zaiji/ui';
import { AssetImage } from '../../../shared/components/AssetImage';
import {
  DROP_RATE_ATTRIBUTION,
  DROP_RATE_PITFALLS,
  DROP_RATE_SOURCE_VIDEOS,
} from '../data/soul-drop-guide';
import { WEEKLY_BUDGET_OPTIONS } from '../data/soul-drop-priority';
import {
  calculateWeeklyBudget,
  formatBudgetOptionCost,
  getDefaultWeeklyBudgetIds,
} from '../model/drop-rate-calc';
import '../styles/drop-rate-badges.css';
import '../styles/drop-rate-budget.css';
import '../styles/drop-rate-credits.css';

/** 模块级默认勾选的四项周常预算标识，初始化与恢复默认共用。 */
const DEFAULT_WEEKLY_BUDGET_IDS = getDefaultWeeklyBudgetIds();

/** 模块级预过滤的两支核心主参考视频（2026 / 2024），避免每次渲染重复遍历。 */
const PRIMARY_SOURCE_VIDEOS = DROP_RATE_SOURCE_VIDEOS.filter((video) => video.isPrimary);

/** 右侧常驻决策助手栏的输入参数。 */
interface DropRateSidebarProps {
  /** 打开 7 节完整口径说明弹窗。 */
  readonly onOpenGuide: () => void;
}

/** 渲染每周周常预算试算、数据支持与三大误区快检三张侧栏卡。@param props 打开口径弹窗回调。@returns 侧栏容器。 */
export const DropRateSidebar = memo(function DropRateSidebar({
  onOpenGuide,
}: DropRateSidebarProps) {
  /** selectedIds 默认勾选四项周常（2,160–2,260 体/周），avatarFailed 控制头像加载失败时的首字兜底。 */
  const [selectedIds, setSelectedIds] = useState<readonly string[]>(DEFAULT_WEEKLY_BUDGET_IDS);
  const [avatarFailed, setAvatarFailed] = useState(false);

  /** summary 按当前勾选实时汇总体力区间、可量化六星与占比条分段，selectedIdSet 加速勾选态查询。 */
  const summary = useMemo(() => calculateWeeklyBudget(selectedIds), [selectedIds]);
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  /** 切换单个预算项勾选状态。@param id 预算项标识。@returns 无返回值。 */
  const toggleBudgetItem = useCallback((id: string): void => {
    setSelectedIds((previous) =>
      previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id],
    );
  }, []);

  /** 恢复默认勾选的四项周常基础预算。@returns 无返回值。 */
  const resetBudget = useCallback((): void => {
    setSelectedIds(DEFAULT_WEEKLY_BUDGET_IDS);
  }, []);

  /** 头像加载失败时切换为单字徽章兜底。@returns 无返回值。 */
  const handleAvatarError = useCallback((): void => {
    setAvatarFailed(true);
  }, []);

  return (
    <aside className="dr-side-column" aria-label="预算试算与数据出处">
      <section className="dr-panel dr-panel--compact" aria-label="每周周常预算试算">
        <div className="dr-side-title-row">
          <h3>每周周常预算试算</h3>
          <Button size="xs" variant="ghost" className="dr-budget-reset" onClick={resetBudget}>
            恢复默认
          </Button>
        </div>

        <div className="dr-budget-big-num" data-testid="dr-budget-total">
          {summary.staminaRangeLabel}
          <span className="dr-budget-unit">体/周</span>
        </div>

        <div className="dr-budget-sub-row">
          <span>按分项勾选实时估算</span>
          <span className="dr-budget-six-badge" data-testid="dr-budget-six-stars">
            {summary.sixStarLabel}
          </span>
        </div>

        <div className="dr-budget-bar-stack" aria-hidden="true">
          {summary.segments.map((segment) => (
            <div
              key={segment.id}
              className={`dr-budget-seg dr-budget-seg--${segment.tone}`}
              style={{ width: `${segment.widthPercent}%` }}
              title={segment.name}
            />
          ))}
        </div>

        <div className="dr-check-list">
          {WEEKLY_BUDGET_OPTIONS.map((option) => {
            /** checked 决定复选框与卡片高亮态，extraClass 用虚线区分附加项。 */
            const checked = selectedIdSet.has(option.id);
            const checkedClass = checked ? 'dr-check-item--checked' : '';
            const extraClass = option.isOptionalExtra ? 'dr-check-item--extra' : '';
            return (
              <div
                key={option.id}
                className={`dr-check-item ${checkedClass} ${extraClass}`.trim()}
                title={option.note}
              >
                <span className="dr-check-left">
                  <Checkbox
                    checked={checked}
                    label={option.name}
                    onChange={() => toggleBudgetItem(option.id)}
                  />
                </span>
                <span className="dr-check-cost">{formatBudgetOptionCost(option)}</span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="dr-panel dr-panel--compact" aria-label="数据支持与致谢">
        <div className="dr-author-hero">
          <div className="dr-creator-avatar">
            {avatarFailed ? (
              <span aria-hidden="true">空</span>
            ) : (
              <AssetImage
                className="dr-creator-avatar-img"
                src={DROP_RATE_ATTRIBUTION.avatarPath}
                alt={`${DROP_RATE_ATTRIBUTION.creatorName} 头像`}
                width={46}
                height={46}
                loading="lazy"
                decoding="async"
                draggable={false}
                onError={handleAvatarError}
              />
            )}
          </div>
          <div>
            <h4>{DROP_RATE_ATTRIBUTION.creatorName}</h4>
            <p>{DROP_RATE_ATTRIBUTION.tagline}</p>
          </div>
        </div>

        <p className="dr-credit-desc">{DROP_RATE_ATTRIBUTION.creditSummary}</p>

        <div className="dr-video-mini-list">
          {PRIMARY_SOURCE_VIDEOS.map((video) => (
            <a
              key={video.bvid}
              className="dr-video-mini-link"
              href={video.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <div className="dr-video-mini-top">
                <span>{video.shortTitle}</span>
                <code>{video.bvid}</code>
              </div>
              <div className="dr-video-mini-sub">
                {video.publishedAt} · {video.noteCode ?? '原视频实测'} ↗
              </div>
            </a>
          ))}
        </div>

        <div className="dr-side-actions">
          <a
            className="dr-side-link-btn"
            href={DROP_RATE_ATTRIBUTION.spaceUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            访问 B 站主页（UID {DROP_RATE_ATTRIBUTION.uid}）↗
          </a>
          <Button size="sm" variant="secondary" className="outline" onClick={onOpenGuide}>
            查看完整口径说明（7 节）
          </Button>
        </div>
      </section>

      <section className="dr-panel dr-panel--compact" aria-label="三大常见误区快检">
        <div className="dr-side-title-row">
          <h3>三大常见误区快检</h3>
        </div>
        <ul className="dr-myth-list">
          {DROP_RATE_PITFALLS.map((pitfall) => (
            <li key={pitfall.id}>
              <strong>
                {pitfall.indexLabel} {pitfall.title}
              </strong>
              {pitfall.detail}
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
});
