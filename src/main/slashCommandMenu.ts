/** Shared by the chat window and the quick chat window. */
export const SLASH_MENU_CSS = `
.slash-menu{position:absolute;z-index:30;bottom:calc(100% + 5px);left:0;right:0;max-height:min(160px,calc(100vh - 80px));overflow:auto;padding:4px;background:#fffdf3;border:1.5px solid #947253;border-radius:10px;box-shadow:0 3px 8px #59433230;color:#594332;scrollbar-width:thin}
.slash-menu[hidden]{display:none!important}
.slash-menu-quick{position:static;flex:none;max-height:150px;margin:0 6px;padding:3px;box-shadow:none}
.slash-option{display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;min-height:30px;padding:4px 7px;border:0;border-radius:6px;background:transparent;color:inherit;text-align:left;font:12px/1.5 "Microsoft YaHei UI",sans-serif;cursor:pointer}
.slash-option:hover,.slash-option[aria-selected=true]{background:#f8e6ae}
.slash-option strong{font-weight:600;overflow-wrap:anywhere}
.slash-option small,.slash-hint{font-size:10px;color:#79634f}
.slash-option small{flex:none}
.slash-option .slash-task-entry{text-decoration:underline;text-underline-offset:2px}
.slash-hint{padding:5px 7px}
.composer{position:relative}
`;


type SlashMenuOptions = {
  input: HTMLInputElement;
  form: HTMLFormElement;

  menuHost?: HTMLElement;
  onHeight?: (height: number) => void;
};

// This function is embedded in both chat pages. Keep its dependencies local.
function installSlashMenu({ input, form, menuHost, onHeight }: SlashMenuOptions) {
  type Item = { value: string; label: string; hint: string; task?: boolean };
  const commands: Item[] = [
    { value: '/便利贴', label: '/便利贴', hint: '新建并固定' },
    { value: '/知识仓库', label: '/知识仓库', hint: '打开并固定' },
  ];
  const menu = document.createElement('div');
  menu.id = 'slash-command-menu';
  menu.className = 'slash-menu' + (menuHost ? ' slash-menu-quick' : '');
  menu.setAttribute('role', 'listbox');
  menu.setAttribute('aria-label', '桌面命令');
  menu.hidden = true;
  if (menuHost) menuHost.before(menu); else form.append(menu);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', menu.id);
  input.setAttribute('aria-expanded', 'false');
  let items: Item[] = [], active = -1, revision = 0, height = 0, composing = false;
  const normalize = (s: string) => s.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, '');
  function measure() {
    const next = menu.hidden ? 0 : Math.ceil(menu.getBoundingClientRect().height);
    if (next !== height) { height = next; onHeight?.(next); }
  }
  function close() {
    revision++;
    menu.hidden = true; items = []; active = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    measure();
  }
  function selectActive(index: number) {
    active = index;
    const buttons = [...menu.querySelectorAll<HTMLButtonElement>('.slash-option')];
    buttons.forEach((button, i) => button.setAttribute('aria-selected', String(i === active)));
    if (active < 0) input.removeAttribute('aria-activedescendant');
    else {
      input.setAttribute('aria-activedescendant', menu.id + '-' + active);
      const button = buttons[active];
      if (button) {
        if (button.offsetTop < menu.scrollTop) menu.scrollTop = button.offsetTop;
        else if (button.offsetTop + button.offsetHeight > menu.scrollTop + menu.clientHeight)
          menu.scrollTop = button.offsetTop + button.offsetHeight - menu.clientHeight;
      }
    }
  }
  function choose(item: Item, enterTaskName = false) {
    input.value = item.value;
    input.focus();
    close();
  }
  function render(next: Item[], selected: number, message = '') {
    items = next;
    menu.replaceChildren();
    for (const [index, item] of items.entries()) {
      const button = document.createElement('button');
      button.type = 'button'; button.tabIndex = -1; button.className = 'slash-option';
      button.id = menu.id + '-' + index; button.setAttribute('role', 'option');
      button.title = '选择后点击发送执行';
      const label = document.createElement('strong'), hint = document.createElement('small');
      label.textContent = item.label; hint.textContent = item.hint;
      button.append(label, hint);
      button.addEventListener('click', () => choose(item));
      menu.append(button);
    }
    if (message) {
      const hint = document.createElement('div'); hint.className = 'slash-hint'; hint.textContent = message; menu.append(hint);
    }
    menu.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    selectActive(selected); measure();
  }
  function refresh() {
    const value = input.value.normalize('NFKC');
    const ticket = ++revision;
    if (!value.startsWith('/')) { close(); return; }
    const query = normalize(value.slice(1));
    const matches = commands.filter(item => normalize(item.value.slice(1)).includes(query) ||
      (item.value === '/知识仓库' && '知识库'.includes(query)));
    render(matches, matches.length ? 0 : -1, matches.length ? '' : '没有匹配的命令。');
  }
  menu.addEventListener('pointerdown', event => event.preventDefault());
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; refresh(); });
  input.addEventListener('input', () => {
    // Chinese IMEs may leave the slash in composition until the next keystroke.
    if (!composing || input.value.normalize('NFKC') === '/') refresh();
  });
  input.addEventListener('focus', () => { if (input.value.startsWith('/')) refresh(); });
  input.addEventListener('blur', close);
  input.addEventListener('keydown', event => {
    if (composing || event.isComposing || event.keyCode === 229 || menu.hidden) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && items.length) {
      event.preventDefault();
      selectActive(active < 0 ? (event.key === 'ArrowDown' ? 0 : items.length - 1)
        : (active + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length);
      return;
    }
    if ((event.key === 'Enter' || event.key === 'Tab') && active >= 0 && items[active]) {
      event.preventDefault(); choose(items[active]);
    }
  });
  form.addEventListener('submit', close);
  return { close };
}

export function slashMenuScript() { return '(' + installSlashMenu.toString() + ')'; }
