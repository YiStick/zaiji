/** @file 以宽幅弹框展示游戏方案自上而下执行时的逆序抢料冲突，支持点击直达对应方案。 */
import { Badge, Button, Dialog } from '@zaiji/ui';
import type { GameSynthesisScheme } from '../model/game-synthesis-code';
import type { GameSchemeOrderConflict } from '../model/game-synthesis-optimization';
import { SYNTHESIS_POOL_LABELS } from './game-synthesis-labels';

/** 顺序冲突弹框的数据与交互回调。 */
interface GameSynthesisOrderConflictsDialogProps {
  /** 检测到的逆序抢料冲突列表。 */
  readonly conflicts: readonly GameSchemeOrderConflict[];
  /** 原游戏方案清单，用于展示冲突双方的方案名称。 */
  readonly schemes?: readonly GameSynthesisScheme[];
  /** 定位到对应序号的原方案。 */
  readonly onSelect: (index: number) => void;
  /** 关闭顺序冲突弹框。 */
  readonly onClose: () => void;
}

/** 读取指定索引的方案名称。@param index 原方案零起始索引。@param schemes 原方案清单。@returns 方案名称或兜底文案。 */
function resolveSchemeName(index: number, schemes?: readonly GameSynthesisScheme[]): string {
  const scheme = schemes?.[index];
  if (!scheme) return '';
  return scheme.name || '未命名方案';
}

/** 以弹框列表展示逆序抢料冲突。@param props 冲突列表、原方案清单及跳转回调。@returns 宽幅详情弹框。 */
export function GameSynthesisOrderConflictsDialog({
  conflicts,
  schemes,
  onSelect,
  onClose,
}: GameSynthesisOrderConflictsDialogProps) {
  /** 跳转定位原方案并自动关闭弹框。@param index 原方案零起始索引。@returns 无返回值。 */
  function handleSelect(index: number): void {
    onSelect(index);
    onClose();
  }

  return (
    <Dialog
      open
      title="方案顺序冲突"
      size="xl"
      closeLabel="关闭"
      onClose={onClose}
      className="synthesis-conflicts-dialog"
    >
      <div className="synthesis-missing-summary">
        <p className="synthesis-missing-summary-text">
          {conflicts.length > 0
            ? '游戏内结界卡方案按列表自上而下依次消耗材料，建议按以下提示调整先后顺序。'
            : '当前游戏方案顺序正常，未检测到逆序抢料冲突。'}
        </p>
        {conflicts.length > 0 && (
          <span className="synthesis-total">
            共 <strong>{conflicts.length}</strong> 处
          </span>
        )}
      </div>

      {conflicts.length > 0 && (
        <ol className="synthesis-conflicts-list" aria-label="方案顺序冲突清单">
          {conflicts.map((conflict) => {
            /** earlierName 与 laterName 帮助玩家迅速辨认需要调换顺序的两条方案。 */
            const earlierName = resolveSchemeName(conflict.earlierIndex, schemes);
            const laterName = resolveSchemeName(conflict.laterIndex, schemes);
            const sharedStarsText = conflict.sharedStars.map((star) => `${star} 星`).join('、');
            return (
              <li
                key={`${conflict.earlierIndex}-${conflict.laterIndex}-${conflict.pool}`}
                className="synthesis-conflict-card"
              >
                <div className="synthesis-conflict-main">
                  <div className="synthesis-conflict-head">
                    <Badge tone="warning">
                      {SYNTHESIS_POOL_LABELS[conflict.pool]} · {sharedStarsText}材料
                    </Badge>
                  </div>
                  <p className="synthesis-conflict-pair">
                    <strong>
                      第 {conflict.earlierIndex + 1} 条{earlierName ? `（${earlierName}）` : ''}
                    </strong>{' '}
                    排在{' '}
                    <strong>
                      第 {conflict.laterIndex + 1} 条{laterName ? `（${laterName}）` : ''}
                    </strong>{' '}
                    之前
                  </p>
                  <p className="synthesis-conflict-msg">
                    可能提前抢占 {sharedStarsText}材料，建议将第 {conflict.earlierIndex + 1}{' '}
                    条移至第 {conflict.laterIndex + 1} 条之后。
                  </p>
                </div>
                <div className="synthesis-conflict-actions">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="synthesis-conflict-jump-btn"
                    onClick={() => handleSelect(conflict.earlierIndex)}
                  >
                    看第 {conflict.earlierIndex + 1} 条
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="synthesis-conflict-jump-btn"
                    onClick={() => handleSelect(conflict.laterIndex)}
                  >
                    看第 {conflict.laterIndex + 1} 条
                  </Button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Dialog>
  );
}
