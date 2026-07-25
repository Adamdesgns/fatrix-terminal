# Matrix Terminal

A fully functioning Windows terminal that launches in Matrix style.

Not a simulation — it runs a real shell through a real pty, so `git`, `npm`,
tab-completion, `Ctrl+C`, arrow-key history and ANSI colour all behave exactly
as they do in Windows Terminal. It just happens to have katakana rain falling
behind it.

## What it does

- **Real shells.** Detects and runs PowerShell 7, Windows PowerShell, Command
  Prompt, Git Bash and WSL — whichever are installed.
- **Tabs.** Multiple sessions, middle-click to close, shell picker for opening a
  tab in a different shell.
- **Copy / paste.** `Ctrl+Shift+C` / `Ctrl+Shift+V`, plus classic right-click
  (copies if there's a selection, otherwise pastes).
- **Find in scrollback.** `Ctrl+Shift+F`, 10,000 lines of history.
- **Resizes properly.** The pty is resized with the window, so full-screen apps
  and progress bars don't tear.
- **Matrix rain** behind the text at low opacity, and a screensaver mode that
  takes the whole window after 45 seconds idle.

The rain never covers live output — any bytes arriving from the shell reset the
idle timer, so a long build won't get hidden behind a curtain of green.

## Shortcuts

| Keys | Action |
|---|---|
| `Ctrl+Shift+T` | New tab |
| `Ctrl+Shift+W` | Close tab |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Next / previous tab |
| `Ctrl+Shift+C` / `Ctrl+Shift+V` | Copy / paste |
| `Ctrl+Shift+F` | Find in scrollback |
| `Ctrl+Shift+R` | Toggle the rain |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Font bigger / smaller / reset |

Right-click copies the selection, or pastes when nothing is selected.

## Running from source

```
npm install
npm start
```

If Electron's binary doesn't download during install (npm sometimes skips the
postinstall script), fetch it with:

```
node node_modules/electron/install.js
```

## Building the installer

```
npm run dist
```

Produces an NSIS installer and a portable `.exe` in `dist/`.

## Debugging

```
set MATRIX_DEBUG=1 && npm start
```

Prints renderer console messages to stdout, types a probe command into the first
shell, and dumps terminal state (`window.__diag()` is also callable from
devtools).

## Stack

Electron · [@xterm/xterm](https://xtermjs.org) · `@lydell/node-pty` (prebuilt
N-API binaries, so there's no Visual Studio toolchain to install).
