/** @file 游戏资产图片解耦提供器：支持宿主注入自定义图片渲染器或 URL 解析函数，严守单向依赖。 */
import {
  createContext,
  useContext,
  useMemo,
  type ComponentType,
  type ImgHTMLAttributes,
  type ReactNode,
} from "react";
import { resolveGameAssetUrl } from "../catalog/domain-metadata.ts";

/** 游戏资产图片组件属性（兼容原生 img 属性，并支持可选资产类别目录名）。 */
export interface GameAssetImgProps extends ImgHTMLAttributes<HTMLImageElement> {
  /** 可选资产类别目录名（如 shikigami / realm-cards），在默认模式下拼装逻辑 URL。 */
  readonly family?: string;
}

/** 宿主通过 Context 注入的图片渲染配置。 */
export interface GameAssetImageConfig {
  /** 可选自定义图片渲染组件（如宿主 apps/desktop 注入 AssetImage）。 */
  readonly ImageComponent?: ComponentType<ImgHTMLAttributes<HTMLImageElement>>;
  /** 可选逻辑图片地址解析函数（用于将逻辑路径映射为本地或发布态地址）。 */
  readonly resolveSrc?: (src: string) => string;
}

/** GameAssetImageProvider 组件属性。 */
export interface GameAssetImageProviderProps extends GameAssetImageConfig {
  /** 子节点树。 */
  readonly children: ReactNode;
}

const DEFAULT_CONFIG: GameAssetImageConfig = {};

const GameAssetImageContext =
  createContext<GameAssetImageConfig>(DEFAULT_CONFIG);

/**
 * 读取当前子树生效的游戏资产图片渲染配置。
 * @returns 宿主注入的自定义图片组件与地址解析函数；未挂载 Provider 时返回空配置。
 */
export function useGameAssetImage(): GameAssetImageConfig {
  return useContext(GameAssetImageContext);
}

/**
 * 挂载游戏资产图片渲染解耦提供器，使底层组件无需反向依赖宿主实现。
 * @param props 自定义图片组件、地址解析器及子树。
 * @returns Context Provider 节点。
 */
export function GameAssetImageProvider({
  ImageComponent,
  resolveSrc,
  children,
}: GameAssetImageProviderProps) {
  const value = useMemo<GameAssetImageConfig>(
    () => ({ ImageComponent, resolveSrc }),
    [ImageComponent, resolveSrc],
  );
  return (
    <GameAssetImageContext.Provider value={value}>
      {children}
    </GameAssetImageContext.Provider>
  );
}

/**
 * 解析逻辑图片路径：若提供 family 且 src 非绝对/协议路径，先拼装逻辑路径，再经可选 resolveSrc 转换。
 * @param src 原始图片路径或文件名。
 * @param family 可选资产类别目录名。
 * @param resolveSrc 可选地址解析函数。
 * @returns 最终图片地址或 undefined。
 */
function computeResolvedSrc(
  src: string | undefined,
  family: string | undefined,
  resolveSrc: ((raw: string) => string) | undefined,
): string | undefined {
  if (src === undefined) return undefined;
  const normalized =
    family && !src.startsWith("/") && !/^[a-z]+:/i.test(src)
      ? resolveGameAssetUrl(family, src)
      : src;
  return resolveSrc ? resolveSrc(normalized) : normalized;
}

/**
 * 渲染游戏资产图片：优先使用宿主注入的 ImageComponent，否则回退原生 img 与 resolveGameAssetUrl。
 * @param props 原生 img 属性与可选资产类别 family。
 * @returns 图片渲染节点。
 */
export function GameAssetImg({ src, family, ...rest }: GameAssetImgProps) {
  const { ImageComponent, resolveSrc } = useGameAssetImage();
  const finalSrc = computeResolvedSrc(src, family, resolveSrc);
  if (ImageComponent) {
    return <ImageComponent {...rest} src={finalSrc} />;
  }
  return <img {...rest} src={finalSrc} />;
}
