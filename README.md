# Fatrix Terminal

A fully functioning Windows terminal that launches in Fatrix style.

*Fatrix, as in Fake Matrix. Legally distinct. Still green.*

Not a simulation — it runs a real shell through a real pty, so `git`, `npm`,
tab-completion, `Ctrl+C`, arrow-key history and ANSI colour all behave exactly
as they do in Windows Terminal. It just happens to have katakana rain falling
behind it.

![MIT licensed](https://img.shields.io/badge/license-MIT-00ff41)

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
- **Green rain** behind the text at low opacity, and a screensaver mode that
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

## Install

Grab an `.exe` from [Releases](../../releases):

- **`Fatrix Terminal Setup 1.0.0.exe`** — installer, adds a Start-menu shortcut
- **`Fatrix Terminal 1.0.0.exe`** — portable, runs from anywhere, installs nothing

Windows SmartScreen will warn you on first run, because the build isn't signed
with a paid code-signing certificate. *More info* → *Run anyway*.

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
set FATRIX_DEBUG=1 && npm start
```

Prints renderer console messages to stdout, types a probe command into the first
shell, and dumps terminal state (`window.__diag()` is also callable from
devtools).

## Stack

Electron · [@xterm/xterm](https://xtermjs.org) · `@lydell/node-pty` (prebuilt
N-API binaries, so there's no Visual Studio toolchain to install).

## Legal

Not affiliated with, endorsed by, or derived from any film. No dialogue, audio,
footage, logos or characters are used — the boot text is original, and green
text falling down a black screen is a look, not a script. The name is a joke
about exactly that.

## License

MIT — see [LICENSE](LICENSE). Do whatever you like with it.
