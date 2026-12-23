/** @file 真实桌面客户端 23 页 × 3 风格 Playwright 自动化视觉、对比度与零抖动门禁入口。 */
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { runFullClientAudit } from './ui-client/audit-runner.ts';
import { evaluateAuditReport, formatAuditReport } from './ui-client/report-formatter.ts';
import { startDistStaticServer } from './ui-client/static-server.ts';

/** 命令行选项结构。 */
interface CliOptions {
  readonly screenshotDir?: string;
  readonly port: number;
  readonly jsonOutput: boolean;
}

/** 解析命令行参数（支持 --screenshots <dir>、--port <num>、--json）。 */
function parseCliArgs(argv: readonly string[]): CliOptions {
  let screenshotDir: string | undefined;
  let port = 1425;
  let jsonOutput = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--screenshots' && argv[i + 1]) {
      screenshotDir = argv[i + 1];
      i += 1;
    } else if (arg === '--port' && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1], 10);
      if (Number.isInteger(parsed) && parsed > 0) port = parsed;
      i += 1;
    } else if (arg === '--json') {
      jsonOutput = true;
    }
  }
  return { screenshotDir, port, jsonOutput };
}

/** 主执行流程：拉起 dist 静态服务与无头 Edge，运行全矩阵核验并安全释放全部资源。 */
async function main(): Promise<void> {
  const options = parseCliArgs(process.argv.slice(2));
  const distDir = resolve(import.meta.dirname, '../dist');
  const server = await startDistStaticServer(distDir, options.port);
  const browser = await chromium.launch({ channel: 'msedge', headless: true });

  try {
    const report = await runFullClientAudit(browser, server.baseUrl, options.screenshotDir);
    const summary = evaluateAuditReport(report);
    if (options.jsonOutput) {
      console.info(JSON.stringify({ summary, report }, null, 2));
    } else {
      console.info(formatAuditReport(report, summary));
    }
    if (!summary.passed) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    await server.stop();
  }
}

await main();
