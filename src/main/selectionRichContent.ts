import { BrowserWindow, net, nativeImage } from 'electron';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { cleanKnowledgeHtml } from './knowledgeRichContent';

/** Sanitize clipboard markup with scripts/network disabled, then embed copied images. */
export async function prepareSelectionContent(selection: { text: string; html?: string; image?: string }) {
  if (!selection.html && !selection.image) return { content: selection.text };
  const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  try {
    await window.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">'));
    const clean = (html: string): Promise<{ html: string; text: string }> => window.webContents.executeJavaScript(
      '(' + cleanKnowledgeHtml.toString() + ')(' + JSON.stringify(html).replace(/</g, '\\u003c') + ')');
    let source = selection.html || `<img src="${selection.image}">`;
    // Office applications often place copied image files in a temporary folder.
    const localSources = [...new Set([...source.matchAll(/\bsrc\s*=\s*["'](file:\/\/[^"']+)["']/gi)].map(match => match[1]))];
    for (const src of localSources) {
      try {
        const file = fileURLToPath(src.replace(/&amp;/g, '&'));
        if ((await stat(file)).size > 10 * 1024 * 1024) continue;
        const bitmap = nativeImage.createFromBuffer(await readFile(file));
        if (!bitmap.isEmpty()) source = source.split(src).join(bitmap.toDataURL());
      } catch { /* The clipboard bitmap remains available as a fallback. */ }
    }
    let { html, text } = await clean(source);
    // Clipboard bitmap is the reliable fallback for copied images from native apps.
    if (selection.image && !/<(?:img|table)\b/i.test(html)) html += `<img src="${selection.image}">`;
    const urls = [...new Set([...html.matchAll(/src="(https?:[^"<>]+)"/gi)].map(match => match[1]))].slice(0, 30);
    await Promise.all(urls.map(async encoded => {
      const url = encoded.replace(/&amp;/g, '&');
      try {
        const response = await net.fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(8000) });
        const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
        if (!response.ok || !type || !/^image\/(png|jpeg|gif|webp|bmp)$/.test(type)) { await response.body?.cancel(); return; }
        const reader = response.body?.getReader();
        if (!reader) return;
        const chunks: Uint8Array[] = [];
        let size = 0;
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          size += part.value.length;
          if (size > 10 * 1024 * 1024) { await reader.cancel(); return; }
          chunks.push(part.value);
        }
        const data = `data:${type};base64,${Buffer.concat(chunks).toString('base64')}`;
        html = html.split(`src="${encoded}"`).join(`src="${data}"`);
      } catch { /* Keep the source URL when the image cannot be downloaded. */ }
    }));
    return { content: selection.text || text || (/<img\b/i.test(html) ? '收藏图片' : ''), contentHtml: html };
  } finally { window.destroy(); }
}
