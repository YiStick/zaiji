/** @file 从已核实的静态题表导出离线题库分片与来源校验信息。 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** CSV 单元格支持逗号、双引号及换行，不执行源文件代码。
 * @param text UTF-8 CSV 文本。
 * @returns 非空的二维记录。
 */
export function parseQuestionCsv(text: string): string[][] {
  /** rows、row、cell 累积行和单元格，quoted 标记是否位于引号内。 */
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    /** char 是当前字符，双引号转义时同时消费下一字符。 */
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else quoted = !quoted;
    } else if (char === ',' && !quoted) {
      row.push(cell);
      cell = '';
    } else if ((char === '\r' || char === '\n') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (quoted) throw new Error('CSV 存在未闭合的双引号。');
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** 将当前游戏题表的正确选项转换为答案，拒绝缺失及非法索引。
 * @param raw 只读探测导出的游戏题目数组。
 * @returns 保留四个原始选项的游戏题库。
 */
export function convertGameQuestions(raw: unknown) {
  if (!Array.isArray(raw) || !raw.length) throw new Error('未找到游戏静态题表。');
  /** ids 检查原始题目编号，禁止重复编号覆盖数据。 */
  const ids = new Set<number>();
  return raw.map((row: unknown) => {
    if (
      typeof row !== 'object' ||
      row === null ||
      !('id' in row) ||
      !('question' in row) ||
      !('correct' in row)
    )
      throw new Error('游戏题表字段缺失。');
    if (
      typeof row.id !== 'number' ||
      !Number.isInteger(row.id) ||
      ids.has(row.id) ||
      typeof row.question !== 'string' ||
      !row.question.trim()
    )
      throw new Error('游戏题表编号或题目无效。');
    if (
      typeof row.correct !== 'number' ||
      !Number.isInteger(row.correct) ||
      row.correct < 1 ||
      row.correct > 4
    )
      throw new Error('游戏正确选项编号无效。');
    /** options 保留题表顺序；correctIndex 是明确转换的一基索引。 */
    const options = [1, 2, 3, 4].map((index) => {
      /** option 是静态题表的一个选项，必须为非空文本。 */
      const option = (row as Record<string, unknown>)[`answer${index}`];
      if (typeof option !== 'string' || !option.trim()) throw new Error('游戏题表选项缺失。');
      return option.trim();
    });
    ids.add(row.id);
    const correctIndex = row.correct - 1;
    return {
      id: `game-${row.id}`,
      question: row.question.trim(),
      answer: options[correctIndex],
      options,
      correctIndex,
    };
  });
}

/** 对原始输入生成内容校验值。
 * @param value 待校验的文本或字节。
 * @returns SHA-256 十六进制摘要。
 */
function digest(value: string | Buffer) {
  return createHash('sha256').update(value).digest('hex');
}

/** 生成每个文件少于二百行的题库分片。
 * @param directory 已存在的题库目录。
 * @param prefix 来源专用的文件名前缀。
 * @param entries 已完整校验的条目。
 * @param size 每个分片的条目数。
 * @returns 无返回值。
 */
function writeChunks(directory: string, prefix: string, entries: unknown[], size: number) {
  for (let start = 0; start < entries.length; start += size) {
    /** filename 仅从受控前缀和序号生成，不使用源文件中的路径。 */
    const filename = `${prefix}-${String(start / size + 1).padStart(3, '0')}.json`;
    writeFileSync(
      resolve(directory, filename),
      JSON.stringify(entries.slice(start, start + size), null, 2) + '\n',
    );
  }
}

/** 读取明确指定的来源文件，全部校验通过后才写入分片。
 * @param args CSV 路径、游戏 JSON 路径、安装包路径和游戏版本号。
 * @returns 无返回值。
 */
function main(args: string[]) {
  if (args.length !== 4) throw new Error('需要 CSV、游戏 JSON、平安志安装包路径及游戏版本号。');
  /** csv 保留原始字节用于校验，gameExport 只选取静态题目白名单数据。 */
  const csv = readFileSync(args[0]);
  const gameExport: unknown = JSON.parse(readFileSync(args[1], 'utf8'));
  if (typeof gameExport !== 'object' || gameExport === null || !('game_questions' in gameExport))
    throw new Error('游戏导出格式无效。');
  const game = convertGameQuestions(gameExport.game_questions);
  const rows = parseQuestionCsv(csv.toString('utf8').replace(/^\uFEFF/, ''));
  if (rows[0]?.join(',') !== 'question,answer') throw new Error('CSV 表头必须是 question,answer。');
  const pinganzhi = rows.slice(1).map((row, index) => {
    if (row.length !== 2 || !row[0].trim() || !row[1].trim())
      throw new Error(`CSV 第 ${index + 2} 行无效。`);
    return { id: `pinganzhi-${index + 1}`, question: row[0].trim(), answer: row[1].trim() };
  });
  if (pinganzhi.length !== 1600 || game.length !== 758)
    throw new Error('本次核对的来源数量发生变化，请先核对版本和题表。');
  /** metadata 只记录静态来源与校验值，不包含游戏进程或账号信息。 */
  const metadata = {
    collected: '2026-11-03',
    game: {
      name: '阴阳师客户端逢魔题表',
      table: 'com.data.cdata.event2',
      version: args[3],
      count: game.length,
      sha256: digest(JSON.stringify(gameExport.game_questions)),
    },
    pinganzhi: {
      name: '平安志本地答题题库',
      asset: '/assets/CQ7BTh6N2.js',
      count: pinganzhi.length,
      csvSha256: digest(csv),
      executableSha256: digest(readFileSync(args[2])),
    },
  };
  const directory = resolve('src/features/fengmo/data');
  mkdirSync(directory, { recursive: true });
  writeChunks(directory, 'game', game, 10);
  writeChunks(directory, 'pinganzhi', pinganzhi, 25);
  writeFileSync(
    resolve(directory, 'complete-source.json'),
    JSON.stringify(metadata, null, 2) + '\n',
  );
  console.log(`已保存客户端 ${game.length} 条、平安志 ${pinganzhi.length} 条原始记录。`);
}

/** 单元测试导入时不执行文件写入，命令行运行才转换题库。 */
if (process.argv[1]?.replaceAll('\\', '/').endsWith('/sync-question-sources.ts'))
  main(process.argv.slice(2));
