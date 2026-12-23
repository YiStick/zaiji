/** @file 排列表单的数值字段与合法范围。 */
/** 各输入控件的字段、标签和范围。 */
export const layoutFields = [
  { key: 'columns', label: '列数', min: 1, max: 50 },
  { key: 'gap', label: '窗口间距（像素）', min: 0, max: 200 },
  { key: 'margin', label: '四周留白（像素）', min: 0, max: 500 },
] as const;
