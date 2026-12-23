/** @file 单窗设置表单本地草稿联动与保存规整纯函数（编辑零外层重绘，保存时统一校验钳制）。 */
import {
  clientSizeLimits,
  isClient16x9,
  normalizeClientSize16x9,
  widthFromHeight16x9,
} from './window-aspect';
import { isAutomaticWindowTitle } from './window-title';
import type { WindowChange, WindowProfile } from './window-types';

/** 窗口数值草稿字段键。 */
export type GeometryFieldKey = 'width' | 'height' | 'x' | 'y';

/** 窗口几何字段的暂存草稿映射。 */
export type GeometryDrafts = Partial<Record<GeometryFieldKey, string>>;

/** 解析草稿为指定范围的整数，空白或非法值回退原配置。 */
export function parseClampedDraft(
  draft: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (draft === undefined) return fallback;
  const trimmed = draft.trim();
  if (!trimmed) return fallback;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, Math.round(parsed)));
}

/**
 * 更新单窗几何本地草稿，不反弹最小值、不触发外层状态重算；
 * 开启 16:9 且输入值在合法区间内时，温和同步另一边草稿预览。
 */
export function applyGeometryFieldDraft(
  previous: GeometryDrafts,
  key: GeometryFieldKey,
  raw: string,
  fixedRatio: boolean,
): GeometryDrafts {
  const next: GeometryDrafts = { ...previous, [key]: raw };
  if (!fixedRatio || (key !== 'width' && key !== 'height')) return next;
  const trimmed = raw.trim();
  const parsed = Number(trimmed);
  if (!trimmed || !Number.isFinite(parsed)) return next;
  if (
    key === 'width' &&
    parsed >= clientSizeLimits.minRatioWidth &&
    parsed <= clientSizeLimits.maxWidth
  ) {
    next.height = String(normalizeClientSize16x9(parsed).height);
  } else if (
    key === 'height' &&
    parsed >= clientSizeLimits.minHeight &&
    parsed <= clientSizeLimits.maxHeight
  ) {
    next.width = String(widthFromHeight16x9(parsed).width);
  }
  return next;
}

/** 将本地草稿钳制、按需 16:9 规整并提取真实发生变更的提交载荷。 */
export function resolveWindowSettingsCommit(params: {
  readonly profile: WindowProfile;
  readonly drafts: GeometryDrafts;
  readonly titleDraft: string | undefined;
  readonly editedAxis: 'width' | 'height' | null;
  readonly fixedRatio: boolean;
  readonly custom: boolean;
  readonly enforce16x9: boolean;
}): {
  readonly change: WindowChange;
  readonly hasChange: boolean;
  readonly resizedSize?: { readonly width: number; readonly height: number };
} {
  const { profile, drafts, titleDraft, editedAxis, fixedRatio, custom, enforce16x9 } = params;
  const minWidth = fixedRatio ? clientSizeLimits.minRatioWidth : clientSizeLimits.minFreeWidth;
  let width = parseClampedDraft(drafts.width, profile.width, minWidth, clientSizeLimits.maxWidth);
  let height = parseClampedDraft(
    drafts.height,
    profile.height,
    clientSizeLimits.minHeight,
    clientSizeLimits.maxHeight,
  );
  const sizeEdited = drafts.width !== undefined || drafts.height !== undefined;
  if (fixedRatio) {
    if (sizeEdited) {
      const synced =
        editedAxis === 'height' ? widthFromHeight16x9(height) : normalizeClientSize16x9(width);
      width = synced.width;
      height = synced.height;
    } else if (enforce16x9 && !isClient16x9(width, height)) {
      const synced = normalizeClientSize16x9(width);
      width = synced.width;
      height = synced.height;
    }
  }
  const x = custom ? parseClampedDraft(drafts.x, profile.x, -16, 32767) : profile.x;
  const y = custom ? parseClampedDraft(drafts.y, profile.y, 0, 32767) : profile.y;
  const prevTitle = isAutomaticWindowTitle(profile.title) ? '' : profile.title;
  const nextTitle = titleDraft !== undefined ? titleDraft : prevTitle;

  const change: WindowChange = {};
  if (nextTitle !== prevTitle) change.title = nextTitle;
  if (width !== profile.width) change.width = width;
  if (height !== profile.height) change.height = height;
  if (custom && x !== profile.x) change.x = x;
  if (custom && y !== profile.y) change.y = y;

  const sizeChanged = width !== profile.width || height !== profile.height;
  return {
    change,
    hasChange: Object.keys(change).length > 0,
    resizedSize: sizeChanged ? { width, height } : undefined,
  };
}
