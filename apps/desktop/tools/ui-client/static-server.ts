/** @file 为 apps/desktop/dist 构建产物提供独立端口的轻量只读静态 HTTP 服务。 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, isAbsolute, normalize, relative, resolve } from 'node:path';

/** 静态服务启动结果句柄。 */
export interface StaticServerHandle {
  /** 服务监听基址（例如 http://127.0.0.1:1425）。 */
  readonly baseUrl: string;
  /** 实际绑定的端口号。 */
  readonly port: number;
  /** 停止并释放端口监听。 */
  readonly stop: () => Promise<void>;
}

/** 常见前端构建产物 MIME 映射表。 */
const MIME_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
};

/**
 * 将请求路径安全映射到 dist 目录内的真实文件路径，阻止路径穿越。
 * @param distDir 构建产物根目录。
 * @param rawUrl HTTP 请求原始 URL。
 * @returns 命中的本地文件路径，未命中返回 null。
 */
function resolveStaticFile(distDir: string, rawUrl: string): string | null {
  let pathname: string;
  try {
    pathname = decodeURIComponent(rawUrl.split('?')[0] ?? '/');
  } catch {
    return null;
  }
  const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const root = resolve(distDir);
  const candidate = resolve(root, normalize(relativePath));
  const rel = relative(root, candidate);
  if (rel.startsWith('..') || isAbsolute(rel)) return null;
  if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  const hasExtension = extname(relativePath).length > 0;
  if (!hasExtension) {
    const spaFallback = resolve(distDir, 'index.html');
    return existsSync(spaFallback) ? spaFallback : null;
  }
  return null;
}

/** 处理单次 HTTP GET/HEAD 静态文件请求。 */
function handleRequest(distDir: string, req: IncomingMessage, res: ServerResponse): void {
  const filePath = resolveStaticFile(distDir, req.url ?? '/');
  if (!filePath) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }
  const ext = extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  const body = readFileSync(filePath);
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': body.byteLength,
    'Cache-Control': 'no-cache',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  res.end(body);
}

/** 尝试在指定端口启动 HTTP 服务，端口占用时返回 null。 */
function tryListen(distDir: string, port: number): Promise<Server | null> {
  return new Promise((resolvePromise, rejectPromise) => {
    const server = createServer((req, res) => handleRequest(distDir, req, res));
    server.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') {
        resolvePromise(null);
      } else {
        rejectPromise(error);
      }
    });
    server.listen(port, '127.0.0.1', () => {
      resolvePromise(server);
    });
  });
}

/**
 * 启动服务 apps/desktop/dist 的轻量只读本地静态 HTTP 服务（默认端口 1425，占用时顺延）。
 * @param distDir 构建产物根目录，默认 apps/desktop/dist。
 * @param preferredPort 首选监听端口，默认 1425。
 * @returns 已启动的静态服务句柄。
 */
export async function startDistStaticServer(
  distDir: string,
  preferredPort = 1425,
): Promise<StaticServerHandle> {
  const indexHtml = resolve(distDir, 'index.html');
  if (!existsSync(indexHtml)) {
    throw new Error(
      `未找到构建产物 ${indexHtml}，请先执行 pnpm --dir apps/desktop build 构建真实客户端产物。`,
    );
  }
  for (let offset = 0; offset < 12; offset += 1) {
    const port = preferredPort + offset;
    const server = await tryListen(distDir, port);
    if (!server) continue;
    return {
      baseUrl: `http://127.0.0.1:${port}`,
      port,
      stop: () =>
        new Promise<void>((done) => {
          server.close(() => done());
        }),
    };
  }
  throw new Error(`端口 ${preferredPort}..${preferredPort + 11} 均被占用，无法启动静态预览服务。`);
}
