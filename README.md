# herdr-kit

Clean, cross-platform (Windows and Linux) configuration of modules and layout for **Herdr**, based on [`stefanoginella/herdr-powertools`](https://github.com/stefanoginella/herdr-powertools) — excluding any agent-monitoring or quota-tracking modules — and extended with custom utilities.

## Included

- **Layout:** `main-powertools.json`
- **Keybindings:** `keys.json` (merged into your existing `~/.config/herdr-app/keys.json`)
- **Modules:**
  - `file-explorer`
  - `file-editor`
  - `editor-links`
  - `git-panel`
  - `git-diff`
  - `go-to-file` (`Alt+O`)
  - `project-search` (`Alt+Shift+F`, `F4` / `Shift+F4`)
  - `back-and-forward` (`Alt+Shift+Left` / `Alt+Shift+Right`)
  - `powertools-settings`
  - `sheet-side-powertools` (adds a local-only **Open in** submenu to spaces for VS Code, Zed, and File Explorer)

## Installation

Requires **Node.js** (optional: `ripgrep` / `rg` in `PATH` for faster search; falls back to `git` or native OS tools automatically). Run in PowerShell (Windows) or Bash (Linux):

```bash
npx --yes https://github.com/jcornellasg/herdr-kit.git
```

The installer copies the layout and modules into ~/.config/herdr-app, merges keybindings into keys.json, clears the cached window state (layouts/.state), and leaves installed.json untouched.

After running it, restart Herdr and select the main-powertools layout.

## License

`herdr-kit`, along with the modules derived from [`stefanoginella/herdr-powertools`](https://github.com/stefanoginella/herdr-powertools) and [Herdr](https://herdr.dev), is licensed under the **Apache License 2.0** (see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE)).

Bundled third-party components retain their original licenses:
- `mods/back-and-forward` (from `PostHog/herdr`) — MIT License ([`mods/back-and-forward/LICENSE`](mods/back-and-forward/LICENSE))
- `mods/file-explorer/icons` (Material Icon Theme) — MIT License ([`mods/file-explorer/icons/LICENSE`](mods/file-explorer/icons/LICENSE))
