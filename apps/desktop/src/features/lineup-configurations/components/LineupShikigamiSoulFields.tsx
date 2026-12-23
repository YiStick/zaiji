/**
 * @file 式神槽位御魂套装结构与 2/4/6 主属性多选子表单，并组合面板目标子表单。
 */
import { memo } from 'react';
import { Button, ChoiceMenu } from '@zaiji/ui';
import {
  MAIN_ATTR_META,
  POSITION_MAIN_ATTRS,
  TWO_PIECE_EFFECT_LABELS,
} from '../model/lineup-constants';
import type {
  ShikigamiSlotConfig,
  SoulMainAttrKey,
  TwoPieceEffectCode,
} from '../model/lineup-types';
import { resolveSoulDisplay } from '../utils/lineup-display';
import { SOUL_PATTERN_CHOICES } from '../utils/lineup-display-data';
import { LineupShikigamiStatFields } from './LineupShikigamiStatFields';

/** 式神御魂检查子表单入参。 */
interface LineupShikigamiSoulFieldsProps {
  /** 当前式神槽位数据与更新回调。 */
  readonly slot: ShikigamiSlotConfig;
  readonly onChange: (updater: (prev: ShikigamiSlotConfig) => ShikigamiSlotConfig) => void;
  /** 打开御魂选择器（区分主四件套 / 副两件套 / 2+2+2 第三套）。 */
  readonly onPickSoul: (target: 'mainSet' | 'subSet' | 'thirdSet') => void;
}

/** 两件套属性枚举列表。 */
const TWO_PIECE_OPTIONS = [
  { value: '', label: '选择两件套属性...' },
  ...Object.entries(TWO_PIECE_EFFECT_LABELS).map(([code, label]) => ({
    value: code,
    label,
  })),
];

/** 主属性短名映射。 */
const MAIN_SHORT = new Map<SoulMainAttrKey, string>(
  MAIN_ATTR_META.map((item) => [item.key, item.short]),
);

/**
 * 渲染御魂套装模式、套装选择与 2/4/6 主属性多选表单，并衔接面板指标区块。
 * @param props 槽位与更新回调。
 * @returns 御魂与面板配置区块。
 */
export const LineupShikigamiSoulFields = memo(function LineupShikigamiSoulFields({
  slot,
  onChange,
  onPickSoul,
}: LineupShikigamiSoulFieldsProps) {
  const { soul } = slot;

  /** 多选切换 2/4/6 号位主属性。 */
  function toggleMainAttr(pos: 'main2' | 'main4' | 'main6', attr: SoulMainAttrKey): void {
    onChange((prev) => {
      const list = prev.soul[pos];
      const next = list.includes(attr) ? list.filter((item) => item !== attr) : [...list, attr];
      return { ...prev, soul: { ...prev.soul, [pos]: next } };
    });
  }

  return (
    <>
      <div className="lc-field-group">
        <div className="lc-field-group-title">
          <span>御魂套装与 2 / 4 / 6 主属性</span>
          <span className="lc-tag lc-tag--native">游戏原生支持</span>
        </div>
        <div className="lc-pill-row">
          {SOUL_PATTERN_CHOICES.map((choice) => (
            <Button
              key={choice.value}
              size="xs"
              variant="ghost"
              active={soul.pattern === choice.value}
              className={`lc-pill-toggle${soul.pattern === choice.value ? ' is-active' : ''}`}
              onClick={() =>
                onChange((prev) => ({
                  ...prev,
                  soul: { ...prev.soul, enabled: choice.value !== 'none', pattern: choice.value },
                }))
              }
            >
              {choice.label}
            </Button>
          ))}
        </div>
        {soul.pattern !== 'broken' && soul.pattern !== 'none' && (
          <div className="lc-field-row-2">
            {soul.pattern !== 'boss2' && (
              <Button
                size="xs"
                variant="secondary"
                className="lc-btn lc-btn--sm"
                onClick={() => onPickSoul('mainSet')}
              >
                主套：{resolveSoulDisplay(soul.mainSetId).name}
              </Button>
            )}
            {soul.pattern === '4+effect' ? (
              <ChoiceMenu
                size="sm"
                ariaLabel="两件套属性方向"
                value={soul.twoPieceEffect !== null ? String(soul.twoPieceEffect) : ''}
                options={TWO_PIECE_OPTIONS}
                onChange={(next) => {
                  const val = next.trim();
                  onChange((prev) => ({
                    ...prev,
                    soul: {
                      ...prev.soul,
                      twoPieceEffect: val ? (Number(val) as TwoPieceEffectCode) : null,
                    },
                  }));
                }}
              />
            ) : (
              <Button
                size="xs"
                variant="secondary"
                className="lc-btn lc-btn--sm"
                onClick={() => onPickSoul('subSet')}
              >
                副2：{resolveSoulDisplay(soul.subSetId).name}
              </Button>
            )}
          </div>
        )}
        {soul.pattern === '2+2+2' && (
          <Button
            size="xs"
            variant="secondary"
            className="lc-btn lc-btn--sm"
            onClick={() => onPickSoul('thirdSet')}
          >
            第三组两件套：{resolveSoulDisplay(soul.thirdSetId).name}
          </Button>
        )}
        {(
          [
            ['二号位', 'main2', POSITION_MAIN_ATTRS[2]],
            ['四号位', 'main4', POSITION_MAIN_ATTRS[4]],
            ['六号位', 'main6', POSITION_MAIN_ATTRS[6]],
          ] as const
        ).map(([label, key, options]) => (
          <div key={key} className="lc-attr-row">
            <span className="lc-attr-pos">{label}</span>
            <div className="lc-pill-row">
              {options.map((attr) => (
                <Button
                  key={attr}
                  size="xs"
                  variant="ghost"
                  active={soul[key].includes(attr)}
                  className={`lc-pill-toggle${soul[key].includes(attr) ? ' is-active' : ''}`}
                  onClick={() => toggleMainAttr(key, attr)}
                >
                  {MAIN_SHORT.get(attr) ?? attr}
                </Button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <LineupShikigamiStatFields slot={slot} onChange={onChange} />
    </>
  );
});
