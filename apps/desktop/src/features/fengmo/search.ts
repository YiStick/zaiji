/** @file 逢魔题库的显式跨功能公共检索入口，不引入完整页面组件与样式。 */
export { builtinQuestions } from './question-bank';
export type { ClientQuestion, QuestionEntry } from './question-bank';
export { searchQuestions } from './search-questions';
export type { QuestionMatch, SearchField } from './search-questions';
