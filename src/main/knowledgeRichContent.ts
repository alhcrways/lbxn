/** Runs in an isolated DOM before clipboard HTML reaches an editor. */
export function cleanKnowledgeHtml(source: string): { html: string; text: string } {
  const parsed = new DOMParser().parseFromString(source, 'text/html');
  const allowed = new Set('P DIV SPAN BR HR B STRONG I EM U S STRIKE SUB SUP H1 H2 H3 H4 H5 H6 BLOCKQUOTE PRE CODE UL OL LI TABLE THEAD TBODY TFOOT TR TD TH CAPTION COLGROUP COL IMG A'.split(' '));
  const drop = new Set('SCRIPT STYLE IFRAME OBJECT EMBED SVG MATH FORM INPUT BUTTON TEXTAREA SELECT LINK META BASE TEMPLATE NOSCRIPT'.split(' '));
  const output = document.createElement('div');
  const imageSource = (value: string) => /^(?:https?:\/\/|data:image\/(?:png|jpeg|gif|webp|bmp);base64,)/i.test(value);
  function copy(node: Node, parent: Node) {
    if (node.nodeType === Node.TEXT_NODE) { parent.appendChild(document.createTextNode(node.textContent || '')); return; }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as HTMLElement;
    const tag = element.tagName.toUpperCase();
    if (drop.has(tag)) return;
    if (!allowed.has(tag)) { for (const child of element.childNodes) copy(child, parent); return; }
    const clean = document.createElement(tag.toLowerCase());
    if (tag === 'IMG') {
      const src = element.getAttribute('src') || '';
      if (!imageSource(src)) {
        if (element.getAttribute('alt')) parent.appendChild(document.createTextNode(element.getAttribute('alt')!));
        return;
      }
      clean.setAttribute('src', src);
      clean.setAttribute('alt', element.getAttribute('alt') || '收藏图片');
    }
    if (tag === 'A') {
      const href = element.getAttribute('href') || '';
      if (/^https?:\/\//i.test(href)) clean.setAttribute('href', href);
    }
    for (const attr of ['colspan', 'rowspan', 'width', 'height', 'span', 'start']) {
      const value = element.getAttribute(attr);
      if (value && /^\d{1,5}$/.test(value)) clean.setAttribute(attr, String(Math.min(4096, Number(value))));
    }
    // Copy presentation properties explicitly, excluding URLs, positioning and visibility.
    for (const property of ['color', 'background-color', 'font-family', 'font-size', 'font-weight', 'font-style',
      'text-align', 'text-decoration', 'vertical-align', 'white-space', 'border', 'border-collapse',
      'border-top', 'border-right', 'border-bottom', 'border-left', 'padding', 'width', 'height']) {
      const value = element.style.getPropertyValue(property);
      if (value && !/url\s*\(|expression|var\s*\(/i.test(value)) clean.style.setProperty(property, value);
    }
    parent.appendChild(clean);
    for (const child of element.childNodes) copy(child, clean);
  }
  for (const child of parsed.body.childNodes) copy(child, output);
  document.body.append(output);
  const text = output.innerText;
  const html = output.innerHTML;
  output.remove();
  return { html, text };
}

export const KNOWLEDGE_RICH_CSS = `
.rich-content{overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere}
.rich-content p,.rich-content div{margin:0 0 8px}
.rich-content table{border-collapse:collapse;white-space:normal;max-width:100%;margin:8px 0}
.rich-content td,.rich-content th{border:1px solid #947253;padding:5px 8px;min-width:42px;vertical-align:top}
.rich-content img{max-width:100%;height:auto;object-fit:contain}
.rich-content pre{white-space:pre-wrap}.rich-content a{color:#286781}
`;
