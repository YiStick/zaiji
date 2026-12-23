/** @file 卡片与详情共用作者署名，原作者和整理者分开显示，支持安全外部链接点击直达。 */

/** 作者署名字段与可选公开外链，不补造空缺作者。 */
interface RecommendationCreditsProps {
  /** 原作者缺失时明确显示未注明。 */
  readonly originalAuthor: string | null;
  /** 原作者视频或主页公开链接，仅接受 http/https 协议。 */
  readonly authorUrl?: string | null;
  /** 资料整理者单独注明，不替代作者。 */
  readonly curator: string | null;
  /** 资料整理者主页或合集公开链接，仅接受 http/https 协议。 */
  readonly curatorUrl?: string | null;
}

/** 校验链接是否为安全公开 HTTP(S) 外链。@param url 原始链接文本。@returns 合法链接或 null。 */
function normalizeExternalUrl(url: string | null | undefined): string | null {
  const trimmed = url?.trim();
  if (!trimmed) return null;
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

/**
 * 显示原作者与整理者署名；含公开链接时渲染为可点击外部链接。
 * @param props 原作者、整理者及各自可选外链。
 * @returns 能在窄卡片换行的署名栏。
 */
export function RecommendationCredits({
  originalAuthor,
  authorUrl,
  curator,
  curatorUrl,
}: RecommendationCreditsProps) {
  /** authorText 缺失时显式展示未注明；safeAuthorUrl 与 safeCuratorUrl 校验协议安全。 */
  const authorText = originalAuthor?.trim() || '未注明';
  const safeAuthorUrl = originalAuthor?.trim() ? normalizeExternalUrl(authorUrl) : null;
  const curatorText = curator?.trim() || null;
  const safeCuratorUrl = curatorText ? normalizeExternalUrl(curatorUrl) : null;

  return (
    <p className="recommendation-credits">
      <span>
        原作者：
        {safeAuthorUrl ? (
          <a
            href={safeAuthorUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="recommendation-credit-link"
            title={`打开原作者 ${authorText} 的原阵容视频或主页`}
          >
            {authorText}
            <span className="recommendation-credit-arrow" aria-hidden="true">
              ↗
            </span>
          </a>
        ) : (
          authorText
        )}
      </span>
      {curatorText && (
        <span>
          整理：
          {safeCuratorUrl ? (
            <a
              href={safeCuratorUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="recommendation-credit-link"
              title={`打开整理者 ${curatorText} 的主页或合集`}
            >
              {curatorText}
              <span className="recommendation-credit-arrow" aria-hidden="true">
                ↗
              </span>
            </a>
          ) : (
            curatorText
          )}
        </span>
      )}
    </p>
  );
}
