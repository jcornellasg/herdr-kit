# herdr-kit

Clean, cross-platform (Windows and Linux) configuration of modules and layout for **Herdr**, based on [`stefanoginella/herdr-powertools`](https://github.com/stefanoginella/herdr-powertools) — excluding any agent-monitoring or quota-tracking modules — and extended with custom utilities.

## Included

* **Layout:** `main-powertools.json`
* **Modules:**
  * `file-explorer`
  * `file-editor`
  * `editor-links`
  * `git-panel`
  * `git-diff`
  * `sheet-side-powertools` (adds a local-only **Open in** submenu to spaces for VS Code, Zed, and File Explorer)

## Installation

Requires **Node.js**. Run in PowerShell (Windows) or Bash (Linux):

```bash
npx --yes https://github.com/jcornellasg/herdr-kit.git
```
The installer copies the layout and modules into ~/.config/herdr-app, clears the cached window state (layouts/.state), and leaves installed.json untouched.

After running it, restart Herdr and select the main-powertools layout.
