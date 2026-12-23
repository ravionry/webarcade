(() => {
  "use strict";

  const STORAGE_KEY = "webarcade.library.v1";
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];

  const starterLibrary = () => ({
    schemaVersion: 1,
    games: [
      { id: "hordes-io", title: "Hordes.io", url: "https://hordes.io/", description: "A multiplayer browser MMO.", tags: ["MMO", "Multiplayer"], collectionId: "multiplayer", coverData: "", favorite: true, addedAt: new Date().toISOString(), lastPlayedAt: null, playCount: 0 },
      { id: "tetr-io", title: "TETR.IO", url: "https://tetr.io/", description: "A fast-paced competitive block puzzle game.", tags: ["Puzzle", "Competitive"], collectionId: "quick-play", coverData: "", favorite: false, addedAt: new Date().toISOString(), lastPlayedAt: null, playCount: 0 },
      { id: "pokemon-showdown", title: "Pokémon Showdown", url: "https://pokemonshowdown.com/", description: "Build teams and battle in a browser-based Pokémon battle simulator.", tags: ["Strategy", "Battler"], collectionId: "multiplayer", coverData: "", favorite: false, addedAt: new Date().toISOString(), lastPlayedAt: null, playCount: 0 }
    ],
    collections: [
      { id: "multiplayer", name: "Multiplayer" },
      { id: "quick-play", name: "Quick play" }
    ],
    settings: { theme: "light", sort: "added", density: "compact", viewMode: "grid", sidebarCollapsed: false, accentColor: "#165DFF" }
  });

  let library;
  let currentView = "all";
  let currentCollection = "";
  let currentFilter = "all";
  let toastTimer;
  let selectionMode = false;
  const selectedIds = new Set();

  // IndexedDB stores the complete library, including uploaded image data.
  // Existing localStorage libraries are migrated automatically on first launch.
  const DB_NAME = "webarcade.database";
  const DB_VERSION = 1;
  const DB_STORE = "libraries";
  const DB_RECORD_ID = "main";
  let storageMode = "indexeddb";
  let saveQueue = Promise.resolve();

  function openLibraryDB() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("IndexedDB is not supported in this browser."));
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(DB_STORE)) {
          db.createObjectStore(DB_STORE, { keyPath: "id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not open browser storage."));
      request.onblocked = () => reject(new Error("Browser storage is blocked by another open WebArcade tab."));
    });
  }

  async function readLibraryRecord(db) {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(DB_STORE, "readonly");
      const request = transaction.objectStore(DB_STORE).get(DB_RECORD_ID);
      request.onsuccess = () => resolve(request.result?.library || null);
      request.onerror = () => reject(request.error || new Error("Could not read the saved library."));
    });
  }

  async function writeLibraryRecord(db, value) {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(DB_STORE, "readwrite");
      transaction.objectStore(DB_STORE).put({ id: DB_RECORD_ID, library: value, updatedAt: new Date().toISOString() });
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => reject(transaction.error || new Error("Could not save the library."));
      transaction.onabort = () => reject(transaction.error || new Error("The library save was cancelled."));
    });
  }

  function normalizeLibrary(parsed) {
    if (!parsed || !Array.isArray(parsed.games) || !Array.isArray(parsed.collections)) {
      throw new Error("Invalid library structure");
    }
    return {
      schemaVersion: 1,
      games: parsed.games,
      collections: parsed.collections,
      settings: {
        theme: "light", sort: "added", density: "compact", viewMode: "grid",
        sidebarCollapsed: false, accentColor: "#165DFF",
        ...(parsed.settings || {})
      }
    };
  }

  async function loadLibrary() {
    let db;
    try {
      db = await openLibraryDB();
      storageMode = "indexeddb";
      const stored = await readLibraryRecord(db);
      if (stored) return normalizeLibrary(stored);

      // One-time migration from the v1 localStorage save.
      const legacyRaw = localStorage.getItem(STORAGE_KEY);
      const migrated = legacyRaw ? normalizeLibrary(JSON.parse(legacyRaw)) : starterLibrary();
      await writeLibraryRecord(db, migrated);
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
      return migrated;
    } catch (error) {
      console.error("IndexedDB unavailable; using localStorage fallback:", error);
      if (db) db.close();
      storageMode = "localstorage";
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? normalizeLibrary(JSON.parse(raw)) : starterLibrary();
      } catch (legacyError) {
        console.error("Could not load library:", legacyError);
        return starterLibrary();
      }
    } finally {
      if (db) db.close();
    }
  }

  function saveLibrary() {
    // Snapshot at call time so queued saves cannot accidentally capture later mutations.
    const snapshot = JSON.parse(JSON.stringify(library));
    saveQueue = saveQueue.then(async () => {
      try {
        if (storageMode === "indexeddb") {
          const db = await openLibraryDB();
          try {
            await writeLibraryRecord(db, snapshot);
          } finally {
            db.close();
          }
          $("#storage-status").textContent = "Saved in this browser · IndexedDB";
        } else {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
          $("#storage-status").textContent = "Saved in this browser · local storage";
        }
        return true;
      } catch (error) {
        console.error("Could not save library:", error);
        $("#storage-status").textContent = "Save failed — export a backup";
        showToast("Could not save your library. Export a backup before continuing.");
        return false;
      }
    });
    return saveQueue;
  }

  function makeId(value) {
    const base = value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 45) || "game";
    let id = base, n = 2;
    while (library.games.some(game => game.id === id && game.id !== $("#game-id").value)) id = `${base}-${n++}`;
    return id;
  }

  function safeUrl(value) {
    try {
      const url = new URL(value);
      return ["http:", "https:"].includes(url.protocol) ? url.href : null;
    } catch { return null; }
  }

  function escapeHtml(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  }

  function initials(title) {
    return title.trim().split(/\s+/).slice(0, 2).map(word => word[0] || "").join("").toUpperCase();
  }

  // Offline, title-specific cover art. User-uploaded covers always take precedence.
  function generateCustomCover(title, tags = []) {
    const safeTitle = String(title || "Untitled game").trim().slice(0, 48);
    const words = safeTitle.split(/\s+/);
    const shortTitle = words.length > 3 ? words.slice(0, 3).join(" ") : safeTitle;
    const initialsText = initials(safeTitle) || "WG";
    const palette = ["#165DFF", "#8B5CF6", "#00A896", "#E85D3F", "#D9468F", "#D9A400"];
    let hash = 0; for (const ch of safeTitle) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    const accent = palette[hash % palette.length];
    const escaped = value => String(value).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\"/g,"&quot;").replace(/'/g,"&apos;");
    const tag = (tags || []).slice(0, 2).join(" / ") || "BROWSER GAME";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#101114"/><stop offset="1" stop-color="#292c34"/></linearGradient><pattern id="p" width="44" height="44" patternUnits="userSpaceOnUse"><path d="M44 0H0V44" fill="none" stroke="#ffffff" stroke-opacity=".08"/></pattern></defs><rect width="600" height="800" fill="url(#g)"/><rect width="600" height="800" fill="url(#p)"/><circle cx="${110 + hash%360}" cy="${190 + (hash>>3)%260}" r="190" fill="${accent}" opacity=".9"/><circle cx="${450 - hash%180}" cy="${510 + (hash>>5)%100}" r="170" fill="#090a0c" opacity=".78"/><path d="M0 570L600 280V800H0Z" fill="#000" opacity=".35"/><rect x="36" y="36" width="528" height="728" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width="2"/><text x="58" y="88" font-family="Arial,Helvetica,sans-serif" font-size="18" font-weight="800" letter-spacing="5" fill="#fff">WEBARCADE</text><text x="58" y="420" font-family="Arial,Helvetica,sans-serif" font-size="118" font-weight="900" letter-spacing="-8" fill="#fff">${escaped(initialsText.slice(0,4))}</text><text x="58" y="520" font-family="Arial,Helvetica,sans-serif" font-size="38" font-weight="900" fill="#fff">${escaped(shortTitle)}</text><text x="60" y="562" font-family="Arial,Helvetica,sans-serif" font-size="16" font-weight="700" letter-spacing="2" fill="#ddd">${escaped(tag.toUpperCase().slice(0,28))}</text><rect x="58" y="700" width="90" height="8" fill="${accent}"/><text x="542" y="714" text-anchor="end" font-family="Arial,Helvetica,sans-serif" font-size="14" letter-spacing="3" fill="#fff">GAME FILE / ${String(hash%999).padStart(3,"0")}</text></svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  function showToast(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
  }

  function currentGames() {
    const query = $("#search").value.trim().toLowerCase();
    let games = [...library.games];
    const collectionFilter = $("#collection-filter")?.value || "";
    if (collectionFilter) games = games.filter(game => game.collectionId === collectionFilter);
    if (currentView === "details") return [];
    if (currentView === "favorites" || currentFilter === "favorites") games = games.filter(game => game.favorite);
    if (currentView === "recent") games = games.filter(game => game.lastPlayedAt).sort((a, b) => new Date(b.lastPlayedAt) - new Date(a.lastPlayedAt));
    if (currentView === "collection") games = games.filter(game => game.collectionId === currentCollection);
    if (query) games = games.filter(game => [game.title, game.description, ...(game.tags || []), library.collections.find(c => c.id === game.collectionId)?.name || ""].join(" ").toLowerCase().includes(query));
    const sort = $("#sort-select").value;
    if (sort === "title") games.sort((a, b) => a.title.localeCompare(b.title));
    if (sort === "added") games.sort((a, b) => new Date(b.addedAt || 0) - new Date(a.addedAt || 0));
    if (sort === "recent") games.sort((a, b) => new Date(b.lastPlayedAt || 0) - new Date(a.lastPlayedAt || 0));
    return games;
  }

  function getAccentInk(hex) {
    const rgb = hex.match(/[0-9a-f]{2}/gi).map(value => parseInt(value, 16) / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) > 0.42 ? "#171717" : "#FFFFFF";
  }

  function setAccentColor(value) {
    if (!/^#[0-9a-fA-F]{6}$/.test(value)) {
      $("#accent-error").textContent = "Enter a valid HEX color, such as #165DFF.";
      return false;
    }
    library.settings.accentColor = value.toUpperCase();
    $("#accent-error").textContent = "";
    saveLibrary();
    render();
    return true;
  }

  function render() {
    renderCollections();
    const theme = library.settings?.theme || "light";
    document.body.dataset.theme = theme;
    const accentColor = /^#[0-9a-fA-F]{6}$/.test(library.settings?.accentColor || "") ? library.settings.accentColor : "#165DFF";
    document.documentElement.style.setProperty("--accent", accentColor);
    document.documentElement.style.setProperty("--accent-ink", getAccentInk(accentColor));
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#090a0b" : accentColor);
    $("#theme-select").value = theme;
    $("#density-select").value = library.settings?.density || "compact";
    if ($("#accent-hex")) $("#accent-hex").value = accentColor;
    if ($("#accent-color-picker")) $("#accent-color-picker").value = accentColor.toLowerCase();
    $$(".accent-swatch").forEach(swatch => swatch.setAttribute("aria-pressed", String(swatch.dataset.accent.toUpperCase() === accentColor.toUpperCase())));
    $("#all-count").textContent = library.games.length;
    const sampleButton = $("#reset-demo-button");
    if (sampleButton) {
      const hasGames = library.games.length > 0;
      sampleButton.disabled = hasGames;
      sampleButton.setAttribute("aria-disabled", String(hasGames));
      sampleButton.title = hasGames ? "Restore sample games is available only when your library is empty." : "Restore the starter sample games.";
    }
    const games = currentGames();
    const visibleIds = new Set(games.map(game => game.id));
    for (const id of selectedIds) if (!visibleIds.has(id)) selectedIds.delete(id);
    const grid = $("#game-grid"), list = $("#game-list");
    const cardMarkup = game => {
      const cover = game.coverRemoved ? `<div class="cover-placeholder"><strong>NO COVER</strong><small>ARTWORK REMOVED</small></div>` : `<img src="${escapeHtml(game.coverData || generateCustomCover(game.title, game.tags))}" alt="${escapeHtml(game.title)} cover">`;
      const tags = (game.tags || []).slice(0, 2).join(" · ") || "Browser game";
      return `<article class="game-card" data-id="${escapeHtml(game.id)}">${selectionMarkup(game)}<button class="cover-button" data-action="details" data-id="${escapeHtml(game.id)}" aria-label="View ${escapeHtml(game.title)} details">${cover}</button><button class="favorite-toggle ${game.favorite ? "is-favorite" : ""}" data-action="favorite" data-id="${escapeHtml(game.id)}" title="${game.favorite ? "Remove favorite" : "Add favorite"}" aria-label="${game.favorite ? "Remove from favorites" : "Add to favorites"}">${game.favorite ? "★" : "☆"}</button><div class="game-title-row"><button class="game-title" data-action="details" data-id="${escapeHtml(game.id)}">${escapeHtml(game.title)}</button><button class="card-menu" data-action="edit" data-id="${escapeHtml(game.id)}" aria-label="Edit ${escapeHtml(game.title)}">···</button></div><div class="game-meta">${escapeHtml(tags)}</div></article>`;
    };
    grid.innerHTML = games.map(cardMarkup).join("");
    grid.classList.toggle("comfortable", (library.settings?.density || "compact") === "comfortable");
    const mode = library.settings?.viewMode || "grid";
    grid.hidden = games.length === 0 || mode !== "grid";
    list.hidden = games.length === 0 || mode !== "list";
    list.innerHTML = games.map(game => `<article class="list-card" data-action="details" data-id="${escapeHtml(game.id)}" tabindex="0">${selectionMarkup(game)}${game.coverRemoved ? `<div class="list-cover cover-placeholder">—</div>` : `<img class="list-cover" src="${escapeHtml(game.coverData || generateCustomCover(game.title, game.tags))}" alt="" onerror="this.style.display='none'">`}<div class="list-info"><div class="list-title">${escapeHtml(game.title)}</div><div class="list-tags">${escapeHtml((game.tags || []).join(" · ") || "Browser game")} · ${escapeHtml(library.collections.find(c=>c.id===game.collectionId)?.name || "Unsorted")}</div></div><div class="list-actions"><button data-action="favorite" data-id="${escapeHtml(game.id)}" aria-label="Toggle favorite">${game.favorite ? "★" : "☆"}</button><button class="edit-action" data-action="edit" data-id="${escapeHtml(game.id)}">Edit</button></div></article>`).join("");
    updateSelectionUI();
    $("#empty-state").hidden = games.length > 0;
    $("#empty-title").textContent = library.games.length ? "Nothing here. Yet." : "Your next favorite is one click away.";
    $("#empty-copy").textContent = library.games.length ? "Try changing your search or filters, or add a new game." : "Build a personal arcade of the browser games you love.";
    $("#empty-add-button").textContent = library.games.length ? "＋ Add game" : "＋ Add your first game";
    const title = currentView === "favorites" ? "Favorites" : currentView === "recent" ? "Recently played" : currentView === "collection" ? (library.collections.find(c => c.id === currentCollection)?.name || "Collection") : "All games";
    $("#view-title").textContent = title;
    $("#page-heading").innerHTML = `${escapeHtml(title === "All games" ? "Your Library" : title)}<span class="period">.</span>`;
    $("#library-summary").textContent = `${games.length} ${games.length === 1 ? "title" : "titles"} in your collection.`;
    $("#results-label").textContent = currentView === "favorites" ? "YOUR FAVORITES" : currentView === "recent" ? "RECENTLY PLAYED" : currentView === "collection" ? "COLLECTION" : "ALL TITLES";
    $$(".nav-item[data-view]").forEach(button => button.classList.toggle("active", button.dataset.view === currentView));
    $$(".view-button").forEach(button => button.classList.toggle("active", button.id === (mode === "grid" ? "grid-view-button" : "list-view-button")));
    const collapsed = Boolean(library.settings?.sidebarCollapsed);
    $(".app-shell").classList.toggle("sidebar-collapsed", collapsed && window.innerWidth > 650);
    $("#sidebar-toggle").textContent = collapsed ? "⇥" : "⇤";
    $("#sidebar-toggle").title = collapsed ? "Expand sidebar" : "Collapse sidebar";
  }

  let selectedGameId = "";
  function showDetails(id) {
    const game = library.games.find(item => item.id === id);
    if (!game) return;
    selectedGameId = id;
    $("#details-screen").hidden = false;
    $("#details-screen").classList.add("is-open");
    $("#details-screen").setAttribute("aria-hidden", "false");
    $("#details-backdrop").hidden = false;
    requestAnimationFrame(() => $("#details-backdrop").classList.add("is-visible"));
    const cover = game.coverRemoved ? `<div class="cover-placeholder detail-cover-placeholder"><strong>NO COVER</strong><small>ARTWORK REMOVED</small></div>` : `<img class="detail-cover" src="${escapeHtml(game.coverData || generateCustomCover(game.title, game.tags))}" alt="${escapeHtml(game.title)} cover">`;
    const tags = (game.tags || []).map(tag => `<span class="tag-pill">${escapeHtml(tag)}</span>`).join("");
    const collection = library.collections.find(c => c.id === game.collectionId)?.name || "Unsorted";
    const screenshots = Array.isArray(game.screenshots) ? game.screenshots : [];
    $("#details-content").innerHTML = `<div class="detail-hero"><div class="detail-cover-wrap">${cover}<button class="media-remove-button cover-remove-button" data-detail-action="remove-cover" data-id="${escapeHtml(game.id)}" ${game.coverRemoved ? "disabled" : ""}>Remove cover</button></div><div class="detail-copy"><p class="eyebrow">GAME PROFILE <span class="eyebrow-slash">/ WEBARCADE</span></p><h1>${escapeHtml(game.title)}<span class="period">.</span></h1><p class="detail-description">${escapeHtml(game.description || "No description yet. Add a few words about this game to make it your own.")}</p><div class="detail-tags">${tags || '<span class="tag-pill">Browser game</span>'}</div><div class="detail-actions"><button class="primary-button" data-detail-action="launch" data-id="${escapeHtml(game.id)}">↗ &nbsp; Launch game</button><button class="secondary-button" data-detail-action="favorite" data-id="${escapeHtml(game.id)}">${game.favorite ? "★ Favorited" : "☆ Add favorite"}</button><button class="secondary-button" data-detail-action="edit" data-id="${escapeHtml(game.id)}">✎ Edit details</button><button class="danger-button" data-detail-action="delete" data-id="${escapeHtml(game.id)}">Delete game</button></div></div></div><div class="detail-metadata"><div class="metadata-cell"><div class="metadata-label">COLLECTION</div><div class="metadata-value">${escapeHtml(collection)}</div></div><div class="metadata-cell"><div class="metadata-label">PLAY HISTORY</div><div class="metadata-value">${game.playCount || 0} launches${game.lastPlayedAt ? ` · Last played ${new Date(game.lastPlayedAt).toLocaleDateString()}` : " · Not played yet"}</div></div><div class="metadata-cell" style="grid-column:1/-1"><div class="metadata-label">GAME SOURCE</div><div class="metadata-value">${game.sourceType === "html" ? `HTML FILE · ${escapeHtml(game.htmlFilename || "Attached game")}` : `URL · ${escapeHtml(game.url || "")}`}</div>${game.sourceType === "url" ? `<div class="url-row"><div class="metadata-value">${escapeHtml(game.url || "")}</div><button data-detail-action="copy" data-id="${escapeHtml(game.id)}">Copy URL</button></div>` : `<p class="field-help">The HTML source is stored in this library and included in JSON backups.</p>`}</div></div><div class="section-heading"><h2>Screenshots</h2><p>${screenshots.length ? `${screenshots.length} images` : "A closer look at the game"}</p></div>${screenshots.length ? `<div class="screenshot-strip">${screenshots.map((src,i)=>`<div class="screenshot-media-item"><button class="screenshot-thumb" data-detail-action="screenshot" data-index="${i}" aria-label="View screenshot ${i+1}"><img src="${escapeHtml(src)}" alt="${escapeHtml(game.title)} screenshot ${i+1}"></button><button class="media-remove-button" data-detail-action="remove-screenshot" data-index="${i}" data-id="${escapeHtml(game.id)}">Remove</button></div>`).join("")}</div>` : `<div class="screenshot-empty">No screenshots added yet. Edit this game to add your own artwork.</div>`}`;
    $("#details-screen").querySelector(".details-panel-header").scrollIntoView({block:"nearest"});
  }
  function launchGameWindow(game) {
    game.lastPlayedAt = new Date().toISOString();
    game.playCount = (game.playCount || 0) + 1;
    saveLibrary();

    const width = Math.max(800, window.screen?.availWidth || 1280);
    const height = Math.max(600, window.screen?.availHeight || 800);
    const features = `popup=yes,width=${width},height=${height},left=0,top=0`;

    if (game.sourceType === "html") {
      if (typeof game.htmlContent !== "string" || !game.htmlContent.trim()) {
        showToast("This game has no attached HTML file. Edit the game and attach one.");
        return;
      }

      // Run uploaded game code in a sandboxed iframe without same-origin access.
      // This keeps the uploaded document separate from the WebArcade library.
      const popup = window.open("", "_blank", features);
      if (!popup) {
        showToast("The browser blocked the game window. Allow pop-ups for WebArcade and try again.");
        return;
      }

      const escapeAttribute = value => String(value)
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      popup.document.open();
      popup.document.write(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(game.title)}</title>
<style>html,body{margin:0;width:100%;height:100%;overflow:hidden}iframe{display:block;width:100%;height:100%;border:0}</style>
</head><body><iframe title="${escapeHtml(game.title)}" sandbox="allow-scripts allow-forms allow-pointer-lock allow-downloads" allow="fullscreen; autoplay; gamepad" srcdoc="${escapeAttribute(game.htmlContent)}"></iframe></body></html>`);
      popup.document.close();
      try { popup.focus(); } catch (_) {}
      showToast("HTML game launched in a sandboxed window.");
      return;
    }

    const url = safeUrl(game.url);
    if (!url) { showToast("This game has an invalid URL."); return; }
    const gameWindow = window.open(url, "_blank", features);
    if (!gameWindow) {
      showToast("The browser blocked the game window. Allow pop-ups for WebArcade and try again.");
      return;
    }
    try { gameWindow.focus(); } catch (_) {}
    showToast("Game launched in a separate window. Press F11 for true fullscreen if needed.");
  }

  function backToLibrary() {
    selectedGameId = "";
    const panel = $("#details-screen");
    panel.classList.remove("is-open");
    panel.setAttribute("aria-hidden", "true");
    $("#details-backdrop").classList.remove("is-visible");
    window.setTimeout(() => {
      if (!selectedGameId) { panel.hidden = true; $("#details-backdrop").hidden = true; }
    }, 240);
  }
  $("#details-content").addEventListener("click", async event => {
    const button = event.target.closest("[data-detail-action]"); if (!button) return;
    const game = library.games.find(item=>item.id===button.dataset.id) || library.games.find(item=>item.id===selectedGameId); if (!game) return;
    const action = button.dataset.detailAction;
    if (action === "launch") { launchGameWindow(game); showDetails(game.id); }
    if (action === "favorite") { game.favorite=!game.favorite; saveLibrary(); showDetails(game.id); }
    if (action === "edit") openGameDialog(game);
    if (action === "delete") { await deleteGameById(game.id); return; }
    if (action === "copy" && game.sourceType !== "html") { try { await navigator.clipboard.writeText(game.url); showToast("URL copied."); } catch { showToast("Copy isn't available in this browser."); } }
    if (action === "screenshot") { const src=game.screenshots?.[Number(button.dataset.index)]; if(src) { $("#lightbox-image").src=src; $("#lightbox").showModal(); } }
    if (action === "remove-cover") {
      if (!await confirmCoverRemoval(game.title)) return;
      const previousCoverData = game.coverData;
      const previousCoverRemoved = game.coverRemoved;
      // Removing an uploaded/custom cover should fall back to WebArcade's
      // generated artwork for blank covers, not create a permanent no-cover state.
      game.coverData = "";
      game.coverRemoved = false;
      const saved = await saveLibrary();
      if (!saved) {
        game.coverData = previousCoverData;
        game.coverRemoved = previousCoverRemoved;
        showToast("Could not remove cover because the change could not be saved.");
        return;
      }
      render();
      showDetails(game.id);
      showToast("Cover removed. Generated artwork is now being used.");
    }
    if (action === "remove-screenshot") { const index=Number(button.dataset.index); if (!Array.isArray(game.screenshots) || !game.screenshots[index]) return; const previous = [...game.screenshots]; game.screenshots.splice(index,1); if (!await saveLibrary()) { game.screenshots = previous; return; } render(); showDetails(game.id); showToast("Screenshot removed."); }
  });

  function renderCollections() {
    $("#collection-list").innerHTML = library.collections.map(collection =>
      `<div class="collection-nav-row"><button class="nav-item ${currentView === "collection" && currentCollection === collection.id ? "active" : ""}" data-collection="${escapeHtml(collection.id)}"><span>▧</span><span class="nav-text">${escapeHtml(collection.name)}</span><span class="nav-count">${library.games.filter(g => g.collectionId === collection.id).length}</span></button><button class="collection-manage" data-manage-collection="${escapeHtml(collection.id)}" aria-label="Edit ${escapeHtml(collection.name)} collection" title="Edit collection">···</button></div>`
    ).join("");
    $("#game-collection").innerHTML = `<option value="">None</option>` + library.collections.map(collection => `<option value="${escapeHtml(collection.id)}">${escapeHtml(collection.name)}</option>`).join("");
    const filter = $("#collection-filter"), selected = filter.value;
    filter.innerHTML = `<option value="">All collections</option>` + library.collections.map(collection => `<option value="${escapeHtml(collection.id)}">${escapeHtml(collection.name)}</option>`).join("");
    filter.value = selected;
  }

  function openGameDialog(game = null) {
    $("#game-form").reset();
    $("#form-error").textContent = "";
    $("#game-id").value = game?.id || "";
    $("#dialog-title").textContent = game ? "Edit game" : "Add a game";
    $("#game-title").value = game?.title || "";
    $("#game-source-type").value = game?.sourceType === "html" ? "html" : "url";
    $("#game-url").value = game?.url || "";
    $("#game-html-file").value = "";
    $("#game-html-status").textContent = game?.sourceType === "html"
      ? `Attached: ${game.htmlFilename || "HTML game"}${game.htmlContent ? ` · ${(new Blob([game.htmlContent]).size / 1024).toFixed(1)} KB` : ""}. Choose another file to replace it.`
      : "Choose a standalone .html file. Its contents will be stored with this game and included in backups.";
    updateGameSourceFields();
    $("#game-description").value = game?.description || "";
    $("#game-tags").value = (game?.tags || []).join(", ");
    $("#game-collection").value = game?.collectionId || "";
    $("#game-favorite").checked = Boolean(game?.favorite);
    $("#delete-game-button").hidden = !game;
    $("#game-dialog").showModal();
    $("#game-title").focus();
  }

  function updateGameSourceFields() {
    const isHtml = $("#game-source-type").value === "html";
    $("#game-url-field").hidden = isHtml;
    $("#game-html-field").hidden = !isHtml;
    $("#game-url").required = !isHtml;
  }

  $("#game-source-type").addEventListener("change", updateGameSourceFields);

  async function readHtmlGame(file) {
    if (!file) return null;
    if (!/\.html?$/i.test(file.name) && file.type !== "text/html") {
      throw new Error("Please choose an .html file.");
    }
    const content = await file.text();
    if (!content.trim()) throw new Error("That HTML file is empty.");
    return { content, filename: file.name };
  }

  async function readCover(file) {
    if (!file) return "";
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) throw new Error("Please choose a JPG, PNG, WEBP, or GIF image.");
    if (file.size > 2 * 1024 * 1024) throw new Error("Please choose a cover smaller than 2 MB.");
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Could not read that image."));
      reader.readAsDataURL(file);
    });
  }

  $("#game-form").addEventListener("submit", async event => {
    event.preventDefault();
    const title = $("#game-title").value.trim();
    const sourceType = $("#game-source-type").value;
    const url = sourceType === "url" ? safeUrl($("#game-url").value.trim()) : "";
    if (!title) return $("#form-error").textContent = "Enter a title.";
    if (sourceType === "url" && !url) return $("#form-error").textContent = "Enter a valid http:// or https:// URL.";
    const existingId = $("#game-id").value;
    const existing = library.games.find(game => game.id === existingId);
    const htmlFile = $("#game-html-file").files[0];
    let htmlContent = sourceType === "html" ? (existing?.sourceType === "html" ? existing.htmlContent || "" : "") : "";
    let htmlFilename = sourceType === "html" ? (existing?.sourceType === "html" ? existing.htmlFilename || "" : "") : "";
    try {
      if (sourceType === "html" && htmlFile) {
        const htmlData = await readHtmlGame(htmlFile);
        htmlContent = htmlData.content;
        htmlFilename = htmlData.filename;
      }
      if (sourceType === "html" && !htmlContent) {
        throw new Error("Choose an HTML file before saving this game.");
      }
    } catch (error) {
      return $("#form-error").textContent = error.message;
    }
    const file = $("#game-cover").files[0];
    let coverData = existing?.coverData || (existing?.coverRemoved ? "" : generateCustomCover(title, $("#game-tags").value.split(",").map(tag => tag.trim()).filter(Boolean)));
    let coverRemoved = Boolean(existing?.coverRemoved);
    try { if (file) { coverData = await readCover(file); coverRemoved = false; } }
    catch (error) { return $("#form-error").textContent = error.message; }
    let screenshots = existing?.screenshots || [];
    try {
      const files = [...$("#game-screenshots").files];
      if (files.length > 8) throw new Error("Choose up to 8 screenshots.");
      if (files.some(f => f.size > 2 * 1024 * 1024)) throw new Error("Each screenshot must be smaller than 2 MB.");
      if (files.length) screenshots = await Promise.all(files.map(readCover));
    } catch (error) { return $("#form-error").textContent = error.message; }

    const game = {
      id: existingId || makeId(title),
      title, url,
      sourceType,
      htmlContent,
      htmlFilename,
      description: $("#game-description").value.trim(),
      tags: $("#game-tags").value.split(",").map(tag => tag.trim()).filter(Boolean).slice(0, 20),
      collectionId: $("#game-collection").value,
      coverData,
      coverRemoved,
      screenshots,
      favorite: $("#game-favorite").checked,
      addedAt: existing?.addedAt || new Date().toISOString(),
      lastPlayedAt: existing?.lastPlayedAt || null,
      playCount: existing?.playCount || 0
    };
    const previousGames = [...library.games];
    if (existing) library.games = library.games.map(item => item.id === existingId ? game : item);
    else library.games.push(game);
    if (!await saveLibrary()) {
      library.games = previousGames;
      return $("#form-error").textContent = "Could not save this game. Your previous library is unchanged; export a backup and try again.";
    }
    $("#game-dialog").close();
    render();
    if (selectedGameId === game.id) showDetails(game.id);
    showToast(existing ? "Game updated." : "Game added to your library.");
  });

  // In-app confirmation is reliable even when the browser suppresses confirm().
  function confirmGameDeletion(title) {
    return new Promise(resolve => {
      let dialog = $("#delete-confirm-dialog");
      if (!dialog) {
        dialog = document.createElement("dialog");
        dialog.id = "delete-confirm-dialog";
        dialog.className = "modal compact-modal";
        dialog.innerHTML = `
          <div class="modal-header">
            <div><p class="eyebrow">CONFIRM DELETION</p><h2>Delete this game?</h2></div>
            <button type="button" class="icon-button" data-delete-cancel aria-label="Cancel">×</button>
          </div>
          <p id="delete-confirm-message" class="modal-intro"></p>
          <div class="modal-actions"><span class="action-spacer"></span>
            <button type="button" class="secondary-button" data-delete-cancel>Cancel</button>
            <button type="button" class="danger-button" data-delete-confirm>Delete game</button>
          </div>`;
        document.body.appendChild(dialog);
      }
      $("#delete-confirm-message").textContent = `Are you sure you want to delete “${title}”? This cannot be undone unless you have a backup.`;
      const finish = value => {
        if (dialog.open) dialog.close();
        dialog.removeEventListener("click", onClick);
        dialog.removeEventListener("cancel", onCancel);
        resolve(value);
      };
      const onClick = event => {
        if (event.target.closest("[data-delete-confirm]")) finish(true);
        else if (event.target.closest("[data-delete-cancel]")) finish(false);
      };
      const onCancel = () => finish(false);
      dialog.addEventListener("click", onClick);
      dialog.addEventListener("cancel", onCancel);
      if (!dialog.open) dialog.showModal();
    });
  }

  function confirmCoverRemoval(title) {
    return new Promise(resolve => {
      let dialog = $("#cover-remove-confirm-dialog");
      if (!dialog) {
        dialog = document.createElement("dialog");
        dialog.id = "cover-remove-confirm-dialog";
        dialog.className = "modal compact-modal";
        dialog.innerHTML = `
          <div class="modal-header">
            <div><p class="eyebrow">COVER ARTWORK</p><h2>Remove this cover?</h2></div>
            <button type="button" class="icon-button" data-cover-cancel aria-label="Cancel">×</button>
          </div>
          <p id="cover-remove-confirm-message" class="modal-intro"></p>
          <div class="modal-actions"><span class="action-spacer"></span>
            <button type="button" class="secondary-button" data-cover-cancel>Cancel</button>
            <button type="button" class="danger-button" data-cover-confirm>Remove cover</button>
          </div>`;
        document.body.appendChild(dialog);
      }
      $("#cover-remove-confirm-message").textContent = `Remove the current cover for “${title}”? WebArcade will show its generated custom cover instead.`;
      const finish = value => {
        if (dialog.open) dialog.close();
        dialog.removeEventListener("click", onClick);
        dialog.removeEventListener("cancel", onCancel);
        resolve(value);
      };
      const onClick = event => {
        if (event.target.closest("[data-cover-confirm]")) finish(true);
        else if (event.target.closest("[data-cover-cancel]")) finish(false);
      };
      const onCancel = () => finish(false);
      dialog.addEventListener("click", onClick);
      dialog.addEventListener("cancel", onCancel);
      if (!dialog.open) dialog.showModal();
    });
  }

  async function deleteGameById(id) {
    const game = library.games.find(item => item.id === id);
    if (!game) { showToast("Game could not be found. Refresh and try again."); return false; }
    if (!await confirmGameDeletion(game.title)) return false;
    const previousGames = library.games;
    library.games = previousGames.filter(item => item.id !== id);
    if (!await saveLibrary()) {
      library.games = previousGames;
      render();
      showToast("Delete failed: browser storage could not save the change.");
      return false;
    }
    if (selectedGameId === id) backToLibrary();
    if ($("#game-dialog").open) $("#game-dialog").close();
    render();
    showToast(`“${game.title}” deleted.`);
    return true;
  }

  $("#delete-game-button").addEventListener("click", async event => {
    event.preventDefault();
    event.stopPropagation();
    const id = $("#game-id").value;
    if (!id) { showToast("Open an existing game to delete it."); return; }
    await deleteGameById(id);
  });

  $("#game-grid").addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (selectionMode) return;
    if (!button) return;
    const game = library.games.find(item => item.id === button.dataset.id);
    if (!game) return;
    if (button.dataset.action === "details") { showDetails(game.id); }
    else if (button.dataset.action === "favorite") {
      game.favorite = !game.favorite;
      saveLibrary();
      render();
    } else if (button.dataset.action === "edit") {
      openGameDialog(game);
    } else if (button.dataset.action === "launch") {
      launchGameWindow(game);
      render();
    }
  });

  $$(".nav-item[data-view]").forEach(button => button.addEventListener("click", () => {
    backToLibrary();
    currentView = button.dataset.view;
    currentCollection = "";
    currentFilter = "all";
    render();
  }));

  $$(".chip").forEach(button => button.addEventListener("click", () => {
    currentFilter = button.dataset.filter;
    if (currentFilter === "favorites") currentView = "favorites";
    else if (currentView === "favorites") currentView = "all";
    render();
  }));
  $("#search").addEventListener("input", render);
  $("#collection-filter").addEventListener("change", render);
  $("#grid-view-button").addEventListener("click", () => { library.settings.viewMode = "grid"; saveLibrary(); render(); });
  $("#list-view-button").addEventListener("click", () => { library.settings.viewMode = "list"; saveLibrary(); render(); });
  $("#theme-toggle").addEventListener("click", () => { library.settings.theme = library.settings.theme === "dark" ? "light" : "dark"; saveLibrary(); render(); });
  $("#theme-select").addEventListener("change", event => { library.settings.theme = event.target.value; saveLibrary(); render(); });
  $("#density-select").addEventListener("change", event => { library.settings.density = event.target.value; saveLibrary(); render(); });
  $$(".accent-swatch").forEach(swatch => swatch.addEventListener("click", () => setAccentColor(swatch.dataset.accent)));
  $("#accent-hex").addEventListener("change", event => setAccentColor(event.target.value.trim()));
  $("#accent-hex").addEventListener("keydown", event => { if (event.key === "Enter") { event.preventDefault(); setAccentColor(event.target.value.trim()); } });
  $("#accent-color-picker").addEventListener("input", event => setAccentColor(event.target.value));
  $("#accent-reset").addEventListener("click", () => setAccentColor("#165DFF"));
  $("#sidebar-toggle").addEventListener("click", () => {
    if (window.innerWidth <= 650) {
      const sidebar = $(".sidebar");
      const isOpen = sidebar.classList.toggle("mobile-open");
      $("#sidebar-toggle").textContent = isOpen ? "×" : "☰";
      $("#sidebar-toggle").title = isOpen ? "Close sidebar" : "Open sidebar";
      $("#sidebar-toggle").setAttribute("aria-label", $("#sidebar-toggle").title);
      return;
    }
    library.settings.sidebarCollapsed = !library.settings.sidebarCollapsed;
    saveLibrary();
    render();
  });
  $("#sidebar-settings").addEventListener("click", () => { $(".sidebar").classList.remove("mobile-open"); $("#sidebar-toggle").textContent = "☰"; $("#sidebar-toggle").title = "Open sidebar"; $("#tools-dialog").showModal(); });
  $("#back-to-library").addEventListener("click", backToLibrary);
  $("#details-backdrop").addEventListener("click", backToLibrary);
  document.addEventListener("keydown", event => { if (event.key === "Escape" && selectedGameId) backToLibrary(); });
  $("#game-list").addEventListener("click", event => { if (selectionMode) return; const action = event.target.closest("[data-action]"); if (!action) return; if (action.dataset.action === "details") showDetails(action.dataset.id); else { const game = library.games.find(g=>g.id===action.dataset.id); if (!game) return; if (action.dataset.action === "edit") openGameDialog(game); if (action.dataset.action === "favorite") { game.favorite=!game.favorite; saveLibrary(); render(); } } });
  $("#game-list").addEventListener("keydown", event => { if ((event.key === "Enter" || event.key === " ") && event.target.matches(".list-card")) { event.preventDefault(); if (selectionMode) toggleSelected(event.target.dataset.id); else showDetails(event.target.dataset.id); } });
  $("#sort-select").addEventListener("change", event => { library.settings.sort = event.target.value; saveLibrary(); render(); });
  $("#add-game-button").addEventListener("click", () => openGameDialog());
  $("#empty-add-button").addEventListener("click", () => openGameDialog());
  $("#settings-button").addEventListener("click", () => $("#tools-dialog").showModal());
  function openCollectionDialog(collection = null) {
    $("#collection-form").reset();
    $("#collection-id").value = collection?.id || "";
    $("#collection-dialog-title").textContent = collection ? "Edit collection" : "New collection";
    $("#save-collection-button").textContent = collection ? "Save changes" : "Create";
    $("#delete-collection-button").hidden = !collection;
    $("#collection-name").value = collection?.name || "";
    $("#collection-dialog").showModal();
    $("#collection-name").focus();
  }
  $("#add-collection").addEventListener("click", () => openCollectionDialog());
  $("#collection-list").addEventListener("click", event => {
    const manage = event.target.closest("[data-manage-collection]");
    if (manage) {
      event.stopPropagation();
      const collection = library.collections.find(c => c.id === manage.dataset.manageCollection);
      if (collection) openCollectionDialog(collection);
      return;
    }
    const button = event.target.closest("[data-collection]");
    if (!button) return;
    backToLibrary(); currentView = "collection"; currentCollection = button.dataset.collection; currentFilter = "all"; render();
  });
  $("#collection-form").addEventListener("submit", async event => {
    event.preventDefault();
    const name = $("#collection-name").value.trim();
    const existingId = $("#collection-id").value;
    if (!name) return;
    if (library.collections.some(c => c.name.toLowerCase() === name.toLowerCase() && c.id !== existingId)) return showToast("That collection already exists.");
    const previousCollections = library.collections.map(item => ({ ...item }));
    const previousView = currentView;
    const previousCollection = currentCollection;
    if (existingId) {
      const collection = library.collections.find(c => c.id === existingId);
      if (!collection) return;
      collection.name = name;
    } else {
      const id = `collection-${Date.now().toString(36)}`;
      library.collections.push({ id, name });
      currentView = "collection"; currentCollection = id;
    }
    if (!await saveLibrary()) {
      library.collections = previousCollections;
      currentView = previousView;
      currentCollection = previousCollection;
      render();
      return;
    }
    $("#collection-dialog").close(); render();
    showToast(existingId ? "Collection renamed." : "Collection created.");
  });

  function confirmCollectionDeletion(name) {
    return new Promise(resolve => {
      let dialog = $("#collection-delete-confirm-dialog");
      if (!dialog) {
        dialog = document.createElement("dialog");
        dialog.id = "collection-delete-confirm-dialog";
        dialog.className = "modal compact-modal";
        dialog.innerHTML = `
          <div class="modal-header">
            <div><p class="eyebrow">CONFIRM DELETION</p><h2>Delete this collection?</h2></div>
            <button type="button" class="icon-button" data-collection-cancel aria-label="Cancel">×</button>
          </div>
          <p id="collection-delete-confirm-message" class="modal-intro"></p>
          <div class="modal-actions"><span class="action-spacer"></span>
            <button type="button" class="secondary-button" data-collection-cancel>Cancel</button>
            <button type="button" class="danger-button" data-collection-confirm>Delete collection</button>
          </div>`;
        document.body.appendChild(dialog);
      }
      dialog.querySelector("#collection-delete-confirm-message").textContent = `Delete “${name}”? Games in this collection will stay in your library but become unassigned.`;
      const finish = value => {
        if (dialog.open) dialog.close();
        dialog.removeEventListener("click", onClick);
        dialog.removeEventListener("cancel", onCancel);
        resolve(value);
      };
      const onClick = event => {
        if (event.target.closest("[data-collection-confirm]")) finish(true);
        else if (event.target.closest("[data-collection-cancel]")) finish(false);
      };
      const onCancel = () => finish(false);
      dialog.addEventListener("click", onClick);
      dialog.addEventListener("cancel", onCancel);
      if (!dialog.open) dialog.showModal();
    });
  }

  $("#delete-collection-button").addEventListener("click", async () => {
    const id = $("#collection-id").value;
    const collection = library.collections.find(c => c.id === id);
    if (!collection || !await confirmCollectionDeletion(collection.name)) return;
    const previousCollections = library.collections;
    const previousAssignments = library.games.map(game => [game.id, game.collectionId]);
    library.collections = previousCollections.filter(c => c.id !== id);
    library.games.forEach(game => { if (game.collectionId === id) game.collectionId = ""; });
    if (!await saveLibrary()) {
      library.collections = previousCollections;
      const assignments = new Map(previousAssignments);
      library.games.forEach(game => { game.collectionId = assignments.get(game.id) ?? game.collectionId; });
      render();
      showToast("Delete failed: browser storage could not save the change.");
      return;
    }
    if (currentView === "collection" && currentCollection === id) { currentView = "all"; currentCollection = ""; }
    $("#collection-dialog").close(); render(); showToast("Collection deleted. Games were kept.");
  });

  $$("[data-close]").forEach(button => button.addEventListener("click", () => {
    const dialog = document.getElementById(button.dataset.close);
    if (dialog?.open) dialog.close();
  }));

  function selectionMarkup(game) {
    return selectionMode ? `<input class="game-select-checkbox" type="checkbox" data-select-game="${escapeHtml(game.id)}" aria-label="Select ${escapeHtml(game.title)}" ${selectedIds.has(game.id) ? "checked" : ""}>` : "";
  }

  function updateSelectionUI() {
    $("#bulk-toolbar").hidden = !selectionMode;
    const button = $("#select-games-button");
    button.textContent = selectionMode ? "Done selecting" : "Select games";
    button.setAttribute("aria-pressed", String(selectionMode));
    $("#library-screen").classList.toggle("selection-mode", selectionMode);
    $("#selection-count").textContent = `${selectedIds.size} selected`;
    $("#bulk-collection-button").disabled = !selectedIds.size;
    $("#bulk-delete-button").disabled = !selectedIds.size;
    $("#clear-selected-games").disabled = !selectedIds.size;
    $("#select-all-games").disabled = !currentGames().some(g => !selectedIds.has(g.id));
    $$('[data-select-game]').forEach(input => {
      input.checked = selectedIds.has(input.dataset.selectGame);
      input.closest("article").classList.toggle("is-selected", input.checked);
    });
  }

  function toggleSelected(id, checked = !selectedIds.has(id)) {
    if (!selectionMode || !library.games.some(g => g.id === id)) return;
    if (checked) selectedIds.add(id); else selectedIds.delete(id);
    updateSelectionUI();
  }

  $("#select-games-button").addEventListener("click", () => {
    selectionMode = !selectionMode;
    selectedIds.clear();
    if (selectionMode) backToLibrary();
    render();
  });
  $("#select-all-games").addEventListener("click", () => {
    currentGames().forEach(game => selectedIds.add(game.id));
    updateSelectionUI();
  });
  $("#clear-selected-games").addEventListener("click", () => { selectedIds.clear(); updateSelectionUI(); });
  for (const container of [$("#game-grid"), $("#game-list")]) {
    container.addEventListener("change", event => {
      if (event.target.matches("[data-select-game]")) toggleSelected(event.target.dataset.selectGame, event.target.checked);
    });
    container.addEventListener("click", event => {
      if (!selectionMode || event.target.closest("[data-select-game]")) return;
      const card = event.target.closest("article[data-id]");
      if (card) toggleSelected(card.dataset.id);
    });
  }
  let bulkTargets = [];
  let bulkSaving = false;
  const newCollectionOption = "__new_collection__";
  $("#bulk-collection-button").addEventListener("click", () => {
    bulkTargets = [...selectedIds];
    const select = $("#bulk-collection-select");
    select.replaceChildren(new Option("Choose a collection", "", true, true));
    select.options[0].disabled = true;
    library.collections.forEach((c, index) => select.add(new Option(c.name, String(index))));
    select.add(new Option("+ New collection", newCollectionOption));
    $("#bulk-collection-message").textContent = `Assign ${bulkTargets.length} selected game(s) to one collection. Games already in another collection will be moved.`;
    $("#bulk-collection-error").textContent = "";
    $("#bulk-new-collection-name").value = "";
    $("#bulk-new-collection-field").hidden = true;
    $("#bulk-new-collection-name").required = false;
    $("#bulk-collection-dialog").showModal();
  });
  $("#bulk-collection-select").addEventListener("change", event => {
    const isNew = event.target.value === newCollectionOption;
    $("#bulk-new-collection-field").hidden = !isNew;
    $("#bulk-new-collection-name").required = isNew;
    if (isNew) $("#bulk-new-collection-name").focus();
  });
  $("#bulk-collection-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (bulkSaving || !bulkTargets.length) return;
    const value = $("#bulk-collection-select").value;
    let collection = library.collections[Number(value)];
    const isNew = value === newCollectionOption;
    if (isNew) {
      const name = $("#bulk-new-collection-name").value.trim();
      if (!name || library.collections.some(c => c.name.toLowerCase() === name.toLowerCase())) {
        $("#bulk-collection-error").textContent = "Enter a new, unique collection name."; return;
      }
      let id = `collection-${Date.now().toString(36)}`;
      while (library.collections.some(c => c.id === id)) id += "-2";
      collection = { id, name };
    }
    if (!value || !collection) return;
    const previousGames = library.games, previousCollections = library.collections;
    const targets = new Set(bulkTargets);
    const count = previousGames.filter(g => targets.has(g.id)).length;
    bulkSaving = true;
    $("#bulk-collection-submit").disabled = true;
    if (isNew) library.collections = [...previousCollections, collection];
    library.games = previousGames.map(g => targets.has(g.id) ? { ...g, collectionId: collection.id } : g);
    const saved = await saveLibrary();
    bulkSaving = false;
    $("#bulk-collection-submit").disabled = false;
    if (!saved) {
      library.games = previousGames; library.collections = previousCollections;
      $("#bulk-collection-error").textContent = "Could not save changes. Please try again."; render(); return;
    }
    selectedIds.clear(); selectionMode = false;
    $("#bulk-collection-dialog").close(); render();
    showToast(`${count} game(s) added to ${collection.name}.`);
  });
  $("#bulk-delete-button").addEventListener("click", () => {
    bulkTargets = [...selectedIds];
    const games = library.games.filter(g => selectedIds.has(g.id));
    $("#bulk-delete-message").textContent = `Permanently delete ${games.length} selected game(s), including their artwork and uploaded files? This cannot be undone without a backup.`;
    $("#bulk-delete-list").replaceChildren(...games.map(game => { const li = document.createElement("li"); li.textContent = game.title; return li; }));
    $("#bulk-delete-dialog").showModal();
  });
  $("#bulk-delete-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (bulkSaving || !bulkTargets.length) return;
    const targets = new Set(bulkTargets), previousGames = library.games;
    bulkSaving = true; $("#bulk-delete-submit").disabled = true;
    library.games = previousGames.filter(g => !targets.has(g.id));
    const count = previousGames.length - library.games.length;
    const saved = await saveLibrary();
    bulkSaving = false; $("#bulk-delete-submit").disabled = false;
    if (!saved) { library.games = previousGames; render(); return; }
    if (targets.has(selectedGameId)) backToLibrary();
    selectedIds.clear(); selectionMode = false;
    $("#bulk-delete-dialog").close(); render();
    showToast(`${count} game(s) deleted.`);
  });
  for (const dialog of [$("#bulk-collection-dialog"), $("#bulk-delete-dialog")]) {
    dialog.addEventListener("cancel", event => { if (bulkSaving) event.preventDefault(); });
    dialog.addEventListener("click", event => { if (bulkSaving && event.target.closest("[data-close]")) { event.stopImmediatePropagation(); event.preventDefault(); } }, true);
  }

  function safeImageData(value) {
    return typeof value === "string" && /^data:image\/(?:png|jpeg|webp|gif|svg\+xml)(?:;charset=UTF-8)?,|^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(value) && !/["'<>]/.test(value);
  }

  function sanitizeSettings(value) {
    const settings = {};
    if (!value || typeof value !== "object") return settings;
    for (const [key, allowed] of Object.entries({ theme: ["light", "dark"], sort: ["added", "title", "recent"], density: ["compact", "comfortable"], viewMode: ["grid", "list"] })) {
      if (allowed.includes(value[key])) settings[key] = value[key];
    }
    if (typeof value.sidebarCollapsed === "boolean") settings.sidebarCollapsed = value.sidebarCollapsed;
    if (typeof value.accentColor === "string" && /^#[0-9a-f]{6}$/i.test(value.accentColor)) settings.accentColor = value.accentColor;
    return settings;
  }

  // Backup selection works with both legacy full exports and new partial exports.
  function chooseBackupContents(data, isImport) {
    const dialog = $("#backup-selection-dialog");
    const form = $("#backup-selection-form");
    const hasSettings = Boolean(data.settings && typeof data.settings === "object" && !Array.isArray(data.settings));
    const gameItems = $("#backup-game-items"), collectionItems = $("#backup-collection-items");
    const memberCounts = new Map();
    for (const game of data.games) memberCounts.set(game.collectionId, (memberCounts.get(game.collectionId) || 0) + 1);
    const populate = (container, items, group, label) => {
      container.replaceChildren();
      items.forEach((item, index) => {
        const row = document.createElement("label");
        row.className = "check-field backup-item";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = true;
        checkbox.dataset.group = group;
        checkbox.value = String(index);
        const text = document.createElement("span");
        text.textContent = label(item);
        row.append(checkbox, text);
        container.append(row);
      });
      if (!items.length) container.textContent = "No items in this backup.";
    };
    populate(gameItems, data.games, "games", game => game.title + (data.collections.find(c => c.id === game.collectionId) ? ` · ${data.collections.find(c => c.id === game.collectionId).name}` : ""));
    populate(collectionItems, data.collections, "collections", c => `${c.name} · ${memberCounts.get(c.id) || 0} game(s)`);
    $("#backup-selection-title").textContent = isImport ? "Select what to import" : "Select what to export";
    $("#backup-selection-intro").textContent = isImport ? "Choose the games, collections and settings you want to restore. Unselected items will not be imported." : "Choose what to include in your JSON backup. Selected games include their artwork, play history and HTML files.";
    $("#backup-link-help").textContent = isImport ? "Selecting a collection includes every game in it from the backup. Deselect the collection to choose individual games. Games keep their collection if it is selected or already exists locally." : "Selecting a collection includes every game in it. Deselect the collection to choose individual games. Games exported without their collection become unassigned.";
    const settings = $("#backup-settings"), mode = $("#backup-mode"), modeField = $("#backup-mode-field"), modeHelp = $("#backup-mode-help");
    settings.disabled = !hasSettings;
    settings.checked = hasSettings;
    modeField.hidden = !isImport;
    modeHelp.hidden = !isImport;
    mode.value = "merge";
    const submit = $("#backup-submit");
    submit.textContent = isImport ? "Import selected" : "Export selected";
    const boxes = group => [...dialog.querySelectorAll(`input[data-group="${group}"]`)];
    const update = () => {
      const games = boxes("games"), collections = boxes("collections");
      // A selected collection always includes all its member games.
      const selectedCollectionIds = new Set(collections.filter(b => b.checked).map(b => data.collections[Number(b.value)].id));
      for (const box of games) {
        const included = selectedCollectionIds.has(data.games[Number(box.value)].collectionId);
        if (included) box.checked = true;
        box.disabled = included;
        box.closest("label").title = included ? "Included with the selected collection. Deselect the collection to choose this game individually." : "";
      }
      const ng = games.filter(b => b.checked).length, nc = collections.filter(b => b.checked).length;
      $("#backup-game-count").textContent = `(${ng}/${games.length})`;
      $("#backup-collection-count").textContent = `(${nc}/${collections.length})`;
      const canReplace = !data.partial && ng === games.length && nc === collections.length;
      mode.options[1].disabled = !canReplace;
      if (!canReplace) mode.value = "merge";
      modeHelp.textContent = !canReplace ? "Partial backups and selections can only be merged, so existing games are protected." : mode.value === "replace" ? "Warning: all current games and collections will be replaced. Unchecked settings will be kept." : "Matching IDs are updated; other existing items are kept.";
      submit.textContent = isImport ? (mode.value === "replace" ? "Replace library" : "Import selected") : "Export selected";
      // A complete empty backup can intentionally replace a library with an empty one.
      submit.disabled = !(ng || nc || settings.checked || (isImport && canReplace && mode.value === "replace"));
    };
    const setCollectionMembers = (collectionIds, checked) => {
      for (const box of boxes("games")) {
        if (collectionIds.has(data.games[Number(box.value)].collectionId)) box.checked = checked;
      }
    };
    const setBoxes = (group, checked) => {
      const games = boxes("games"), collections = boxes("collections");
      if (!group) {
        for (const box of [...games, ...collections]) box.checked = checked;
        if (!settings.disabled) settings.checked = checked;
      } else if (group === "collections") {
        for (const box of collections) box.checked = checked;
        setCollectionMembers(new Set(data.collections.map(c => c.id)), checked);
      } else if (group === "games") {
        for (const box of games) box.checked = checked;
        // Clearing games also clears collections containing games; empty collections can stay selected.
        if (!checked) for (const box of collections) {
          if (memberCounts.get(data.collections[Number(box.value)].id)) box.checked = false;
        }
      }
      update();
    };
    const onChange = event => {
      const box = event.target;
      if (box.dataset.group === "collections") {
        setCollectionMembers(new Set([data.collections[Number(box.value)].id]), box.checked);
      }
      update();
    };
    return new Promise(resolve => {
      let result = null;
      const onClick = event => {
        const button = event.target.closest("button");
        if (!button) return;
        if (button.id === "backup-select-all") setBoxes(null, true);
        if (button.id === "backup-select-none") setBoxes(null, false);
        if (button.dataset.backupGroup) setBoxes(button.dataset.backupGroup, button.dataset.checked === "true");
      };
      const onSubmit = event => {
        event.preventDefault();
        update();
        if (submit.disabled) return;
        result = { games: boxes("games").filter(b => b.checked).map(b => data.games[Number(b.value)]), collections: boxes("collections").filter(b => b.checked).map(b => data.collections[Number(b.value)]), includeSettings: settings.checked, mode: mode.value };
        dialog.close();
      };
      dialog.addEventListener("click", onClick);
      dialog.addEventListener("change", onChange);
      form.addEventListener("submit", onSubmit);
      dialog.addEventListener("close", () => {
        dialog.removeEventListener("click", onClick);
        dialog.removeEventListener("change", onChange);
        form.removeEventListener("submit", onSubmit);
        resolve(result);
      }, { once: true });
      update();
      dialog.showModal();
    });
  }

  $("#export-button").addEventListener("click", async () => {
    const selection = await chooseBackupContents(library, false);
    if (!selection) return;
    const collectionIds = new Set(selection.collections.map(c => c.id));
    const partial = selection.games.length !== library.games.length || selection.collections.length !== library.collections.length;
    const backup = {
      schemaVersion: 1, app: "WebArcade", exportedAt: new Date().toISOString(), partial,
      games: selection.games.map(game => ({ ...game, collectionId: collectionIds.has(game.collectionId) ? game.collectionId : "" })),
      collections: selection.collections,
      ...(selection.includeSettings ? { settings: library.settings } : {})
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `webarcade-${partial || !selection.includeSettings ? "selected" : "backup"}-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Exported ${selection.games.length} games and ${selection.collections.length} collections.`);
  });

  $("#import-file").addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.games) || !Array.isArray(parsed.collections)) {
        throw new Error("This file doesn't look like a WebArcade library backup. Choose a WebArcade JSON export.");
      }
      // Validate and normalize everything before changing the current library.
      const importedGames = parsed.games.map((game, index) => {
        const sourceType = game?.sourceType === "html" ? "html" : "url";
        const validSource = sourceType === "html"
          ? typeof game?.htmlContent === "string" && game.htmlContent.trim().length > 0
          : Boolean(safeUrl(game?.url));
        if (!game || typeof game !== "object" || typeof game.title !== "string" || !game.title.trim() || !validSource) {
          throw new Error(`Game #${index + 1} has an invalid title or game source. Your current library has not been changed.`);
        }
        return {
          ...game,
          id: String(game.id || `imported-game-${index + 1}`),
          title: game.title.trim(),
          sourceType,
          url: sourceType === "url" ? safeUrl(game.url) : "",
          htmlContent: sourceType === "html" ? game.htmlContent : "",
          htmlFilename: sourceType === "html" && typeof game.htmlFilename === "string" ? game.htmlFilename : "",
          description: typeof game.description === "string" ? game.description : "",
          coverData: safeImageData(game.coverData) ? game.coverData : "",
          coverRemoved: Boolean(game.coverRemoved),
          screenshots: Array.isArray(game.screenshots) ? game.screenshots.filter(safeImageData) : [],
          tags: Array.isArray(game.tags) ? game.tags.filter(tag => typeof tag === "string") : [],
          collectionId: typeof game.collectionId === "string" ? game.collectionId : "",
          favorite: Boolean(game.favorite),
          playCount: Number.isFinite(Number(game.playCount)) ? Number(game.playCount) : 0
        };
      });
      const importedCollections = parsed.collections.map((collection, index) => {
        if (!collection || typeof collection !== "object" || typeof collection.name !== "string" || !collection.name.trim()) {
          throw new Error(`Collection #${index + 1} is invalid. Your current library has not been changed.`);
        }
        return { id: String(collection.id || `imported-collection-${index + 1}`), name: collection.name.trim() };
      });
      const selection = await chooseBackupContents({ games: importedGames, collections: importedCollections, settings: parsed.settings, partial: parsed.partial === true }, true);
      if (!selection) return;
      const importMode = selection.mode;
      const chosenGames = selection.games;
      const chosenCollections = selection.collections;
      const chosenSettings = selection.includeSettings ? sanitizeSettings(parsed.settings) : {};

      const previousLibrary = library;
      if (importMode === "replace") {
        library = {
          schemaVersion: 1,
          games: chosenGames,
          collections: chosenCollections,
          settings: {
            ...previousLibrary.settings,
            ...chosenSettings
          }
        };
      } else {
        // Merge by stable IDs. Existing matching items are updated by the backup;
        // unmatched local items remain in the library.
        const mergedGames = new Map(previousLibrary.games.map(game => [String(game.id), game]));
        chosenGames.forEach(game => mergedGames.set(String(game.id), { ...(mergedGames.get(String(game.id)) || {}), ...game }));
        const mergedCollections = new Map(previousLibrary.collections.map(collection => [String(collection.id), collection]));
        chosenCollections.forEach(collection => mergedCollections.set(String(collection.id), { ...(mergedCollections.get(String(collection.id)) || {}), ...collection }));
        library = {
          ...previousLibrary,
          schemaVersion: 1,
          games: [...mergedGames.values()],
          collections: [...mergedCollections.values()],
          settings: { ...previousLibrary.settings, ...chosenSettings }
        };
      }
      const validCollectionIds = new Set(library.collections.map(c => c.id));
      const importedIds = new Set(chosenGames.map(g => g.id));
      library.games = library.games.map(game => importedIds.has(game.id) && !validCollectionIds.has(game.collectionId) ? { ...game, collectionId: "" } : game);
      if (!await saveLibrary()) {
        library = previousLibrary;
        render();
        throw new Error("Import couldn't be saved in this browser. Your current library has been restored; try a smaller backup or export a copy first.");
      }
      if (currentView === "collection" && !validCollectionIds.has(currentCollection)) { currentView = "all"; currentCollection = ""; }
      if (!validCollectionIds.has($("#collection-filter").value)) $("#collection-filter").value = "";
      $("#sort-select").value = library.settings.sort;
      selectionMode = false;
      selectedIds.clear();
      render();
      $("#tools-dialog").close();
      showToast(importMode === "merge"
        ? `Backup merged: ${chosenGames.length} games imported; existing items kept.`
        : `Library replaced with backup (${chosenGames.length} games).`);
    } catch (error) {
      console.error("Library import failed:", error);
      showToast(error.message || "Could not import that backup.");
    } finally {
      event.target.value = "";
    }
  });

  $("#reset-demo-button").addEventListener("click", () => {
    if (library.games.length && !confirm("Add the sample games to your current library? Existing games will be kept.")) return;
    const sample = starterLibrary();
    sample.games.forEach(game => { if (!game.coverData) game.coverData = generateCustomCover(game.title, game.tags); });
    const existingIds = new Set(library.games.map(g => g.id));
    library.games.push(...sample.games.filter(g => !existingIds.has(g.id)));
    const existingCollections = new Set(library.collections.map(c => c.id));
    library.collections.push(...sample.collections.filter(c => !existingCollections.has(c.id)));
    saveLibrary();
    render();
    showToast("Sample games are ready.");
  });

  document.addEventListener("keydown", event => {
    if (event.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
      event.preventDefault();
      $("#search").focus();
    }
  });

  (async () => {
    library = await loadLibrary();
    let generatedMissingCovers = false;
    library.games.forEach(game => {
      if (!game.coverData && !game.coverRemoved) {
        game.coverData = generateCustomCover(game.title, game.tags || []);
        generatedMissingCovers = true;
      }
    });
    if (!library.settings) library.settings = {};
    library.settings = {
      theme: "light", sort: "added", density: "compact", viewMode: "grid",
      sidebarCollapsed: false, accentColor: "#165DFF", ...library.settings
    };
    $("#sort-select").value = library.settings.sort;
    updateGameSourceFields();
    $("#lightbox")?.addEventListener("click", event => {
      if (event.target.id === "lightbox" || event.target.closest("[data-close-lightbox]")) $("#lightbox").close();
    });
    if (generatedMissingCovers) await saveLibrary();
    $("#storage-status").textContent = storageMode === "indexeddb"
      ? "Saved in this browser · IndexedDB"
      : "Saved in this browser · local storage";
    render();
  })().catch(error => {
    console.error("WebArcade could not initialize:", error);
    $("#storage-status").textContent = "Library could not be loaded";
    showToast("WebArcade could not load its library. Try refreshing the page.");
  });
})(); 
