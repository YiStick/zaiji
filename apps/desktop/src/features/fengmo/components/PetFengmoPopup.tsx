/** @file 桌崽旁极简透明逢魔查题气泡浮窗：三档真实透明度、跟随桌崽、一体化搜索胶囊与自动收起。 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, IconButton, Input } from '@zaiji/ui';
import { builtinQuestions, searchQuestions, type SearchField } from '../search';
import { PetFengmoResultList } from './PetFengmoResultList';
import { PET_FENGMO_OPACITY_LABELS, usePetFengmoWindow } from './usePetFengmoWindow';
import '../styles/pet-fengmo.css';
import '../styles/pet-fengmo-search.css';
import '../styles/pet-fengmo-results.css';

/** 浮窗单次最多渲染的匹配结果数，确保小窗高频输入流畅不卡顿。 */
const MAX_RESULTS = 20;

/** 悬浮查题组件的测试及外部扩展属性。 */
interface PetFengmoPopupProps {
  /** 可选关闭回调，缺省时在桌面端调用原生 close_pet_fengmo。 */
  readonly onClose?: () => void;
}

/**
 * 渲染适配 300×86~324 动态拟合高度的轻盈透明逢魔气泡 HUD 浮窗。
 * @param props 可选关闭回调。
 * @returns 可拖拽轻盈顶栏、一体化搜索胶囊与按需自适应的结果列表。
 */
export function PetFengmoPopup({ onClose }: PetFengmoPopupProps) {
  /** query/field 驱动离线检索；copiedId/copyError 管理复制反馈；inputRef 响应唤起聚焦。 */
  const [query, setQuery] = useState('');
  const [field, setField] = useState<SearchField>('question');
  const [copiedId, setCopiedId] = useState('');
  const [copyError, setCopyError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  /** 聚焦并全选搜索框，方便二次唤起直接键入新关键词。@returns 无返回值。 */
  const focusSearch = useCallback((): void => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, []);

  useEffect(() => {
    focusSearch();
    return () => clearTimeout(copyTimer.current);
  }, [focusSearch]);

  const trimmed = query.trim();
  const hasQuery = trimmed.length > 0;
  const { popupRef, bodyRef, opacity, followPet, cycleOpacity, toggleFollow, handleClose } =
    usePetFengmoWindow({
      expanded: hasQuery,
      layoutKey: `${field}:${trimmed}:${copyError}`,
      onFocusSearch: focusSearch,
      onClose,
    });

  /** 复制指定条目的答案并显示短暂「已复制」状态。@param id 题目标识。@param text 答案文本。@returns 复制任务。 */
  async function handleCopy(id: string, text: string): Promise<void> {
    clearTimeout(copyTimer.current);
    setCopyError('');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      copyTimer.current = setTimeout(() => setCopiedId(''), 1800);
    } catch {
      setCopiedId('');
      setCopyError('无法写入剪贴板，请直接查看答案。');
    }
  }

  const matches = useMemo(
    () => (hasQuery ? searchQuestions(builtinQuestions, trimmed, field) : []),
    [hasQuery, trimmed, field],
  );
  const visible = matches.slice(0, MAX_RESULTS);
  const countLabel = matches.length > MAX_RESULTS ? `${MAX_RESULTS}+` : `${matches.length}条`;
  const opacityLabel = PET_FENGMO_OPACITY_LABELS[opacity];

  return (
    <div
      ref={popupRef}
      className="pet-fengmo-popup"
      data-opacity={opacity}
      data-expanded={hasQuery ? 'true' : 'false'}
    >
      <header className="pet-fengmo-header" data-tauri-drag-region>
        <div className="pet-fengmo-brand" data-tauri-drag-region>
          <span className="pet-fengmo-dot" aria-hidden="true" data-tauri-drag-region />
          <h1 className="pet-fengmo-title" data-tauri-drag-region>
            逢魔
          </h1>
          {hasQuery && (
            <span
              className="pet-fengmo-count"
              role="status"
              aria-live="polite"
              data-tauri-drag-region
            >
              {countLabel}
            </span>
          )}
        </div>
        <div className="pet-fengmo-header-actions">
          <Button
            size="xs"
            variant="ghost"
            className="pet-fengmo-tool"
            aria-label={`点击切换透明度，当前${opacityLabel}`}
            onClick={cycleOpacity}
          >
            {opacityLabel}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            className={`pet-fengmo-tool${followPet ? ' is-active' : ''}`}
            active={followPet}
            aria-label={followPet ? '跟随桌崽（点击改为固定位置）' : '固定位置（点击恢复跟随桌崽）'}
            onClick={() => void toggleFollow()}
          >
            {followPet ? '跟随' : '已定'}
          </Button>
          <IconButton
            size="xs"
            variant="ghost"
            icon="close"
            className="pet-fengmo-close"
            label="关闭逢魔答题"
            onClick={() => void handleClose()}
          />
        </div>
      </header>

      <div className="pet-fengmo-controls">
        <div className="pet-fengmo-search-bar">
          <div className="pet-fengmo-modes" role="radiogroup" aria-label="检索方式">
            {(
              [
                { value: 'question', label: '问', title: '搜问题' },
                { value: 'answer', label: '答', title: '搜答案' },
              ] as const
            ).map((mode) => (
              <Button
                key={mode.value}
                size="xs"
                variant="ghost"
                role="radio"
                title={mode.title}
                aria-checked={field === mode.value}
                className={`pet-fengmo-mode${field === mode.value ? ' is-active' : ''}`}
                onClick={() => {
                  setField(mode.value);
                  inputRef.current?.focus();
                }}
              >
                {mode.label}
              </Button>
            ))}
          </div>
          <div className="pet-fengmo-input-wrap">
            <Input
              ref={inputRef}
              variant="bare"
              controlSize="sm"
              type="search"
              className="pet-fengmo-input"
              aria-label={field === 'question' ? '问题关键词' : '答案关键词'}
              value={query}
              placeholder={field === 'question' ? '输入问题关键词…' : '输入答案关键词…'}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <IconButton
                size="xs"
                variant="ghost"
                icon="close"
                className="pet-fengmo-clear"
                label="清空关键词"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
              />
            )}
          </div>
        </div>
      </div>

      {copyError && (
        <p className="pet-fengmo-error" role="alert">
          {copyError}
        </p>
      )}

      {hasQuery && (
        <main ref={bodyRef} className="pet-fengmo-body">
          {visible.length === 0 ? (
            <p className="pet-fengmo-empty" role="status">
              未找到匹配题目，可缩短关键词或切换「问 / 答」
            </p>
          ) : (
            <PetFengmoResultList visible={visible} copiedId={copiedId} onCopy={handleCopy} />
          )}
        </main>
      )}
    </div>
  );
}
