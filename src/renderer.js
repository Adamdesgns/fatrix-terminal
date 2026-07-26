/* ------------------------------------------------------------------ *
 * Fatrix Terminal renderer: tabs, xterm wiring, shortcuts, screensaver.
 * ------------------------------------------------------------------ */

(function () {
  'use strict';

  const { Terminal } = window;
  const { FitAddon } = window.FitAddon;
  const { SearchAddon } = window.SearchAddon;
  const { WebLinksAddon } = window.WebLinksAddon;

  const IDLE_MS = 45000;
  const MIN_FONT = 8;
  const MAX_FONT = 32;

  const el = {
    tabs: document.getElementById('tabs'),
    terminals: document.getElementById('terminals'),
    newTab: document.getElementById('new-tab'),
    shellBtn: document.getElementById('shell-btn'),
    shellMenu: document.getElementById('shell-menu'),
    statusShell: document.getElementById('status-shell'),
    statusSize: document.getElementById('status-size'),
    searchBar: document.getElementById('search-bar'),
    searchInput: document.getElementById('search-input'),
    boot: document.getElementById('boot'),
    bootText: document.getElementById('boot-text'),
    maxBtn: document.getElementById('max-btn')
  };

  /** id -> { id, shellId, label, term, fit, search, pane, tabEl, titleEl, alive } */
  const tabs = new Map();
  let activeId = null;
  let shells = [];
  let defaultShellId = null;
  let fontSize = clampFont(parseInt(localStorage.getItem('fontSize'), 10) || 14);
  let idleTimer = null;
  let screensaverOn = false;
  let bytesIn = 0;

  // Health probe — used by `FATRIX_DEBUG=1` and handy from devtools.
  window.__diag = () => {
    const entry = tabs.get(activeId);
    const buf = entry && entry.term.buffer.active;
    const lines = [];
    if (buf) {
      for (let i = 0; i < Math.min(buf.length, 6); i++) {
        const line = buf.getLine(i);
        if (line) lines.push(line.translateToString(true));
      }
    }
    return {
      xtermLoaded: typeof Terminal === 'function',
      tabCount: tabs.size,
      shells: shells.map((s) => s.label),
      cols: entry ? entry.term.cols : null,
      rows: entry ? entry.term.rows : null,
      bytesFromShell: bytesIn,
      screenTop: lines.filter(Boolean)
    };
  };

  function clampFont(n) {
    return Math.min(MAX_FONT, Math.max(MIN_FONT, n));
  }

  /* ------------------------- terminal theme ------------------------ */

  // Foreground is phosphor green, but the ANSI palette stays honest so
  // git status, npm output and ls colours remain readable.
  const THEME = {
    background: 'rgba(0, 0, 0, 0)',
    foreground: '#00ff41',
    cursor: '#b6ffc4',
    cursorAccent: '#000000',
    selectionBackground: 'rgba(0, 255, 65, 0.32)',
    black: '#0b120c',
    red: '#ff5f5f',
    green: '#00ff41',
    yellow: '#e8ff6b',
    blue: '#5fd7ff',
    magenta: '#c77dff',
    cyan: '#4de0c0',
    white: '#c9ffd4',
    brightBlack: '#4f6b53',
    brightRed: '#ff8a8a',
    brightGreen: '#7dff9e',
    brightYellow: '#f6ffa8',
    brightBlue: '#9fe9ff',
    brightMagenta: '#e2b3ff',
    brightCyan: '#8bf5e0',
    brightWhite: '#ffffff'
  };

  /* ---------------------------- tabs ------------------------------ */

  async function newTab(shellId) {
    const cols = 80;
    const rows = 24;
    let info;
    try {
      info = await window.fatrix.spawn({ shellId: shellId || defaultShellId, cols, rows });
    } catch (err) {
      console.error('spawn failed', err);
      return null;
    }

    const term = new Terminal({
      allowTransparency: true,
      cursorBlink: true,
      cursorStyle: 'block',
      fontFamily: '"Cascadia Mono", Consolas, "Courier New", monospace',
      fontSize,
      lineHeight: 1.15,
      letterSpacing: 0,
      scrollback: 10000,
      drawBoldTextInBrightColors: true,
      macOptionIsMeta: false,
      rightClickSelectsWord: false,
      theme: THEME
    });

    const fit = new FitAddon();
    const search = new SearchAddon();
    term.loadAddon(fit);
    term.loadAddon(search);
    term.loadAddon(new WebLinksAddon());

    const pane = document.createElement('div');
    pane.className = 'term-pane';
    el.terminals.appendChild(pane);
    term.open(pane);

    // Terminal -> shell
    term.onData((data) => window.fatrix.write(info.id, data));
    term.onResize(({ cols: c, rows: r }) => {
      window.fatrix.resize(info.id, c, r);
      if (info.id === activeId) el.statusSize.textContent = `${c}×${r}`;
    });
    term.onTitleChange((title) => {
      if (title && title.trim()) setTabTitle(info.id, title.trim());
    });

    const tabEl = document.createElement('div');
    tabEl.className = 'tab';
    const titleEl = document.createElement('span');
    titleEl.className = 'tab-title';
    titleEl.textContent = info.label;
    const closeEl = document.createElement('button');
    closeEl.className = 'tab-close';
    closeEl.textContent = '✕';
    closeEl.title = 'Close tab (Ctrl+Shift+W)';
    tabEl.append(titleEl, closeEl);
    el.tabs.appendChild(tabEl);

    tabEl.addEventListener('mousedown', (e) => {
      if (e.button === 1) {
        e.preventDefault();
        closeTab(info.id);
      } else if (e.target !== closeEl) {
        activate(info.id);
      }
    });
    closeEl.addEventListener('click', (e) => {
      e.stopPropagation();
      closeTab(info.id);
    });

    const entry = {
      id: info.id,
      shellId: info.shellId,
      label: info.label,
      term,
      fit,
      search,
      pane,
      tabEl,
      titleEl,
      alive: true
    };
    tabs.set(info.id, entry);

    // Panes are display:none when inactive, which makes fit() meaningless,
    // so only observe while this pane is the visible one.
    const ro = new ResizeObserver(() => {
      if (entry.id === activeId) doFit(entry);
    });
    ro.observe(pane);

    activate(info.id);
    return entry;
  }

  function setTabTitle(id, title) {
    const entry = tabs.get(id);
    if (!entry) return;
    entry.titleEl.textContent = title;
    entry.titleEl.title = title;
  }

  function doFit(entry) {
    try {
      entry.fit.fit();
    } catch {
      // Pane not laid out yet; the next resize tick will catch it.
    }
  }

  function activate(id) {
    const entry = tabs.get(id);
    if (!entry) return;
    activeId = id;
    for (const t of tabs.values()) {
      const on = t.id === id;
      t.pane.classList.toggle('active', on);
      t.tabEl.classList.toggle('active', on);
    }
    el.statusShell.textContent = entry.label;
    requestAnimationFrame(() => {
      doFit(entry);
      entry.term.focus();
      el.statusSize.textContent = `${entry.term.cols}×${entry.term.rows}`;
    });
  }

  function closeTab(id) {
    const entry = tabs.get(id);
    if (!entry) return;
    if (entry.alive) window.fatrix.kill(id);
    entry.term.dispose();
    entry.pane.remove();
    entry.tabEl.remove();
    tabs.delete(id);

    if (tabs.size === 0) {
      window.fatrix.close();
      return;
    }
    if (activeId === id) {
      activate(tabs.keys().next().value);
    }
  }

  function cycleTab(dir) {
    const ids = [...tabs.keys()];
    if (ids.length < 2) return;
    const i = ids.indexOf(activeId);
    activate(ids[(i + dir + ids.length) % ids.length]);
  }

  function setFontSize(next) {
    fontSize = clampFont(next);
    localStorage.setItem('fontSize', String(fontSize));
    for (const entry of tabs.values()) {
      entry.term.options.fontSize = fontSize;
      if (entry.id === activeId) doFit(entry);
    }
  }

  /* --------------------------- shell menu -------------------------- */

  function buildShellMenu() {
    el.shellMenu.innerHTML = '';
    for (const s of shells) {
      const li = document.createElement('li');
      li.textContent = s.label;
      li.addEventListener('click', () => {
        el.shellMenu.hidden = true;
        newTab(s.id);
      });
      el.shellMenu.appendChild(li);
    }
  }

  el.shellBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    el.shellMenu.hidden = !el.shellMenu.hidden;
  });
  document.addEventListener('click', () => {
    el.shellMenu.hidden = true;
  });
  el.newTab.addEventListener('click', () => newTab());

  /* ---------------------------- search ----------------------------- */

  function openSearch() {
    el.searchBar.hidden = false;
    el.searchInput.focus();
    el.searchInput.select();
  }

  function closeSearch() {
    el.searchBar.hidden = true;
    const entry = tabs.get(activeId);
    if (entry) {
      entry.search.clearDecorations();
      entry.term.focus();
    }
  }

  function runSearch(back) {
    const entry = tabs.get(activeId);
    const q = el.searchInput.value;
    if (!entry || !q) return;
    const opts = { decorations: { activeMatchBackground: '#00ff41', matchBackground: '#005c18' } };
    back ? entry.search.findPrevious(q, opts) : entry.search.findNext(q, opts);
  }

  el.searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runSearch(e.shiftKey);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeSearch();
    }
  });
  document.getElementById('search-next').addEventListener('click', () => runSearch(false));
  document.getElementById('search-prev').addEventListener('click', () => runSearch(true));
  document.getElementById('search-close').addEventListener('click', closeSearch);

  /* -------------------------- clipboard ---------------------------- */

  async function copySelection() {
    const entry = tabs.get(activeId);
    if (!entry) return false;
    const sel = entry.term.getSelection();
    if (!sel) return false;
    window.fatrix.copy(sel);
    return true;
  }

  async function pasteClipboard() {
    const entry = tabs.get(activeId);
    if (!entry) return;
    const text = await window.fatrix.paste();
    if (text) window.fatrix.write(entry.id, text);
  }

  // Right-click behaves like a classic console: copy if there's a selection,
  // otherwise paste.
  el.terminals.addEventListener('contextmenu', async (e) => {
    e.preventDefault();
    const copied = await copySelection();
    if (copied) {
      const entry = tabs.get(activeId);
      if (entry) entry.term.clearSelection();
    } else {
      pasteClipboard();
    }
  });

  /* -------------------------- screensaver -------------------------- */

  function enterScreensaver() {
    if (screensaverOn) return;
    screensaverOn = true;
    document.body.classList.add('screensaver');
    window.FatrixRain.setBoost(true);
  }

  function exitScreensaver() {
    if (!screensaverOn) return;
    screensaverOn = false;
    document.body.classList.remove('screensaver');
    window.FatrixRain.setBoost(false);
    const entry = tabs.get(activeId);
    if (entry) entry.term.focus();
  }

  function bumpIdle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(enterScreensaver, IDLE_MS);
  }

  /* --------------------------- shortcuts --------------------------- */

  window.addEventListener(
    'keydown',
    (e) => {
      // The keystroke that wakes the screensaver is swallowed on purpose,
      // so a stray keypress never lands in a shell you can't see.
      if (screensaverOn) {
        e.preventDefault();
        e.stopPropagation();
        exitScreensaver();
        bumpIdle();
        return;
      }
      bumpIdle();

      const ctrl = e.ctrlKey;
      const shift = e.shiftKey;
      const key = e.key;

      if (ctrl && key === 'Tab') {
        e.preventDefault();
        cycleTab(shift ? -1 : 1);
        return;
      }

      if (ctrl && shift) {
        const k = key.toLowerCase();
        if (k === 't') {
          e.preventDefault();
          newTab();
          return;
        }
        if (k === 'w') {
          e.preventDefault();
          closeTab(activeId);
          return;
        }
        if (k === 'c') {
          e.preventDefault();
          copySelection();
          return;
        }
        if (k === 'v') {
          e.preventDefault();
          pasteClipboard();
          return;
        }
        if (k === 'f') {
          e.preventDefault();
          openSearch();
          return;
        }
        if (k === 'r') {
          e.preventDefault();
          document.body.classList.toggle('rain-off');
          return;
        }
      }

      if (ctrl && !shift) {
        if (key === '=' || key === '+') {
          e.preventDefault();
          setFontSize(fontSize + 1);
          return;
        }
        if (key === '-' || key === '_') {
          e.preventDefault();
          setFontSize(fontSize - 1);
          return;
        }
        if (key === '0') {
          e.preventDefault();
          setFontSize(14);
          return;
        }
      }

      if (key === 'Escape' && !el.searchBar.hidden) {
        e.preventDefault();
        closeSearch();
      }
    },
    true
  );

  window.addEventListener('mousedown', () => {
    if (screensaverOn) exitScreensaver();
    bumpIdle();
  });
  window.addEventListener('wheel', bumpIdle, { passive: true });

  window.addEventListener('resize', () => {
    const entry = tabs.get(activeId);
    if (entry) doFit(entry);
  });

  /* ------------------------ window controls ------------------------ */

  document.getElementById('min-btn').addEventListener('click', () => window.fatrix.minimize());
  el.maxBtn.addEventListener('click', () => window.fatrix.maximize());
  document.getElementById('close-btn').addEventListener('click', () => window.fatrix.close());
  window.fatrix.onMaximized((isMax) => {
    // Segoe MDL2: E922 = maximize, E923 = restore.
    el.maxBtn.innerHTML = isMax ? '&#xE923;' : '&#xE922;';
  });

  /* --------------------------- pty events -------------------------- */

  window.fatrix.onData(({ id, data }) => {
    const entry = tabs.get(id);
    if (!entry) return;
    bytesIn += data.length;
    entry.term.write(data);
    // Live output means the machine is busy — don't drop the rain curtain
    // over a running build.
    bumpIdle();
    if (screensaverOn) exitScreensaver();
  });

  window.fatrix.onExit(({ id }) => {
    const entry = tabs.get(id);
    if (!entry) return;
    entry.alive = false;
    closeTab(id);
  });

  /* ------------------------- boot sequence ------------------------- */

  // Deliberately not quoting the film. Original lines only — this thing gets
  // given away, and dialogue is the part that's actually copyrightable.
  const BOOT_LINES = [
    'FATRIX TERMINAL 1.0.0',
    'Loading legally distinct green rain...',
    'Reality check: your shell is real.',
    '',
    'Everything else is just CSS.'
  ];

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  async function runBoot() {
    let skipped = false;
    const skip = () => {
      skipped = true;
    };
    window.addEventListener('keydown', skip, { once: true });
    window.addEventListener('mousedown', skip, { once: true });

    for (const line of BOOT_LINES) {
      if (skipped) break;
      for (const ch of line) {
        if (skipped) break;
        el.bootText.textContent += ch;
        await sleep(38);
      }
      el.bootText.textContent += '\n';
      if (!skipped) await sleep(420);
    }
    if (!skipped) await sleep(500);

    window.removeEventListener('keydown', skip);
    window.removeEventListener('mousedown', skip);
    el.boot.classList.add('done');
    await sleep(800);
    el.boot.remove();

    const entry = tabs.get(activeId);
    if (entry) {
      doFit(entry);
      entry.term.focus();
    }
  }

  /* ----------------------------- start ----------------------------- */

  async function start() {
    window.FatrixRain.start();
    shells = await window.fatrix.listShells();
    defaultShellId = shells.length ? shells[0].id : null;
    buildShellMenu();
    await newTab();
    bumpIdle();
    runBoot();
  }

  start();
})();
