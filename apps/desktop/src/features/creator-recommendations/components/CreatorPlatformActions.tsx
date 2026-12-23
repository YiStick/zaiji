/** @file 博主名片底部的彩色平台图标外链条，仅渲染已入驻平台并一键在浏览器打开主页或站内搜索。 */
import { memo } from 'react';
import { PlatformIcon } from '@zaiji/ui';
import {
  CREATOR_PLATFORMS,
  CREATOR_PLATFORM_META,
  buildPlatformSearchUrl,
  getPlatformSearchKeyword,
} from '../model/creator-catalog';
import type { CreatorProfile } from '../model/creator-types';

/** 平台图标外链条的输入参数。 */
interface CreatorPlatformActionsProps {
  /** 当前展示的博主档案。 */
  readonly creator: CreatorProfile;
}

/**
 * 渲染博主已入驻平台的彩色图标外链按钮，点击通过系统浏览器直达主页或站内搜索页。
 * @param props 博主档案数据。
 * @returns 仅包含已入驻平台的紧凑彩色图标外链组。
 */
export const CreatorPlatformActions = memo(function CreatorPlatformActions({
  creator,
}: CreatorPlatformActionsProps) {
  return (
    <div className="cr-plat-actions" aria-label={`${creator.name} 平台入口`}>
      {CREATOR_PLATFORMS.map((platform) => {
        /** meta 提供平台中文名；未入驻平台直接跳过，不在名片底部占位。 */
        const entry = creator.platforms[platform];
        if (!entry) return null;

        const meta = CREATOR_PLATFORM_META[platform];
        const isVerified = entry.status === 'verified';
        /** targetUrl 优先使用已核实主页直链，仅确认昵称时回退为官方公开站内搜索页。 */
        const targetUrl = isVerified
          ? entry.url
          : buildPlatformSearchUrl(platform, getPlatformSearchKeyword(creator, platform));
        const actionLabel = isVerified ? '打开主页' : '站内搜索';
        const linkLabel = `${meta.label} · ${entry.handle}（${actionLabel}）`;
        const statusClass = isVerified
          ? 'cr-plat-icon-link--verified'
          : 'cr-plat-icon-link--search';

        return (
          <a
            key={platform}
            href={targetUrl}
            target="_blank"
            rel="noreferrer"
            className={`cr-plat-icon-link ${statusClass}`}
            title={linkLabel}
            aria-label={linkLabel}
          >
            <PlatformIcon platform={platform} size={20} />
          </a>
        );
      })}
    </div>
  );
});
