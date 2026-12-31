import { createHash } from 'node:crypto';
import { closeSync, openSync } from 'node:fs';
import { createConnection, createServer, type Server, type Socket } from 'node:net';
import { join, resolve } from 'node:path';

type ChannelResult = { kind: 'primary'; close: () => void } | { kind: 'activated' };

// Electron's Windows singleton also checks the executable name. A pipe keyed by
// the data directory lets development and packaged copies activate each other.
export function activationPipe(profile: string): string {
  const identity = resolve(profile).toLowerCase();
  const hash = createHash('sha256').update(identity).digest('hex');
  return `\\\\.\\pipe\\shinchan-pet-activate-v1-${hash}`;
}

function acceptActivation(socket: Socket, activate: () => void) {
  let request = '';
  socket.setTimeout(1_000, () => socket.destroy());
  socket.on('error', () => socket.destroy());
  socket.on('data', chunk => {
    request += chunk.toString('utf8');
    if (request.length > 32) return socket.destroy();
    if (!request.includes('\n')) return;
    if (request === 'activate\n') {
      activate();
      socket.end('ok\n');
    } else socket.destroy();
  });
}

function sendActivation(pipe: string): Promise<boolean> {
  return new Promise(resolveResult => {
    const socket = createConnection(pipe);
    let reply = '';
    const finish = (ok: boolean) => { socket.destroy(); resolveResult(ok); };
    socket.setTimeout(500, () => finish(false));
    socket.on('error', () => finish(false));
    socket.on('connect', () => socket.write('activate\n'));
    socket.on('data', chunk => {
      reply += chunk.toString('utf8');
      if (reply.includes('\n') || reply.length > 16) finish(reply === 'ok\n');
    });
    socket.on('end', () => finish(false));
  });
}

export async function claimActivationChannel(pipe: string, activate: () => void): Promise<ChannelResult> {
  const server: Server = createServer(socket => acceptActivation(socket, activate));
  const bound = await new Promise<boolean>((resolveBound, reject) => {
    const onError = (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') resolveBound(false);
      else reject(error);
    };
    server.once('error', onError);
    server.listen({ path: pipe, exclusive: true }, () => {
      server.removeListener('error', onError);
      resolveBound(true);
    });
  });
  if (bound) {
    server.on('error', error => console.warn('[startup] 激活通道错误', error));
    server.unref();
    return { kind: 'primary', close: () => server.close() };
  }

  // A concurrent launch may have bound the pipe just before it starts accepting.
  for (let attempt = 0; attempt < 6; attempt++) {
    if (await sendActivation(pipe)) return { kind: 'activated' };
    await new Promise(resolveDelay => setTimeout(resolveDelay, 100));
  }
  throw new Error('小新实例正在启动或无响应，请稍后重试。');
}

// Older copies do not expose the activation pipe. Opening the existing lock
// without truncation detects a Windows sharing violation without deleting it.
export function profileLockUnavailable(profile: string): boolean {
  try {
    const file = openSync(join(profile, 'lockfile'), 'r+');
    closeSync(file);
    return false;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return false;
    if (code === 'EACCES' || code === 'EPERM' || code === 'EBUSY') return true;
    throw error;
  }
}
