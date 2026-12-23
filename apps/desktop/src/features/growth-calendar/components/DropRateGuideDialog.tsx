/** @file 完整口径说明弹窗，复用 @zaiji/ui Dialog 展示 7 节说明、核验视频出处与免责声明。 */
import { memo } from 'react';
import { Dialog } from '@zaiji/ui';
import {
  DROP_RATE_ATTRIBUTION,
  DROP_RATE_GUIDE_SECTIONS,
  DROP_RATE_SOURCE_VIDEOS,
} from '../data/soul-drop-guide';
import '../styles/drop-rate-guide.css';

/** 模块级预分组的 2026/2024 两支核心主参考视频。 */
const PRIMARY_SOURCE_VIDEOS = DROP_RATE_SOURCE_VIDEOS.filter((video) => video.isPrimary);

/** 模块级预分组的 5 支延伸复核视频。 */
const EXTRA_SOURCE_VIDEOS = DROP_RATE_SOURCE_VIDEOS.filter((video) => !video.isPrimary);

/** 口径说明弹窗的输入属性。 */
interface DropRateGuideDialogProps {
  /** 关闭弹窗并交由父级卸载。 */
  readonly onClose: () => void;
}

/** 展示 7 节御魂刷取口径说明与实测视频出处。@param props 关闭回调。@returns 宽幅详情弹窗。 */
export const DropRateGuideDialog = memo(function DropRateGuideDialog({
  onClose,
}: DropRateGuideDialogProps) {
  return (
    <Dialog
      open
      title="御魂刷取推荐说明"
      closeLabel="关闭"
      onClose={onClose}
      size="xl"
      className="dr-guide-dialog"
    >
      <div className="dr-guide-body">
        <p className="dr-guide-lead">{DROP_RATE_ATTRIBUTION.guideLead}</p>

        {DROP_RATE_GUIDE_SECTIONS.map((section) => (
          <section key={section.id} className="dr-guide-section">
            <h3>
              <span className="dr-guide-section-num">{section.number}</span>
              <span>{section.title}</span>
            </h3>
            {section.paragraphs.map((paragraph, index) => (
              <p key={`${section.id}-${index}`}>{paragraph}</p>
            ))}
          </section>
        ))}

        <div className="dr-guide-sources">
          <div className="dr-guide-sources-head">
            <h3>数据来源与核验视频原链</h3>
            <a
              className="dr-side-link-btn"
              href={DROP_RATE_ATTRIBUTION.spaceUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {DROP_RATE_ATTRIBUTION.creatorName} B 站主页（UID {DROP_RATE_ATTRIBUTION.uid}）↗
            </a>
          </div>

          {PRIMARY_SOURCE_VIDEOS.map((video) => (
            <a
              key={video.bvid}
              className="dr-source-video-card"
              href={video.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <div className="dr-source-video-title">{video.title} ↗</div>
              <div className="dr-source-video-meta">
                {video.bvid} · {video.publishedAt} · {video.summary}
              </div>
            </a>
          ))}

          <details className="dr-extra-videos">
            <summary>
              展开查看 {EXTRA_SOURCE_VIDEOS.length} 支延伸复核视频（2024–2025 专项实测）
            </summary>
            <ul className="dr-extra-videos-list">
              {EXTRA_SOURCE_VIDEOS.map((video) => (
                <li key={video.bvid}>
                  <a href={video.url} target="_blank" rel="noopener noreferrer">
                    {video.bvid}
                  </a>
                  （{video.publishedAt}）：{video.summary}
                </li>
              ))}
            </ul>
          </details>

          <p className="dr-guide-disclaimer">{DROP_RATE_ATTRIBUTION.footnote}</p>
        </div>
      </div>
    </Dialog>
  );
});
