/** @file 四大创作者平台（B站/抖音/小红书/微博）全彩品牌矢量图标组件。 */
import {
  UI_ICON_SIZE_PX,
  type CreatorPlatformId,
  type UiIconSize,
} from "./types.ts";

/** 四大创作者平台元数据列表。 */
export const CREATOR_PLATFORMS: readonly {
  readonly id: CreatorPlatformId;
  readonly name: string;
}[] = [
  { id: "bilibili", name: "B站" },
  { id: "douyin", name: "抖音" },
  { id: "xiaohongshu", name: "小红书" },
  { id: "weibo", name: "微博" },
] as const;

/** 抖音音符共用基准路径。 */
const DOUYIN_NOTE_PATH =
  "M13.5 5.8v9a3.1 3.1 0 1 1-2.45-3.03M13.5 5.8c.55 2.05 2.05 3.3 4.1 3.55";

/** 创作者平台全彩图标属性。 */
export interface PlatformIconProps {
  /** 平台标识。 */
  readonly platform: CreatorPlatformId;
  /** 标准尺寸档位或像素值，默认 'sm' (16px)。 */
  readonly size?: UiIconSize | number;
  /** 独立作为无文字图标链接时提供的可读标签；省略则设为装饰图标。 */
  readonly label?: string;
  /** 附加 CSS 类名。 */
  readonly className?: string;
}

/**
 * 渲染独立品牌原色的创作者平台矢量彩标（vault 暗色下自动为抖音深底叠加柔光护晕）。
 * @param props 平台类型、尺寸与无障碍说明。
 * @returns 全彩品牌 SVG 元素。
 */
export function PlatformIcon({
  platform,
  size = "sm",
  label,
  className,
}: PlatformIconProps) {
  const px = typeof size === "number" ? size : UI_ICON_SIZE_PX[size];
  const a11yProps = label
    ? ({ role: "img", "aria-label": label } as const)
    : ({ "aria-hidden": true } as const);

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      focusable="false"
      data-platform={platform}
      className={className ? `z-platform-icon ${className}` : "z-platform-icon"}
      style={{ flexShrink: 0 }}
      {...a11yProps}
    >
      {platform === "bilibili" && (
        <>
          <path
            d="M7.4 3.2L10.2 6M16.6 3.2L13.8 6"
            stroke="#FB7299"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <rect
            x="2.2"
            y="5.8"
            width="19.6"
            height="15"
            rx="4.4"
            fill="#FB7299"
          />
          <rect
            x="4.6"
            y="8.3"
            width="14.8"
            height="10"
            rx="2.4"
            fill="#FFFFFF"
          />
          <rect
            x="7.8"
            y="11"
            width="2.2"
            height="3.7"
            rx="1.1"
            fill="#FB7299"
          />
          <rect
            x="14"
            y="11"
            width="2.2"
            height="3.7"
            rx="1.1"
            fill="#FB7299"
          />
          <path
            d="M10.4 15.7c.7.65 2.5.65 3.2 0"
            stroke="#FB7299"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </>
      )}

      {platform === "douyin" && (
        <>
          <rect
            x="1.5"
            y="1.5"
            width="21"
            height="21"
            rx="5.5"
            fill="#161823"
          />
          <path
            d={DOUYIN_NOTE_PATH}
            transform="translate(-0.85 -0.65)"
            stroke="#25F4EE"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={DOUYIN_NOTE_PATH}
            transform="translate(0.85 0.65)"
            stroke="#FE2C55"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={DOUYIN_NOTE_PATH}
            stroke="#FFFFFF"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}

      {platform === "xiaohongshu" && (
        <>
          <rect
            x="1.5"
            y="1.5"
            width="21"
            height="21"
            rx="5.5"
            fill="#FF2442"
          />
          <g
            stroke="#FFFFFF"
            strokeWidth="1.35"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          >
            <path d="M5.9 8.4v7l-.9-.8M4.2 10.8l-.6 2.7M7.6 10.8l.6 2.7" />
            <path d="M10.8 8.6l-1.1 2.2h1.3l-1.2 2.4h1.4M9.5 15.1l1.9-.7" />
            <path d="M12.2 9.4h2.4M13.4 9.4v5.5M11.9 14.9h2.9" />
            <path d="M16.2 9.5h3l-.4 2M15.8 11.7h4.3l-.4 2.9c-.1.5-.5.8-1 .6M17.8 8.4v7.3M19.5 8.6l.8.8" />
          </g>
        </>
      )}

      {platform === "weibo" && (
        <>
          <path
            d="M10.1 20.6c-4.7 0-8.1-2.3-8.1-5.4 0-1.9 1.2-4 3.3-5.8 2.2-1.9 4.5-2.7 5.5-2.2.6.3.5 1.1.2 1.8-.1.3.1.5.4.4 1.3-.5 2.7-.5 3.6.2.8.6.8 1.5.5 2.1-.1.2.1.4.3.5 1.3.4 2.2 1.4 2.2 2.7 0 3.2-3.5 5.7-7.9 5.7z"
            fill="#E6162D"
          />
          <ellipse cx="9.8" cy="15.1" rx="5.1" ry="3.6" fill="#FFFFFF" />
          <circle cx="9.2" cy="15.3" r="2.55" fill="#1F2329" />
          <circle cx="8.2" cy="14.3" r="0.95" fill="#FFFFFF" />
          <circle cx="10.1" cy="16.1" r="0.45" fill="#FFFFFF" />
          <path
            d="M15.6 5.2a6.4 6.4 0 0 1 5.6 5.8"
            stroke="#FF8200"
            strokeWidth="1.95"
            strokeLinecap="round"
          />
          <path
            d="M15.5 8.5a3.3 3.3 0 0 1 2.8 3"
            stroke="#FF8200"
            strokeWidth="1.95"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  );
}
