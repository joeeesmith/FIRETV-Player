# Halo Play for Windows

The same app as the Mac version: `core/` and `renderer/` are copied from `../mac` by `node sync-from-mac.js`, which changes
only the wording, the Ctrl key, casting and the title bar. `main/` is the Windows side: saved login, files, menu and window.

- Run it: `npm ci && npm start`
- After changing the Mac app: `npm run sync`, raise `version` in `package.json`, push.
- GitHub Actions (`.github/workflows/windows.yml`) builds the installer, installs and uses it, then publishes it.
