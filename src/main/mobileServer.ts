import { Notification } from 'electron';
import { join, resolve, sep } from 'node:path';
import { readFileSync } from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import { getData, appendChatMessage } from './store';

import { type ChatMessage, type OutfitData } from '../shared/types';
import { desktopWindows, isDev } from './desktopWindows';
import { readMobileToken } from './credentialStore';
import { scanCostume } from './costumeAssets';

// ---------- 手机连接（局域网网页版，与电脑端共用聊天历史） ----------
let mobileServer: http.Server | null = null;
let mobilePort = 0;
let mobileHeartbeat: ReturnType<typeof setInterval> | null = null;
/** 已连接手机端的 SSE 响应集合 */
const sseClients = new Set<http.ServerResponse>();

/** 局域网内网 IPv4 地址（找不到则返回 null） */
function lanAddress(): string | null {
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    for (const it of list ?? []) {
      if (it.family === 'IPv4' && !it.internal) return it.address;
    }
  }
  return null;
}

/** 手机访问的完整地址（带令牌）；未开启时返回 null */
function mobileServerUrl(): string | null {
  if (!mobileServer || !mobilePort) return null;
  const ip = lanAddress();
  if (!ip) return null;
  return `http://${ip}:${mobilePort}/?t=${readMobileToken()}`;
}

/** 静态资源根目录：dev 读源码 public，生产读 dist 构建产物 */
function mobileStaticRoot(): string {
  return isDev ? join(__dirname, '../../src/renderer/public') : join(__dirname, '../dist');
}

/** 防路径穿越：把相对路径钉死在静态根目录内 */
function safeStaticPath(rel: string): string | null {
  const root = resolve(mobileStaticRoot());
  const p = resolve(join(root, rel));
  return p.startsWith(root + sep) ? p : null;
}

function serveFile(res: http.ServerResponse, file: string, type: string) {
  try {
    const data = readFileSync(file);
    res.writeHead(200, { 'Content-Type': type });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('not found');
  }
}

/** SSE 事件广播到所有已连接的手机端 */
export function sseBroadcast(event: string, data: unknown) {
  if (sseClients.size === 0) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

/** 手机端 HTTP 请求处理：页面 / 形象图片 / SSE 事件流 / 发送消息 */
function handleMobileRequest(req: http.IncomingMessage, res: http.ServerResponse) {
  const u = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  if (u.searchParams.get('t') !== readMobileToken()) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('令牌无效，请从电脑端右键菜单重新获取地址');
    return;
  }
  const p = u.pathname;
  // 手机页面
  if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
    serveFile(res, join(mobileStaticRoot(), 'mobile/index.html'), 'text/html; charset=utf-8');
    return;
  }
  // 桌宠形象图片
  if (req.method === 'GET' && p.startsWith('/character/')) {
    const file = safeStaticPath(p.replace(/^\/+/, ''));
    if (!file) {
      res.writeHead(404);
      res.end();
      return;
    }
    const type = file.endsWith('.webp') ? 'image/webp' : 'image/png';
    serveFile(res, file, type);
    return;
  }
  // 手机端桌宠形象：当前搭配的整套动画资产（与电脑端换装同步）
  if (req.method === 'GET' && p === '/assets') {
    const outfit = getData('outfit') as OutfitData | null;
    const costume = outfit?.costume || 'default';
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ costume, assets: scanCostume(costume) }));
    return;
  }
  // SSE：连接即推当前状态（小新最近一次回复），之后推流式回复
  if (req.method === 'GET' && p === '/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    const history = getData('chat') as ChatMessage[];
    const list = Array.isArray(history) ? history : [];
    const lastAssistant = [...list].reverse().find((m) => m.role === 'assistant');
    res.write(`event: state\ndata: ${JSON.stringify({ lastReply: lastAssistant?.content ?? null })}\n\n`);
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
    return;
  }
  // POST：投递手机消息到电脑端桌宠（由主人在电脑端查看并回复）
  if (req.method === 'POST' && p === '/send') {
    let body = '';
    req.on('data', (c: Buffer) => {
      body += c;
    });
    req.on('end', () => {
      void (async () => {
        let message = '';
        try {
          const parsed = JSON.parse(body || '{}') as { message?: unknown };
          if (typeof parsed.message === 'string') message = parsed.message;
        } catch {
          // fallthrough → 400
        }
        if (!message.trim()) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: 'EMPTY' }));
          return;
        }
        // 手机端消息不直接触发 LLM：进共享历史（LLM 上下文可见），
        // 并通知电脑端桌宠显示"收到手机消息"，等主人点开回复
        appendChatMessage({ role: 'user', content: message.trim() });
        desktopWindows.pet?.webContents.send('mobile-message', message.trim());
        void 0;
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, delivered: true }));
      })();
    });
    return;
  }
  res.writeHead(404);
  res.end();
}

function startMobileServer() {
  if (mobileServer) return;
  const tryPort = (port: number, attempt: number) => {
    if (attempt > 10) return;
    const srv = http.createServer(handleMobileRequest);
    srv.once('error', () => {
      srv.removeAllListeners();
      tryPort(port + 1, attempt + 1);
    });
    srv.once('listening', () => {
      mobileServer = srv;
      mobilePort = port;
      // SSE 心跳：防止部分路由器/浏览器空闲超时断开
      mobileHeartbeat = setInterval(() => {
        for (const res of sseClients) {
          try {
            res.write(': hb\n\n');
          } catch {
            sseClients.delete(res);
          }
        }
      }, 30_000);
      const url = mobileServerUrl();
      if (url) {
        new Notification({ title: '小新已开启手机连接', body: `手机浏览器打开：\n${url}` }).show();
      } else {
        new Notification({ title: '手机连接已开启', body: '未检测到局域网 IP，请检查网络' }).show();
      }
    });
    srv.listen(port, '0.0.0.0');
  };
  tryPort(8765, 0);
}

function stopMobileServer() {
  if (mobileHeartbeat) {
    clearInterval(mobileHeartbeat);
    mobileHeartbeat = null;
  }
  for (const res of sseClients) {
    try {
      res.end();
    } catch {
      // ignore
    }
  }
  sseClients.clear();
  mobileServer?.close();
  mobileServer = null;
  mobilePort = 0;
}

export function toggleMobileServer() {
  if (mobileServer) stopMobileServer();
  else startMobileServer();
}
