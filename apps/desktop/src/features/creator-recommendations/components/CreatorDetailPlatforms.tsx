/** @file 详情弹框内的四大平台核验明细卡列表，区分已核实直链、仅昵称兜底与待补充状态。 */
import { memo } from 'react';
import { Badge, Button, PlatformIcon } from '@zaiji/ui';
import {
  CREATOR_PLATFORMS,
  CREATOR_PLATFORM_META,
  buildPlatformSearchUrl,
  getPlatformSearchKeyword,
} from '../model/creator-catalog';
import type { CreatorProfile } from '../model/creator-types';

/** 四平台核验明细组件的入参。 */
interface CreatorDetailPlatformsProps {
  /** 当前展示详情的博主档案。 */
  readonly creator: CreatorProfile;
  /** 复制主页链接或平台昵称的回调。 */
  readonly onCopy: (text: string, successMessage: string) => void;
}

/**
 * 渲染博主在 B站、抖音、小红书与微博四平台的核验状态卡片网格。
 * @param props 博主档案与复制提示回调。
 * @returns 四平台核验明细列表区块。
 */
export const CreatorDetailPlatforms = memo(function CreatorDetailPlatforms({
  creator,
  onCopy,
}: CreatorDetailPlatformsProps) {
  return (
    <section className="cr-detail-section">
      <h3>四大平台核验明细</h3>
      <div className="cr-detail-platforms">
        {CREATOR_PLATFORMS.map((platform) => {
          /** meta 提供平台名称；entry 决定直链卡、昵称检索卡或待补充卡。 */
          const meta = CREATOR_PLATFORM_META[platform];
          const entry = creator.platforms[platform];

          if (!entry) {
            return (
              <div key={platform} className="cr-detail-plat-card cr-detail-plat-card--pending">
                <div className="cr-detail-plat-head">
                  <span className="cr-detail-plat-name">
                    <PlatformIcon platform={platform} size={18} className="cr-plat-svg--muted" />
                    {meta.label}
                  </span>
                  <Badge tone="neutral">待补充</Badge>
                </div>
                <p className="cr-detail-plat-note">暂未确认该平台稳定公开主页。</p>
              </div>
            );
          }

          if (entry.status === 'verified') {
            return (
              <div key={platform} className="cr-detail-plat-card">
                <div className="cr-detail-plat-head">
                  <span className="cr-detail-plat-name">
                    <PlatformIcon platform={platform} size={18} />
                    {meta.label}
                  </span>
                  <Badge tone="success">已核实直链</Badge>
                </div>
                <p className="cr-detail-plat-handle">账号昵称：{entry.handle}</p>
                {entry.note && <p className="cr-detail-plat-note">{entry.note}</p>}
                <div className="cr-detail-plat-ops">
                  <a
                    href={entry.url}
                    target="_blank"
                    rel="noreferrer"
                    className="primary cr-link-btn"
                  >
                    直达{meta.shortLabel}主页 ↗
                  </a>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onCopy(entry.url, `已复制${meta.label}主页链接`)}
                  >
                    复制链接
                  </Button>
                </div>
              </div>
            );
          }

          /** keyword 与 searchUrl 基于已核对昵称生成对应平台官方搜索入口。 */
          const keyword = getPlatformSearchKeyword(creator, platform);
          const searchUrl = buildPlatformSearchUrl(platform, keyword);
          return (
            <div key={platform} className="cr-detail-plat-card">
              <div className="cr-detail-plat-head">
                <span className="cr-detail-plat-name">
                  <PlatformIcon platform={platform} size={18} />
                  {meta.label}
                </span>
                <Badge tone="warning">仅确认昵称</Badge>
              </div>
              <p className="cr-detail-plat-handle">检索昵称：{entry.handle}</p>
              {entry.note && <p className="cr-detail-plat-note">{entry.note}</p>}
              <div className="cr-detail-plat-ops">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onCopy(keyword, `已复制${meta.label}昵称「${keyword}」`)}
                >
                  复制昵称
                </Button>
                <a
                  href={searchUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="outline cr-link-btn"
                >
                  去{meta.shortLabel}站内搜索 ↗
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
});
