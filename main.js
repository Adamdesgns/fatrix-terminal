'use strict';

const { app, BrowserWindow, ipcMain, shell, clipboard, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const pty = require('@lydell/node-pty');

/** Every live pty, keyed by the id the renderer knows it by. */
const sessions = new Map();
let win = null;

/* ------------------------------------------------------------------ *
 * Shell discovery
 * ------------------------------------------------------------------ */

function firstExisting(...candidates) {
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return null;
}

/**
 * Build the list of shells this machine actually has. Order matters —
 * the first entry becomes the default for new tabs.
 */
function discoverShells() {
  const sys = process.env.SystemRoot || 'C:\\Windows';
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const localApp = process.env.LOCALAPPDATA || '';

  const found = [];

  const pwsh = firstExisting(
    path.join(pf, 'PowerShell', '7', 'pwsh.exe'),
    path.join(pf, 'PowerShell', '6', 'pwsh.exe'),
    path.join(localApp, 'Microsoft', 'WindowsApps', 'pwsh.exe')
  );
  if (pwsh) {
    found.push({ id: 'pwsh', label: 'PowerShell 7', file: pwsh, args: ['-NoLogo'] });
  }

  const winPs = firstExisting(
    path.join(sys, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  );
  if (winPs) {
    found.push({ id: 'powershell', label: 'Windows PowerShell', file: winPs, args: ['-NoLogo'] });
  }

  const cmd = firstExisting(process.env.COMSPEC, path.join(sys, 'System32', 'cmd.exe'));
  if (cmd) {
    found.push({ id: 'cmd', label: 'Command Prompt', file: cmd, args: [] });
  }

  const gitBash = firstExisting(
    path.join(pf, 'Git', 'bin', 'bash.exe'),
    path.join(pf86, 'Git', 'bin', 'bash.exe')
  );
  if (gitBash) {
    found.push({ id: 'gitbash', label: 'Git Bash', file: gitBash, args: ['--login', '-i'] });
  }

  const wsl = firstExisting(path.join(sys, 'System32', 'wsl.exe'));
  if (wsl) {
    found.push({ id: 'wsl', label: 'WSL', file: wsl, args: [] });
  }

  // Nothing found is effectively impossible on Windows, but never hand the
  // renderer an empty list — it would have no way to open a tab.
  if (found.length === 0) {
    found.push({ id: 'cmd', label: 'Command Prompt', file: 'cmd.exe', args: [] });
  }
  return found;
}

const SHELLS = discoverShells();

/* ------------------------------------------------------------------ *
 * Window
 * ------------------------------------------------------------------ */

function createWindow() {
  win = new BrowserWindow({
    width: 1100,
    height: 700,
    minWidth: 480,
    minHeight: 320,
    show: false,
    frame: false,
    backgroundColor: '#000000',
    title: 'Matrix Terminal',
    icon: path.join(__dirname, 'src', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });

  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.once('ready-to-show', () => win.show());

  // Run with MATRIX_DEBUG=1 to surface renderer errors on stdout.
  if (process.env.MATRIX_DEBUG) {
    win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
      console.log(`[renderer:${level}] ${message} (${sourceId}:${line})`);
    });
    win.webContents.on('render-process-gone', (_e, details) => {
      console.log('[renderer gone]', JSON.stringify(details));
    });
    win.webContents.on('did-fail-load', (_e, code, desc) => {
      console.log('[did-fail-load]', code, desc);
    });

    // Type a command into the first live shell, then dump renderer state, so a
    // headless run can prove input and output both actually work.
    win.webContents.on('did-finish-load', () => {
      setTimeout(() => {
        const first = sessions.values().next().value;
        if (first) first.write('echo MATRIX_PROBE_OK\r');
      }, 7000);
      setTimeout(async () => {
        try {
          const state = await win.webContents.executeJavaScript('JSON.stringify(window.__diag())');
          console.log('[diag] ' + state);
        } catch (err) {
          console.log('[diag failed]', err.message);
        }
      }, 11000);
    });
  }

  const pushMaximized = () => {
    if (win && !win.isDestroyed()) win.webContents.send('win:maximized', win.isMaximized());
  };
  win.on('maximize', pushMaximized);
  win.on('unmaximize', pushMaximized);

  // Links clicked in terminal output open in the real browser, not in-app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  win.on('closed', () => {
    win = null;
  });
}

/* ------------------------------------------------------------------ *
 * PTY plumbing
 * ------------------------------------------------------------------ */

ipcMain.handle('shells:list', () => SHELLS.map(({ id, label }) => ({ id, label })));

ipcMain.handle('pty:spawn', (_event, opts = {}) => {
  const shellDef = SHELLS.find((s) => s.id === opts.shellId) || SHELLS[0];
  const id = `pty-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const proc = pty.spawn(shellDef.file, shellDef.args, {
    name: 'xterm-256color',
    cols: Math.max(20, opts.cols || 80),
    rows: Math.max(5, opts.rows || 24),
    cwd: opts.cwd || os.homedir(),
    env: { ...process.env, TERM_PROGRAM: 'MatrixTerminal' },
    useConpty: true
  });

  proc.onData((data) => {
    if (win && !win.isDestroyed()) win.webContents.send('pty:data', { id, data });
  });

  proc.onExit(({ exitCode }) => {
    sessions.delete(id);
    if (win && !win.isDestroyed()) win.webContents.send('pty:exit', { id, exitCode });
  });

  sessions.set(id, proc);
  return { id, shellId: shellDef.id, label: shellDef.label };
});

ipcMain.on('pty:input', (_event, { id, data }) => {
  const proc = sessions.get(id);
  if (proc) proc.write(data);
});

ipcMain.on('pty:resize', (_event, { id, cols, rows }) => {
  const proc = sessions.get(id);
  if (!proc) return;
  try {
    proc.resize(Math.max(20, cols), Math.max(5, rows));
  } catch {
    // A pty that died between resize and here throws; harmless.
  }
});

ipcMain.on('pty:kill', (_event, { id }) => {
  const proc = sessions.get(id);
  if (!proc) return;
  sessions.delete(id);
  try {
    proc.kill();
  } catch {
    // Already gone.
  }
});

/* ------------------------------------------------------------------ *
 * Window controls + clipboard
 * ------------------------------------------------------------------ */

ipcMain.on('win:minimize', () => win && win.minimize());
ipcMain.on('win:maximize', () => {
  if (!win) return;
  win.isMaximized() ? win.unmaximize() : win.maximize();
});
ipcMain.on('win:close', () => win && win.close());

ipcMain.on('clipboard:write', (_event, text) => clipboard.writeText(text));
ipcMain.handle('clipboard:read', () => clipboard.readText());

/* ------------------------------------------------------------------ *
 * Lifecycle
 * ------------------------------------------------------------------ */

app.whenReady().then(createWindow);

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on('window-all-closed', () => app.quit());

app.on('before-quit', () => {
  for (const proc of sessions.values()) {
    try {
      proc.kill();
    } catch {
      // Shutting down; nothing useful to do.
    }
  }
  sessions.clear();
});
