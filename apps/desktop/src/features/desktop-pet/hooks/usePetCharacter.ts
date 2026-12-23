/** @file 恢复桌宠形象、处理选择失败，并同步跨窗口更新；支持动态标识与未选中空态。 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getPetCharacter,
  pickPreferredPetModelId,
  type PetCharacter,
  type PetCharacterId,
  type PetModelManifestItem,
} from '../model/pet-catalog';
import {
  readPetCharacter,
  watchPetCharacter,
  writePetCharacter,
} from '../services/pet-character-bridge';

/**
 * 管理桌宠当前启用形象；关闭桌宠或尚未下载模型时允许处于未选中空态，并在缺省时优先推荐不知火 · 蝶步韶华。
 * @param manifestMap 可选远程清单索引，用于为动态扩展角色补充最新展示元数据。
 * @param installedIds 可选已安装模型标识列表，用于计算默认推荐形象（优先 `shiranui`）。
 * @returns 形象标识、推荐默认形象、完整角色配置、就绪状态与保存方法。
 */
export function usePetCharacter(
  manifestMap?: Readonly<Record<string, PetModelManifestItem>>,
  installedIds?: readonly string[],
) {
  /** id 为 undefined 表示恢复中，null 表示尚未选中任何模型，字符串为当前激活标识。 */
  const [id, setId] = useState<PetCharacterId | null | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** changing 对异步保存立即加锁，避免同一帧内重复操作。 */
  const changing = useRef(false);
  /** revision 记录已接收的形象事件，较旧的读取或保存响应不能覆盖新事件。 */
  const revision = useRef(0);

  useEffect(() => {
    /** active 隔离卸载后的回调；restoringAt 记录启动时的事件版本。 */
    let active = true;
    const restoringAt = revision.current;
    let unsubscribe: (() => void) | undefined;
    void watchPetCharacter((value) => {
      if (!active) return;
      revision.current++;
      setId(value);
      setError('');
    })
      .then(async (stop) => {
        if (!active) {
          stop();
          return;
        }
        unsubscribe = stop;
        /** saved 是监听建立后读取的本机偏好，0 随包首次启动时允许为 null。 */
        const saved = await readPetCharacter();
        if (active && revision.current === restoringAt) setId(saved);
      })
      .catch((reason) => {
        if (active && revision.current === restoringAt) {
          setId(null);
          setError(`形象恢复失败：${String(reason)}`);
        }
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  /** 保存成功后应用选择；传入 null 可清空当前激活形象。@param next 用户选择。@returns 切换任务。 */
  async function select(next: PetCharacterId | null): Promise<void> {
    if (!ready || changing.current || (next === id && !error)) return;
    /** savingAt 用于判断等待期间另一个窗口是否已广播了选择。 */
    const savingAt = revision.current;
    changing.current = true;
    setBusy(true);
    setError('');
    try {
      const saved = await writePetCharacter(next);
      if (revision.current === savingAt) setId(saved);
    } catch (reason) {
      setError(`形象切换失败：${String(reason)}`);
    } finally {
      changing.current = false;
      setBusy(false);
    }
  }

  /** 当前激活角色对应的完整渲染配置，未选中时为 null。 */
  const character: PetCharacter | null = useMemo(
    () => (id ? getPetCharacter(id, manifestMap?.[id]) : null),
    [id, manifestMap],
  );

  /** 未保存显式选择时的默认推荐形象（优先不知火 · 蝶步韶华，否则首个已安装模型）。 */
  const preferredId = useMemo(
    () => (installedIds ? pickPreferredPetModelId(installedIds) : null),
    [installedIds],
  );

  return {
    id: id ?? null,
    preferredId,
    character,
    hasCharacter: Boolean(id),
    ready,
    busy,
    error,
    select,
  };
}
