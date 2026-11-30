# Lumen Launcher

A cross-platform Minecraft launcher with a dark interface, version management, and mod/modpack installation.

## Features

- **Launch Minecraft** — official Mojang versions with automatic download of client, libraries, assets, and natives, plus SHA-1 verification. Instance creation supports a multi-select type filter (release / snapshot / beta / alpha) and version search; non-release versions are marked as unstable and loader compatibility warnings are shown.
- **Parallel game sessions** — several builds can run at once; each has its own Play/Stop control, and a titlebar popover lists running games with live CPU/RAM/uptime and per-game or global stop buttons. The launcher warns when the combined `-Xmx` exceeds free system RAM; the `Ctrl+Alt+S` shortcut and tray item still stop all games. Scheduled world backups skip only builds that are currently running.
- **Application menu shortcuts** — create a direct launcher for any build from its card context menu or overview page: a `.desktop` entry on Linux, a Start menu shortcut on Windows, or a `.app` bundle in `~/Applications` on macOS. Opening it starts Minecraft without showing the launcher window, using the player who owns the build; the background process exits when the game closes. A shortcut uses the build's uploaded image icon (converted to ICO on Windows and ICNS on macOS) and is refreshed when that icon or the build name changes. Shortcuts can also be removed from the card menu.
- **Resource and shader packs** — installed packs are listed with size, source and enable toggles, with search, an enabled/disabled filter and bulk enable/disable/delete; the generated skin pack is locked as a system pack. Resource packs live in their own instance-sidebar tab next to mods and shaders, can be reordered by dragging (the last pack wins in Minecraft), and are no longer duplicated in Tools. Update checks work for catalog-installed Modrinth and CurseForge packs, with per-pack selection, select-all/none and one-click update-all.
- **Global resource packs** — a dedicated Global resource packs page in the global sidebar adds resource packs that are copied into every build automatically and enabled through each instance's `options.txt`; each pack can exclude specific builds (for example, all builds except this one). Launcher-managed copies are marked and removed when a pack is disabled, excluded or deleted, so user-owned archives are never touched.
- **Instance templates and copies** — save a build's version, loader, memory, Java settings, environment variables and notes as a reusable template, then create new builds from it. A separate clone action copies mods, configs and packs but deliberately excludes `saves`.
- **Loader migration assistant** — previews which enabled mods work with the target Fabric/Forge/NeoForge loader and version, backs up worlds, disables incompatible mods and reinstalls the instance; a failed install rolls back the loader metadata.
- **Instance icons** — assign a short text or emoji icon from a preset grid or a custom value (up to 24 characters), or upload an image file (PNG/JPG/WebP/GIF, up to 10 MB) that is resized to fit 128×128 and stored as `icon.png` in the instance folder. An uploaded image overrides the text icon and can be removed to return to it; icons appear on library cards, the home screen, the sidebar and in global search. HTML, SVG and image URLs are rejected in the text field.
- **Mod loaders** — Fabric, Forge, and NeoForge installation via official installers.
- **Instances (builds)** — all instances on the home screen with groups (including empty groups), grid/list views, search, favorites, and sorting (default, name, recent, playtime); favorites are always shown first and can be filtered with one click. Cards show favorite stars and tags; right-click adds Open / Favorite / Rename / Edit / Delete actions. Notes and tags are editable on the instance overview and searchable from the global palette. Two instances can be compared by their mod lists side-by-side (shared mods and per-instance differences). New instances default to a `version + loader` name (for example `26.3 Fabric`), and the folder name follows the displayed name (a collision suffix is shown in both). Cards can be dragged between groups; renaming is available via double-click and group management supports inline rename. Memory is global by default and can be overridden per instance. Opening an instance shows a dedicated full page with its own sidebar, overview dashboard, quick actions, a persistent launch control, and separate sections for mods, shaders, resource packs, worlds, screenshots, tools and settings. The shaders and resource-pack tabs sit next to mods in the instance sidebar and are scoped to the opened instance; shaders are no longer duplicated in Tools. There is no separate shaders entry in the global sidebar. The shaders shortcut opens the selected build's shaders tab (the global shader catalog remains available through global search and as a fallback when no build is open).
- **Mods** — per-instance mod management: a combined Modrinth + CurseForge catalog with an All / Modrinth only / CurseForge only source filter, per-project source badges and "Load more" pagination, a Minecraft version dropdown (instance version by default, with an "All versions" option), multi-select category tags combined with AND, an optional loader filter, dependency installation, local `.jar`/`.zip` import, CurseForge `.zip` installation from the catalog, enable/disable, and removal. Clicking a mod opens an inline detail panel beside the catalog that pushes cards aside instead of covering them; it shows screenshots/gallery, Markdown-formatted description with safe embedded videos (YouTube, Vimeo and Twitch iframes from Modrinth descriptions are allowlisted), compatibility info, links, and an exact version selector. Installed catalog mods show a disabled install button plus a delete action (installed state is tracked with a sidecar next to the JAR). Bulk actions cover select-all/selected enable/disable/delete, JSON mod-list export/import, `Update all` with a single auto-backup before the batch, and a diagnostics panel that flags duplicate IDs, loader mismatches, unknown and disabled mods. Loader detection reads all metadata in a JAR, so universal Fabric/Forge mods and NeoForge mods are not reported as incompatible; diagnostics refresh immediately after a loader change.
- **Worlds** — a global **All worlds** tab lists saves from every instance together, with search by name and filters by instance and Minecraft version; clicking a world opens the owning instance on its worlds tab, and each card can open the instance's `saves` folder, export, copy, rename or delete the world. Each instance's own worlds tab has three sections: local `saves` (name, Minecraft version, last played, size, icon from `level.dat`; import from `.zip`/`.mcworld`, export, copy, rename, delete), **Ready-made worlds** with the shared source filter (CurseForge results require your own API key in Settings; supports search, pagination and one-click install into `saves`) plus an external link to the [Minecraft Maps](https://www.minecraftmaps.com/) catalog, and **World generation** datapacks from the same combined catalog. CurseForge is the only source of ready-made worlds because Modrinth has no `world` project type; the Modrinth filter explains this and datapacks remain available in their own section instead of pretending to be worlds.
- **Modpacks** — install `.mrpack` files via dialog or drag & drop, paste a Modrinth `/modpack/...` URL or a direct `.mrpack` link, or browse the combined Modrinth + CurseForge modpack catalog with the All / Modrinth only / CurseForge only filter, "Load more" pagination and sorting by relevance, popularity, update date or release date. CurseForge modpack `.zip` archives are converted from `manifest.json` into a temporary `.mrpack` and installed with the same flow. Raw CurseForge links pasted into the URL field are still rejected with a clear message. Installing a modpack always creates a separate instance instead of overwriting the active build; failed installs are rolled back. Clicking a modpack opens a detail panel with screenshots, description, and metadata.
- **Screenshots** — dedicated screenshots page with per-instance filtering and an in-instance screenshots section on the instance page; open, download, and delete screenshots from `<instance>/screenshots`. The opened screenshot viewer has previous/next arrows (and supports the left/right arrow keys) in both the global gallery and the instance gallery, so you can browse without reopening each image.
- **Skins (Account window)** — offline skin library in the Account modal with PNG import (64×64 / 64×32), an interactive 3D model preview (drag to rotate), active skin selection, and wide/slim model switching. The chosen skin is applied to every offline instance through a generated resource pack on launch. Skins are visible only to you: offline mode does not provide a Mojang signature, so other players will not see them.
- **File verification** — compare an instance's client, libraries, and assets against Mojang checksums and optionally repair missing/corrupted files.
- **Compatibility checks** — a read-only report for any instance that flags duplicate or loader-incompatible mods, missing or disabled shader loaders (Iris / Oculus / OptiFine vs. Fabric / Forge / NeoForge), Java version mismatches and excessive memory allocation. Available from the instance Tools tab and from the shaders tab. Settings also shows total/free system RAM and warns when the global or per-instance allocation leaves too little memory for the system.
- **World backups** — create, list, restore, and delete ZIP backups of an instance's `saves` folder, with a confirmation before restoring. Optional automatic backups are created before mod/version updates, and `Back up all worlds` creates backups for every instance. Scheduled backups are available in Settings (off by default, 6-hour interval, keep 10 archives) and skip any instance while its game is running; old archives are pruned automatically.
- **Resource & shader packs** — install `.zip` packs per instance, toggle them on/off, and delete them. Packs are enabled through the instance's `options.txt`; the generated offline-skin pack is managed automatically. Global packs configured on the Global resource packs page are synced into every instance and marked with a Global badge; their per-build exceptions are edited there, not in the instance tab. The Resource packs tab installs resource packs from the combined Modrinth + CurseForge catalog with the shared source filter and lists installed archives with drag priority (the last pack wins). Shaders have a full page (global catalog, or a tab next to mods inside an instance) with category filters — realism, semi-realism, performance (potato), Iris, OptiFine, vanilla-like and shadows — a Minecraft version filter, and an exact shader version selector; several category tags can be selected at once and are combined with AND. Installed catalog shaders show a disabled install button and a delete action in both the card and detail panel, just like mods. Installed packs can be searched, filtered by enabled state and edited in bulk (enable, disable, delete); the generated offline-skin pack is shown as a locked system pack. Shaders are not duplicated in Tools; the compatibility panel stays available from Tools and the shaders tab. Project descriptions support safe embedded video players (iframe tags from untrusted descriptions are parsed and only https embeds from allowlisted video hosts are rendered) and convert a safe subset of HTML — headings, paragraphs, line breaks, lists, links, images, code blocks, rules and quotes — into Markdown instead of injecting raw HTML.
- **Mod updates** — check installed mods against Modrinth by SHA-1 and update them to the latest compatible version for the instance's Minecraft version and loader.
- **Logs & diagnostics** — the Settings log viewer switches between in-memory launcher logs and real log files/crash reports of the selected instance, with search, level filtering, and a text viewer that reads the tail of large files.
- **Launcher updates & tray** — check for new launcher releases on startup or on demand, then download and install the matching GitHub release asset directly from Settings (SHA-256 verification when published; silent NSIS update on Windows, AppImage relaunch on Linux, DMG/DEB opened for manual installation). The launcher can also minimize to the system tray on close and launch/stop the game from the tray menu.
- **Localization** — full Russian and English interface, including dialogs, toasts, progress messages, and tray menu; switching the language updates the UI immediately.
- **Keyboard shortcuts** — all launcher actions use configurable combinations (defaults include `Ctrl+K`, `Ctrl+/`, `Ctrl+Alt+P`, `Ctrl+Alt+L` and `Ctrl+Alt+G` for the selected build's shaders tab). Rebind them in Settings, resolve conflicts by swapping, reset to defaults, or open the read-only cheat sheet from the palette. Typing in a field never triggers build actions.
- **Themes & accessibility** — dark/light themes, five accent colors, UI scaling (80–130%), compact mode, and reduced motion; applied globally through CSS variables and `MotionConfig`.
- **Settings transfer** — export launcher settings to a portable JSON file and import them back. API keys and Microsoft tokens are excluded from exports and preserved on import.
- **Continue game** — the home card offers Quick Play into the most recently played world (Minecraft 1.20.5+), remembers the chosen world per build, and falls back to a normal launch on older versions.
- **About & project link** — Settings → About shows version, license, author, platform, Electron/Chromium/Node versions and the data directory; the GitHub repository is linked from both About and the sidebar.
- **Instance deletion** — native confirmation dialog listing data to be removed (saves, mods, screenshots, configs, resource/shader packs, options, logs) and the full instance folder path.
- **Instance transfer & bulk actions** — export selected instances (full folders + manifest) to ZIP, import them back with fresh IDs, and run install/export/delete on a selection from the home screen. A separate `Import` action discovers instances from MultiMC/Prism Launcher, CurseForge export archives (chosen in a dialog), and official `.minecraft` launcher profiles (listed last), copying saves/mods/packs/configs into new instances with path-traversal and size checks.
- **Per-instance Java** — override the Java executable and JVM arguments for each build. If no compatible Java is found, the launcher can download a managed Temurin JRE automatically into its own data directory (no system-wide changes).
- **Environment variables** — set `KEY=VALUE` variables globally in Settings → Java or per build in its settings. Build variables override global ones with the same name; both are passed to the game process and to Forge/NeoForge installers. Values support launcher placeholders (for example the game directory), `#` starts a comment, and malformed lines are ignored with a warning in the editor. Global variables are included in settings exports; per-build variables travel with instance exports.
- **Multiple offline profiles** — create, rename, switch between, and delete local players. Each player has an isolated set of instances, groups, and skins; its deterministic UUID is shown next to the nickname in the account window, sidebar, and player list. Switching profiles closes the current instance view and loads that player's world. Profile folders on disk are kept when a player is removed.
- **Cross-platform builds** — electron-builder targets Windows (NSIS), macOS (DMG, x64 + Apple Silicon), and Linux (AppImage + DEB, x64 + arm64). Ready-to-use `dist:win`, `dist:mac`, `dist:linux`, and `dist:all` scripts plus a GitHub Actions matrix build native artifacts for all three systems.
- **First-run wizard** — a full-window four-step setup for interface language, player name with a live UUID preview, Java detection/installation and an optional vanilla instance. It runs once on a fresh install and can be re-opened from Settings.
- **Global search** — `Ctrl+K` / `Cmd+K` (configurable) opens a command palette that searches instances by name, version, notes and tags, plus open-instance sections, installed mods and worlds, settings sections and common actions including the shortcut sheet.
- **Crash assistant** — when the game crashes, the launcher analyzes the newest crash report and logs, explains the likely cause and offers concrete fixes (memory, Java, mods, file verification, full report).
- **Update preview** — `Update all` now shows a checklist of `current → latest` versions; select only the updates to apply, with an automatic backup before a full batch.
- **Drop files on an instance** — drop `.jar` mods, `.mrpack` modpacks, `.mcworld`/`.zip` worlds or `.zip` resource packs directly onto an instance card.
- **Notification center** — the titlebar bell keeps a local history of install, update and backup events with unread counts and filtering actions. Closing a toast with its X hides the popup and removes the saved notification; transient progress bars clear automatically when a download or task finishes.
- **Instance signals** — cards show mod/update/world counts, last launch and scheduled backup status, with a one-click backup button.
- **Settings search & field help** — filter settings sections by keyword and open `?` tooltips explaining Java, JVM, memory, loader and backup options.
- **Quality of life** — offline account, Java auto-detection, game/launcher logs, memory and resolution settings, custom window chrome.

## Possible improvements

Ideas for future releases, in no particular order:

- **Background and staged updates** — opt-in automatic download/install on exit, stable/beta channels, rollback to the previous launcher version, and signed update manifests with mandatory checksum verification.
- **Multiple Microsoft apps** — save several Azure Client IDs, validate the redirect URI configuration in the UI, and show token/permission status per profile.
- **Instance templates** — reusable presets (loader, Minecraft version, Java, RAM, JVM flags) and one-click cloning of an existing instance without its worlds.
- **Smarter modpack maintenance** — selective file sync after a modpack update, mod version rollback, and conflict resolution when two mods provide the same classes.
- **Server browser** — favorite servers with live ping/MOTD and player counts, direct connect, and quick switching between offline and licensed profiles.
- **Skin library improvements** — tags/search, multiple skin models per profile, and Mojang skin upload for licensed accounts.
- **Insights and recovery** — per-instance playtime charts, crash-history comparison, and suggested fixes applied with one click from the crash assistant.
- **Release engineering** — code signing/notarization, unit and end-to-end tests, and CI that publishes release notes with asset checksums automatically.
- **Loader migration assistant** — preview which installed mods are compatible before switching Fabric/Forge/NeoForge, offer compatible replacements, and create a world backup automatically.
- **Safer world installs** — preview world screenshots/description before download, detect required mods/datapacks, and offer an automatic backup before replacing an existing save.

## Development

Requires Node.js 18+ (tested with Node 20 and 24). Project scripts locate a suitable Node runtime automatically: first `LUMEN_NODE`, then nvm-installed versions, then system `node`. If no suitable Node is found, run `nvm install 20 && nvm use 20` or set `LUMEN_NODE=/path/to/node`.

```bash
npm install
npm run dev        # Electron + Vite (hot reload)
npm run dev:web    # renderer-only in browser with mock data
npm run typecheck
npm run build
npm run dist       # package for current platform
npm run dist:linux # AppImage + DEB (x64/arm64)
npm run dist:win   # universal NSIS installer (x64/ia32/arm64)
npm run dist:mac   # DMG (x64/arm64)
```

macOS DMG packaging requires macOS; use the GitHub Actions matrix in `.github/workflows/build.yml` (or a separate runner per OS) to produce all platform artifacts. `npm run dist:all` builds the supported formats for the current host and stores them in separate folders: `release/linux` and `release/win` on non-macOS systems (macOS is skipped with a notice), or `release/mac` on macOS. Individual `dist:*` scripts still write to `release/`.

Launcher data (versions, instances, mods) is stored in the app user data directory, e.g. `~/.config/Lumen Launcher/launcher` on Linux (exact path depends on platform/Electron userData location). Global resource packs live in `global-resourcepacks/` there and are copied into each instance's `resourcepacks/` folder (with a `.lumen-global.json` marker) before the build is opened or launched.

Build shortcuts are written to `~/.local/share/applications` (Linux), `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Lumen Launcher` (Windows), or `~/Applications` (macOS). They point at the installed launcher executable and pass `--launch-profile=<id> --launch-account=<id>`; creating them requires a packaged build. For development testing, set `LUMEN_SHORTCUT_EXE` to the executable that shortcuts should target. Windows converts the instance's `icon.png` into a content-hashed ICO under the launcher cache directory, so a changed icon gets a fresh shell icon instead of a stale cached one.

On a Wayland desktop, Electron must be told to use Wayland before it starts; `scripts/run.js` sets `ELECTRON_OZONE_PLATFORM_HINT=wayland` automatically for `dev`/`preview`. Without it Electron falls back to X11 and can fail with `Authorization required, but no authorization protocol specified` when GNOME rotates its Xwayland `XAUTHORITY` file. If you launch a packaged build directly, start it with the same variable:

```bash
ELECTRON_OZONE_PLATFORM_HINT=wayland ./release/linux-unpacked/lumen-launcher
```

Build artifacts are not needed for development and can be removed to reclaim space: `node_modules/` (~570 MB, restore with `npm install`), `release/` (~1.2 GB, restore with `npm run dist`), `out/` and `dist/`. All of them are gitignored.

## Authentication

The launcher supports two account types, each with its own builds, groups and skin library:

- **Offline profile** — a player name and a locally generated UUID/token. Works for single-player and servers without license checks.
- **Microsoft account** — a licensed Minecraft profile obtained through the full MSA → Xbox Live → XSTS → Minecraft chain. The Minecraft access token is used for `auth_access_token` and refreshed automatically before launch.

### Setting up Microsoft sign-in

The **Sign in with Microsoft** button becomes active as soon as your own Azure application Client ID is saved in Settings → General → Azure application (client) ID. Without it the offline profile is used; the first-run wizard lets you create one.

Microsoft requires every third-party launcher to use its own Azure application, so a one-time setup is needed:

1. Open [App registrations](https://portal.azure.com/#blade/Microsoft_AAD_RegisteredApps/ApplicationsListBlade) in the Azure portal and create a new registration.
2. Set **Supported account types** to **Personal Microsoft accounts only** (the consumer `consumers` tenant).
3. Add a **Mobile and desktop applications** platform with the redirect URI `http://localhost`. The launcher starts a temporary loopback server on a free port, so any port is accepted.
4. Copy the **Application (client) ID** into **Settings → General → Azure application (client) ID**. The Account dialog then enables the Microsoft sign-in button.
5. New Azure applications must be approved for the Minecraft API via the [Minecraft API access request form](https://aka.ms/mce-reviewappid). Without that approval `api.minecraftservices.com` returns HTTP 403.

Afterwards click **Sign in with Microsoft** in the Account dialog: the system browser opens the Microsoft login page, and the launcher receives the authorization code on the loopback address. Sign-in uses PKCE and a random `state` value. The long-lived refresh token is stored in `msa-tokens.json` and encrypted with Electron `safeStorage` (OS keychain/DPAPI) when available. If the platform has no keyring, the file is created with owner-only permissions and a plaintext fallback so the launcher still works.

Signing out removes the stored refresh token and converts the record back into an offline profile while keeping its instances. Uploading skins to other players additionally requires the signed Minecraft profile API; the built-in skin library is still local-only.

### Setting up the CurseForge catalogs

CurseForge powers ready-made worlds (Modrinth has no `world` project type) and is an optional source in every other catalog. Create a personal API key in the [CurseForge developer console](https://console.curseforge.com/?#/api-keys) and paste it into **Settings → General → CurseForge API key**. The key is stored locally in launcher state and sent only to `api.curseforge.com`; without it CurseForge results show a setup notice and the Modrinth filter keeps working (demo mode uses mock data). CurseForge modpack `.zip` archives are converted from `manifest.json` into a temporary `.mrpack`, so they install into a separate instance just like Modrinth packs. World generation datapacks remain available separately in **World generation**.

## Sources

- Mojang version manifest — version list and client metadata.
- Fabric Meta API — Fabric loader profiles.
- Forge promotions/Maven and NeoForge Maven — loader installers.
- Modrinth API v2 — mods, modpacks, resource packs, shaders and worldgen datapacks in the combined catalogs.
- CurseForge API — worlds, mods, modpacks, resource packs, shaders and datapacks (requires a personal API key; it is the only source for ready-made worlds).
- `prismarine-nbt` — reads and rewrites `level.dat` metadata for local worlds.
- Adoptium API — managed JRE downloads for automatic Java installation.

## Architecture

```
src/main/     Electron main process: download, install, launch, IPC
src/preload/  typed contextBridge API
src/shared/   shared types and IPC channel names
src/renderer/ React UI (Tailwind CSS + zustand + framer-motion)
```

The implementation does not rely on ready-made launcher cores: version downloading, JSON inheritance resolution, classpath assembly, and process launch are implemented explicitly for precise progress reporting and error control. Forge/NeoForge installers pick their own version id (NeoForge 21.x uses `neoforge-<version>`, with the game version in `inheritsFrom`), so the launcher detects the JSON written by the installer instead of assuming a `<gameVersion>-<loader>-<version>` folder name.
