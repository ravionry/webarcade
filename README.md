# WebArcade

**Your browser games, organized in one place.**

WebArcade is a lightweight, local-first game library for managing your collection, organizing favorites, and launching browser games from a single interface. Add a game by URL or upload a standalone HTML game, customize its profile, and keep your library portable with JSON backups.

Built with native web technologies, WebArcade runs entirely in the browser without a backend, account, or build step.

## Features

| Feature | Description |
| --- | --- |
| Game library | Add, edit, launch, and delete games from a personal library. |
| Game sources | Save website URLs or upload standalone HTML game files. |
| Game profiles | Customize covers, screenshots, descriptions, and tags. |
| Collections | Group games into collections and navigate between them. |
| Bulk actions | Select multiple games to move them to a collection or delete them together. |
| Library navigation | Search, filter, sort, mark favorites, and view recently launched games. |
| Appearance | Switch between grid and list views, light and dark themes, and custom accent colors. |
| Selective backups | Export and import individual games, complete collections, and application settings. |
| Local persistence | Save library data in browser storage without a server-side database. |

**Live application:** [webarcade-8ik.pages.dev](https://webarcade-8ik.pages.dev)

## Getting started

### Requirements

- A modern web browser with JavaScript and browser storage enabled.
- Permission to open pop-up windows when launching games.
- An internet connection for remote games and any externally hosted game assets.

### Run locally

Download or clone the repository and keep its directory structure intact. From the project root, start a local HTTP server (for example, using Python 3):

```bash
python -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000) in your browser. No package installation or compilation is required. You can also open `index.html` directly, although storage behavior may vary for local file URLs.

### Build your library

1. Select **Add game** and enter a title.
2. Choose **Website URL** or **Uploaded HTML file** as the game source.
3. Add optional artwork, screenshots, tags, a description, and a collection.
4. Save the game, then open its profile to launch it.
5. Use **Settings & backup** to customize the interface or manage backups.

To manage games in bulk, choose **Select games**, select individual entries or all currently displayed games, and choose **Add to collection** or **Delete selected**. A game belongs to one collection at a time, so assigning it to a new collection moves it from its previous one. Deletion requires confirmation.

## Backup and restore

Open **Settings & backup** to export or import a JSON library backup. Both actions allow you to choose the games, collections, and settings to transfer.

### Export

- Select the games and collections to include, along with optional appearance and library settings.
- Selecting a collection automatically includes all of its member games. Deselect the collection to choose its games individually.
- Each selected game includes its metadata, artwork, play history, and attached HTML content.
- Games exported without their collection are saved as unassigned.

### Import

- Choose a WebArcade JSON backup and select the contents to restore.
- Selecting a collection includes all of its games available in that backup.
- **Merge** updates matching game and collection IDs while retaining unrelated local entries.
- **Replace** replaces all current games and collections. It is available only when restoring all games and collections from a complete backup; unselected settings are retained.
- Partial backups and partial selections can only be merged.

Existing WebArcade JSON backups are supported. When using a partial backup with an older version of WebArcade, select merge to avoid replacing your entire library.

> [!IMPORTANT]
> Back up your library before replacing it, clearing browser data, or moving to a new hosting address. Backup files may contain your private game links, artwork, and uploaded HTML source; share them only with trusted recipients.

## Storage and privacy

WebArcade stores library data in IndexedDB, with a localStorage fallback when IndexedDB is unavailable. The hosted application does not provide user accounts, cloud storage, or automatic synchronization.

- Libraries are specific to the browser profile and site origin. Visitors to the same hosted site do not share a library.
- Clearing site data, using private browsing, or changing the hosting origin may make saved data unavailable. Use JSON export and import to move your library between environments.
- Storage capacity depends on the browser and device. Large HTML games and images increase backup size and may exceed available storage.
- External games can make network requests and have their own privacy policies and storage behavior.

## HTML game compatibility

Uploaded HTML games are stored in the library and launched in a sandboxed iframe inside a separate window. Single-file HTML games with embedded assets work best. Games that rely on local sibling files, external services, unrestricted browser permissions, or same-origin storage may not work as expected. Only upload games and import backups from sources you trust.

## Deployment

WebArcade is hosted on Cloudflare Pages, with GitHub used for source control. The application is served as static HTML, CSS, and JavaScript; no server-side runtime or build pipeline is required.

### Cloudflare Pages configuration

For a Git-connected Pages project, use the following settings when the application files are in the repository root:

| Setting | Value |
| --- | --- |
| Production branch | `main` (or your existing production branch) |
| Framework preset | None |
| Build command | Leave blank (`exit 0` if a command is required) |
| Build output directory | `.` (repository root) |
| Root directory | Leave blank |
| Environment variables | None required |

For an existing deployment, push changes to the configured production branch. Cloudflare Pages automatically deploys new commits when automatic production deployments are enabled. For a new Pages project, connect the GitHub repository in the Cloudflare dashboard under **Workers & Pages**, then apply the settings above.

Extract the release ZIP directly into the repository root. The archive contains `index.html`, `assets/`, `css/`, and `js/` at the top level; do not place them inside an extra `webarcade-main/` folder. A missing `index.html` in the configured output directory can cause a 404 at the site root.

Verify that the deployment serves `index.html` and its relative CSS, JavaScript, and icon assets. No GitHub Pages configuration, API keys, external database, or package installation is required.

See the [Cloudflare Pages static HTML guide](https://developers.cloudflare.com/pages/framework-guides/deploy-anything/) and [Git integration documentation](https://developers.cloudflare.com/pages/get-started/git-integration/) for additional configuration details.

## Project structure

```text
webarcade/
├── assets/
│   └── icons/
│       └── favicon.svg
├── css/
│   └── style.css
├── js/
│   └── app.js
├── index.html
└── README.md
```

| Technology | Purpose |
| --- | --- |
| HTML | Application structure and dialogs |
| CSS | Responsive layouts, components, and themes |
| Vanilla JavaScript | Library management, game launching, and backup operations |
| IndexedDB / localStorage | Persistent browser-side storage |

## Feedback and contributions

Use the repository's GitHub Issues to report bugs or suggest improvements. For bug reports, include your browser and version, the steps to reproduce the issue, and the expected and actual behavior. Do not attach private backups or game files containing sensitive information.

## Credits

WebArcade is developed by [ravionry](https://github.com/ravionry).

Third-party games, artwork, and trademarks belong to their respective owners. WebArcade organizes and launches games; it does not claim ownership of third-party content.
