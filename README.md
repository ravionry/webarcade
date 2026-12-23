<div align="center">

# WebArcade

**Your games. Your collections. Your arcade.**

A personal library and launcher for browser games.

[**Launch WebArcade ↗**](https://webarcade-8ik.pages.dev) · [Releases](https://github.com/ravionry/webarcade/releases)

Local-first · No account required · Zero runtime dependencies

</div>

![WebArcade library in dark mode, featuring game covers, collections, and favorites](docs/library.png)

## A home for your browser games

WebArcade brings your favorite web games and standalone HTML games together in one customizable library. Instead of juggling bookmarks, browser tabs, and scattered game files, build a collection that feels like your own arcade.

Save a game, give it a cover, organize it into a collection, and launch it whenever you're ready to play. Your library stays in your browser, and portable JSON backups let you take it with you.

## Highlights

| | Feature | What you can do |
| --- | --- | --- |
| 🎮 | **Game library** | Add website URLs or upload standalone HTML games and launch them from one place. |
| 🖼️ | **Personalized profiles** | Customize game covers, screenshots, descriptions, and tags, or use automatically generated artwork. |
| 📁 | **Collections** | Organize games into your own categories and manage multiple titles at once. |
| ⭐ | **Favorites & history** | Keep favorite titles close, revisit recently launched games, and track launch counts. |
| 🔎 | **Search & discovery** | Search, filter, and sort your library in grid or list view. |
| 🎨 | **Appearance** | Make the interface your own with light and dark themes, custom accent colors, and layout preferences. |
| 💾 | **Selective backups** | Transfer individual games, entire collections, and optional application settings. |

## Your library, your way

### Organize without the busywork

Build collections for any genre, mood, or play style. Select multiple games in either library view to move them into a collection or delete them together. Each title has a dedicated profile with artwork, screenshots, source information, and launch history.

### Take your collection with you

![Selective export dialog showing collections and their automatically included member games](docs/backup.png)

WebArcade's JSON backup system gives you control over what travels with your library:

- Export or import individual games, complete collections, or application settings.
- Select a collection to automatically include every member game available in the library or backup.
- Preserve artwork, metadata, uploaded HTML content, and launch history.
- Merge selected items into an existing library without removing unrelated games, or restore a complete backup using replace mode.

Share a curated collection with someone else, move your games to a different browser, or keep a personal archive.

## Local-first by design

WebArcade stores your library in your browser using IndexedDB, with localStorage as a fallback. There are no WebArcade accounts, server-side library databases, or automatic cloud synchronization.

Your saved library is tied to your browser profile and site address. Keep regular backups before clearing browser data or switching devices. External games may connect to their own services; only import backups and HTML files from sources you trust.

Standalone HTML games work best when their assets are embedded in a single file. Games requiring additional local files or unrestricted browser permissions may not be compatible.

## Built with

**HTML · CSS · Vanilla JavaScript · IndexedDB**

A lightweight static web application with no frameworks, runtime packages, or backend. Hosted on Cloudflare Pages.

## Explore WebArcade

[**Open the live application**](https://webarcade-8ik.pages.dev) and start building your arcade. You can report bugs or suggest features through the repository's GitHub Issues.

---

<div align="center">

Developed by [**ravionry**](https://github.com/ravionry).

Third-party games, artwork, and trademarks belong to their respective owners.

</div>
