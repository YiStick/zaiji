/** @file 三维桌宠共用交互：动作循环、原创回应、右键菜单、桌面拖拽与模型缺失自动关闭。 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { Button } from '@zaiji/ui';
import '../desktop-pet.css';
import { usePetDrag } from '../hooks/usePetDrag';
import { usePetPresetActionGuard } from '../hooks/usePetPresetActionGuard';
import type { PetCharacter, PetCharacterId } from '../model/pet-catalog';
import {
  DEFAULT_PET_RENDER_PRECISION,
  type PetRenderPrecision,
} from '../model/pet-render-precision';
import { isMissingPetModelError, writePetEnabled } from '../services/pet-bridge';
import {
  runPetMenuAction,
  type PetMenuAction,
  type PetPresetAction,
} from '../services/pet-menu-actions';
import { PetContextMenu } from './PetContextMenu';
import { PetModel } from './PetModel';

/** 模型文件 404/缺失时展示给用户的友好中文文案。 */
const MISSING_MODEL_MESSAGE = '当前桌崽模型数据缺失，已自动关闭桌崽，请前往「桌崽」页重新下载。';

/** PetCompanion 的输入与交互契约，各字段保留业务说明。 */
interface PetCompanionProps {
  /** true 时使用浏览器内部定位，不调用原生拖动。 */
  preview?: boolean;
  /** 已验证的角色资料；更换形象时由父组件重新挂载。 */
  character: PetCharacter;
  /** 保存菜单选择，由共享形象状态处理完成与失败。 */
  onSelectCharacter: (character: PetCharacterId) => Promise<void>;
  /** 可选：模型 404 缺失时的自动关闭回调。 */
  onMissingModel?: () => void;
  /** 正在保存形象时暂缓下一次选择。 */
  isSwitching?: boolean;
  /** 本次形象保存的失败原因，保留旧模型供用户重试。 */
  switchError?: string;
  /** 三档渲染精度，变更时由 PetModel 热切换生效。 */
  renderPrecision?: PetRenderPrecision;
}

/** 渲染桌宠；预览使用页面内定位，客户端使用独立无边框窗口。@param props 展示与回调契约。@returns 桌宠浮层。 */
export function PetCompanion({
  preview = false,
  character: appearance,
  onSelectCharacter,
  onMissingModel,
  isSwitching = false,
  switchError,
  renderPrecision = DEFAULT_PET_RENDER_PRECISION,
}: PetCompanionProps) {
  const [message, setMessage] = useState('我来了。按住我，就能带我换个位置。');
  const [reaction, setReaction] = useState(0);
  const [error, setError] = useState('');
  const [modelReady, setModelReady] = useState(false);
  const handleReady = useCallback(() => setModelReady(true), []);
  const [menu, setMenu] = useState<{ x: number; y: number } | undefined>(undefined);
  const character = useRef<HTMLButtonElement>(null);
  const closingMissing = useRef(false);
  const closeMenu = useCallback(() => {
    setMenu(undefined);
    character.current?.focus();
  }, []);
  const drag = usePetDrag(setError);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const replyIndex = useRef(0);

  /** 模型加载报错处理：命中 404/缺失时转为友好中文并自动关闭桌宠。@param reason 原始报错。@returns 无返回值。 */
  const handleModelError = useCallback(
    (reason: string): void => {
      if (isMissingPetModelError(reason)) {
        setError(MISSING_MODEL_MESSAGE);
        if (!closingMissing.current) {
          closingMissing.current = true;
          if (onMissingModel) onMissingModel();
          else void writePetEnabled(false).catch(() => {});
        }
        return;
      }
      setError(reason);
    },
    [onMissingModel],
  );

  useEffect(() => {
    if (!preview) document.title = `崽记 · ${appearance.hero} · ${appearance.skin}`;
  }, [appearance.hero, appearance.skin, preview]);

  useEffect(() => {
    if (!modelReady) return;
    timeout.current = setTimeout(() => setMessage(''), 6000);
    return () => clearTimeout(timeout.current);
  }, [modelReady]);

  /** 更新气泡并在几秒后收起。@param text 需要展示的短句。@returns 无返回值。 */
  const speak = useCallback((text: string): void => {
    clearTimeout(timeout.current);
    setMessage(text);
    timeout.current = setTimeout(() => setMessage(''), 4500);
  }, []);
  const presetGuard = usePetPresetActionGuard(speak, setError);

  /** 点击角色时播放触摸动作并显示一句回应。@returns 无返回值。 */
  function interact(): void {
    setReaction((value) => value + 1);
    speak(appearance.replies[replyIndex.current++ % appearance.replies.length]);
  }

  /** 执行菜单动作并显示真实失败原因。@param action 用户选择。@returns 操作任务。 */
  async function selectMenu(action: PetMenuAction): Promise<void> {
    closeMenu();
    try {
      await runPetMenuAction(action);
    } catch (reason) {
      setError(`操作失败：${String(reason)}`);
    }
  }

  /** 静默委托主窗口执行多开方案启停。@param action 动作。@param presetId 方案标识。@returns 任务。 */
  function selectPresetAction(action: PetPresetAction, presetId: string): void {
    closeMenu();
    void presetGuard.trigger(action, presetId);
  }

  /** 关闭菜单后保存形象。@param next 目录中的选择。@returns 无返回值。 */
  function selectCharacter(next: PetCharacterId): void {
    closeMenu();
    void onSelectCharacter(next);
  }

  /** 记录菜单视口锚点，由扇形菜单按视口边缘避障自动展开。@param event 右键事件。@returns 无返回值。 */
  function openMenu(event: MouseEvent<HTMLElement>): void {
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    const fromPointer = event.clientX !== 0 || event.clientY !== 0;
    setMenu({
      x: fromPointer ? event.clientX : bounds.left + bounds.width / 2,
      y: fromPointer ? event.clientY : bounds.top + bounds.height / 2,
    });
  }

  /** 通过系统菜单键或 Shift+F10 打开扇形菜单。@param event 角色的键盘事件。@returns 无返回值。 */
  function openMenuFromKeyboard(event: KeyboardEvent<HTMLButtonElement>): void {
    if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return;
    event.preventDefault();
    const bounds = event.currentTarget.parentElement?.getBoundingClientRect();
    if (bounds) setMenu({ x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 });
  }

  const speech = isSwitching ? '正在切换形象…' : message;
  const failure = switchError || error;

  return (
    <aside
      className={`desktop-pet ${preview ? 'pet-preview' : ''} ${drag.dragging ? 'pet-dragging' : ''}`}
      style={
        preview ? { transform: `translate(${drag.offset.x}px, ${drag.offset.y}px)` } : undefined
      }
      aria-label={`${appearance.hero}桌宠`}
      onContextMenu={openMenu}
    >
      {modelReady && speech && (
        <div className="pet-speech" role="status">
          {speech}
        </div>
      )}
      <Button
        ref={character}
        variant="ghost"
        className="pet-character"
        aria-label={`和${appearance.hero}互动`}
        aria-haspopup="menu"
        aria-expanded={Boolean(menu)}
        aria-keyshortcuts="Shift+F10"
        title="轻点互动，按住拖动，右键或 Shift+F10 打开菜单"
        {...drag.handlers}
        onKeyDown={openMenuFromKeyboard}
        onClick={(event) => {
          if (event.detail === 0 || drag.allowClick()) interact();
        }}
      >
        <PetModel
          paused={drag.dragging}
          reaction={reaction}
          reportError={handleModelError}
          character={appearance}
          renderPrecision={renderPrecision}
          onReady={handleReady}
        />
      </Button>
      {modelReady && <div className="pet-shadow" aria-hidden="true" />}
      {menu && (
        <PetContextMenu
          {...menu}
          character={appearance.id}
          isSwitching={isSwitching}
          pendingPresetAction={presetGuard.pendingAction}
          onClose={closeMenu}
          onSelectAction={(action) => void selectMenu(action)}
          onSelectPresetAction={selectPresetAction}
          onSelectCharacter={selectCharacter}
        />
      )}
      {failure && (
        <p className="pet-error" role="alert">
          {failure}
        </p>
      )}
    </aside>
  );
}
