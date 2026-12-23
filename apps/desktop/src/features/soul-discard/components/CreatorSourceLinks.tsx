/** @file 用彩色平台图标和文字展示作者原文，复用于近半年博主方案码卡片。 */
import { PlatformIcon } from '@zaiji/ui';
import { creatorSources } from '../model/creator-sources';
import type { CreatorScheme } from '../model/discard-types';

/** 当前方案的原文入口。 */
interface CreatorSourceLinksProps {
  /** entry 决定具体作者、版本及可验证的平台地址。 */
  readonly entry: CreatorScheme;
}

/** 展示彩色平台图标与原文跳转链接。@param props 对应方案。@returns 浏览器打开的已核对来源。 */
export function CreatorSourceLinks({ entry }: CreatorSourceLinksProps) {
  return (
    <div className="discard-source-links">
      {creatorSources(entry).map((source) => (
        <a
          key={source.url}
          className={`discard-source-link discard-source-link--${source.platform}`}
          href={source.url}
          target="_blank"
          rel="noreferrer"
          aria-label={`${entry.author}${entry.version}${source.label}`}
        >
          <PlatformIcon platform={source.platform} size={18} />
          <span>{source.label}</span>
        </a>
      ))}
    </div>
  );
}
