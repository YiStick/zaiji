/** @file 默认折叠的合成模拟与试算区，折叠头透出全程范围，展开可试算首手产物与分星级留用。 */
import { useId, useState } from 'react';
import { RealmCardIcon } from '@zaiji/game-assets';
import {
  Checkbox,
  ChoiceMenu,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@zaiji/ui';
import { useSynthesisSimulation } from '../hooks/useSynthesisSimulation';
import { simulationOutcomes } from '../model/simulation-state';
import type {
  SimulationOutcome,
  SimulationRange,
  SimulationRecipe,
  SynthesisSimulationRequest,
} from '../model/simulation-types';
import { GAME_CARD_TYPES } from '../model/synthesis-card-types';
import { keptStarFloor } from '../model/synthesis-preferences';
import { formatSynthesisRecipe, SYNTHESIS_POOL_LABELS } from './game-synthesis-labels';

/** 模拟面板保持用户试算选择；输入变化时后台任务自动重启。 */
interface SynthesisSimulationPanelProps {
  /** 当前偏好及库存；切到游戏方案页时暂停后台计算。 */
  readonly request: SynthesisSimulationRequest | null;
  /** 首手配方决定可选择的假定产物。 */
  readonly first: SimulationRecipe | null;
  /** 可启用的一手四星太阴试升。 */
  readonly canTryUpgrade: boolean;
  readonly tryUpgrade: boolean;
  readonly onTryUpgrade: (enabled: boolean) => void;
}

/** 假定产物的稳定选项值。@param outcome 星级和卡种。@returns 选项值标识。 */
function outcomeKey(outcome: SimulationOutcome): string {
  return `${outcome.star}-${outcome.type}`;
}

/** 格式化极值范围。@param range 已计算的上下限，推算中为空。@param unit 单位。@returns 可读区间文字。 */
function formatRange(range: SimulationRange | undefined, unit: string): string {
  if (!range) return '—';
  const [minimum, maximum] = range.map((value) => value.toLocaleString('zh-CN'));
  return minimum === maximum ? `${minimum} ${unit}` : `${minimum}–${maximum} ${unit}`;
}

/** 展示默认折叠的合成模拟与试算。@param props 计算请求、首步配方与试升开关。@returns 可展开试算区块。 */
export function SynthesisSimulationPanel({
  request,
  first,
  canTryUpgrade,
  tryUpgrade,
  onTryUpgrade,
}: SynthesisSimulationPanelProps) {
  /** selected 将首手假定产物绑定到首手配方，配方变化后自动复位。 */
  const [selected, setSelected] = useState<{ recipe: string; outcome: string } | null>(null);
  const recipeKey = first ? `${first.pool}:${first.stars.join('')}` : '';
  const outcome = selected?.recipe === recipeKey ? selected.outcome : '';
  /** simulation 保存全程范围和首手各分支条件范围。 */
  const simulation = useSynthesisSimulation(request);
  const branch = simulation?.branches.find((entry) => outcomeKey(entry.outcome) === outcome);
  const bounds = branch?.bounds ?? simulation?.overall;
  const overall = simulation?.overall;
  /** follow 专指做完首次合成后可继续合成的次数范围。 */
  const follow: SimulationRange | undefined = bounds && [
    Math.max(0, bounds.times[0] - 1),
    Math.max(0, bounds.times[1] - 1),
  ];
  const options = first ? simulationOutcomes(first) : [];
  const outcomeOptions = [
    { value: '', label: '查看全部可能' },
    ...options.map((entry) => ({
      value: outcomeKey(entry),
      label: `${entry.star} 星${GAME_CARD_TYPES.get(entry.type) ?? ''}`,
    })),
  ];
  /** taikoFloor / fishFloor 按当前策略决定模拟汇总展示的对应星级图标。 */
  const taikoFloor = request ? keptStarFloor('taiko', request.plan.preferences) : 4;
  const fishFloor = request ? keptStarFloor('fish', request.plan.preferences) : 5;
  const titleId = useId();

  return (
    <details className="synthesis-simulation synthesis-rules" aria-labelledby={titleId}>
      <summary className="synthesis-simulation-summary">
        <span id={titleId} className="synthesis-simulation-title">
          合成模拟与试算
        </span>
        <span className="synthesis-simulation-preview" role="status">
          {!simulation && request && '正在推算…'}
          {overall && (
            <>
              全程 <strong>{formatRange(overall.times, '次')}</strong>
              <span aria-hidden="true"> · </span>
              预计新增 <RealmCardIcon name="太鼓" star={taikoFloor} size="sm" />{' '}
              <strong>{formatRange(overall.taiko, '张')}</strong>
              <span aria-hidden="true"> / </span>
              <RealmCardIcon name="斗鱼" star={fishFloor} size="sm" />{' '}
              <strong>{formatRange(overall.fish, '张')}</strong>
            </>
          )}
        </span>
      </summary>

      <div className="synthesis-simulation-body">
        <div className="synthesis-simulation-heading">
          <span role="status">
            {!simulation && request && '正在推算…'}
            {simulation && (simulation.limited ? '保守估算范围' : '按配方推算的范围')}
          </span>
          {bounds && (
            <p className="synthesis-simulation-total">
              全程 <strong>{formatRange(bounds.times, '次')}</strong>
              <span aria-hidden="true"> · </span>
              新增达标合计 <strong>{formatRange(bounds.kept, '张')}</strong>
            </p>
          )}
        </div>

        <dl className="synthesis-simulation-stats" aria-live="polite">
          <div>
            <dt>首手之后可合</dt>
            <dd>{formatRange(follow, '次')}</dd>
          </div>
          <div>
            <dt>
              <RealmCardIcon name="太鼓" star={taikoFloor} size="sm" /> 新增留用太鼓
            </dt>
            <dd>{formatRange(bounds?.taiko, '张')}</dd>
          </div>
          <div>
            <dt>
              <RealmCardIcon name="斗鱼" star={fishFloor} size="sm" /> 新增留用斗鱼
            </dt>
            <dd>{formatRange(bounds?.fish, '张')}</dd>
          </div>
        </dl>

        <div className="synthesis-simulation-inputs">
          <div className="synthesis-simulation-select">
            <span>首手产物</span>
            <ChoiceMenu
              size="sm"
              ariaLabel="首手产物"
              value={outcome}
              disabled={!options.length}
              options={outcomeOptions}
              onChange={(next) => setSelected({ recipe: recipeKey, outcome: next })}
            />
          </div>
          <Checkbox
            className="synthesis-keep-toggle"
            disabled={!canTryUpgrade}
            checked={tryUpgrade}
            onChange={onTryUpgrade}
            label="洗完底卡后，余料够再试一手 4 + 4 + 4 太阴"
          />
        </div>

        {branch && (
          <p className="synthesis-next-step" role="status">
            {branch.next
              ? `下一手 ${formatSynthesisRecipe(branch.next.stars)} · ${SYNTHESIS_POOL_LABELS[branch.next.pool]}`
              : '首手完成后，当前材料没有可续合的配方。'}
          </p>
        )}

        <Table ariaLabel="分星级新增留用范围" containerClassName="synthesis-table-scroll">
          <TableHead>
            <TableRow>
              <TableHeaderCell scope="col">星级</TableHeaderCell>
              <TableHeaderCell scope="col">太鼓</TableHeaderCell>
              <TableHeaderCell scope="col">斗鱼</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            <TableRow>
              <TableHeaderCell scope="row">6 星</TableHeaderCell>
              <TableCell>{formatRange(bounds?.taiko6, '张')}</TableCell>
              <TableCell>{formatRange(bounds?.fish6, '张')}</TableCell>
            </TableRow>
            <TableRow>
              <TableHeaderCell scope="row">5 星</TableHeaderCell>
              <TableCell>{formatRange(bounds?.taiko5, '张')}</TableCell>
              <TableCell>{formatRange(bounds?.fish5, '张')}</TableCell>
            </TableRow>
            <TableRow>
              <TableHeaderCell scope="row">4 星</TableHeaderCell>
              <TableCell>
                {taikoFloor === 4 ? formatRange(bounds?.taiko4, '张') : '低于留用门槛'}
              </TableCell>
              <TableCell>低于留用门槛</TableCell>
            </TableRow>
          </TableBody>
        </Table>

        <p className="synthesis-note">
          升星范围：下限取最高星，上限为平均星级取整 + 2（封顶 6 星），支持 5 + 4 + 3、5 + 4 + 4、4
          + 3 + 2、3 + 2 + 1 等跨星与阶梯升星。
        </p>
        <p className="synthesis-note">
          达标卡留用，其余回到对应材料池。各项上限可能出现在不同路径，以「新增达标合计」看总量。
        </p>
      </div>
    </details>
  );
}
