/** @file 恢复独立桌宠形象，更换角色时释放旧场景，并在模型缺失时自动关闭桌宠防英文裸错。 */
import { useCallback, useEffect, useRef } from 'react';
import { PetCompanion } from './components/PetCompanion';
import { usePetCharacter } from './hooks/usePetCharacter';
import { usePetRenderPrecision } from './hooks/usePetRenderPrecision';
import { writePetEnabled } from './services/pet-bridge';

/** DesktopPet 的输入与交互契约，各字段保留业务说明。 */
interface DesktopPetProps {
  /** 网页模式使用页面定位，原生模式使用透明窗口。 */
  preview?: boolean;
}

/**
 * 在读取选择后挂载唯一桌宠，避免启动时闪现错误角色或暴露 404 原始报错。
 * @param props 是否展示浏览器页面内预览。
 * @returns 当前选择的桌宠或明确的中文提示。
 */
export function DesktopPet({ preview = false }: DesktopPetProps) {
  /** selection 同步本机形象偏好；renderPrecision 实时同步三档渲染精度；closed 防重复关闭。 */
  const selection = usePetCharacter();
  const renderPrecision = usePetRenderPrecision();
  const closed = useRef(false);

  /** 安全关闭桌宠窗口，吞掉关闭过程中的并发异常。@returns 无返回值。 */
  const closeSafely = useCallback((): void => {
    if (closed.current) return;
    closed.current = true;
    void writePetEnabled(false).catch(() => {});
  }, []);

  useEffect(() => {
    if (selection.ready && (!selection.hasCharacter || !selection.character) && !selection.error) {
      closeSafely();
    }
  }, [closeSafely, selection.character, selection.error, selection.hasCharacter, selection.ready]);

  if (!selection.ready) return null;
  if (!selection.hasCharacter || !selection.character) {
    return (
      <aside className={`desktop-pet ${preview ? 'pet-preview' : ''}`}>
        <p className="pet-error" role="alert">
          {selection.error || '当前桌崽模型数据缺失，已自动关闭桌崽，请前往「桌崽」页重新下载。'}
        </p>
      </aside>
    );
  }
  return (
    <PetCompanion
      key={selection.character.id}
      character={selection.character}
      preview={preview}
      renderPrecision={renderPrecision.precision}
      onSelectCharacter={selection.select}
      onMissingModel={closeSafely}
      isSwitching={selection.busy}
      switchError={selection.error}
    />
  );
}
