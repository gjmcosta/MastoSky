    const LIMITS = { bluesky: 300, mastodon: 500 };
    const LABEL = { bluesky: "Bluesky", mastodon: "Mastodon" };
    const $ = id => document.getElementById(id);
    let navMode = localStorage.getItem("mastosky_nav_mode") || "sidebar";

    function setNavMode(newMode) {
      if (newMode !== "sidebar" && newMode !== "sticky" && newMode !== "none") return;
      navMode = newMode;
      localStorage.setItem("mastosky_nav_mode", newMode);
      syncPrefsToServer();
      document.body.classList.toggle("nav-sticky", newMode === "sticky");
      const sideRail = $("sideNavRail");
      if (newMode !== "sidebar" && sideRail) sideRail.classList.remove("visible");
      const sel = $("cfgNavModeSelect");
      if (sel && sel.value !== newMode) sel.value = newMode;
      handleScrollNav();
    }

    let lastScrollY = window.scrollY;
    let _lastSideRailVisible = null;
    function handleScrollNav() {
      const sideRail = $("sideNavRail");
      if (!sideRail) return;
      const shouldShow = navMode === "sidebar" && window.scrollY > 120;
      if (shouldShow !== _lastSideRailVisible) {
        _lastSideRailVisible = shouldShow;
        sideRail.classList.toggle("visible", shouldShow);
      }
      if (navMode === "sidebar") lastScrollY = window.scrollY;
    }
    let _scrollNavRaf = 0;
    window.addEventListener("scroll", () => {
      if (navMode !== "sidebar" || _scrollNavRaf) return;
      _scrollNavRaf = requestAnimationFrame(() => {
        _scrollNavRaf = 0;
        handleScrollNav();
      });
    }, { passive: true });

    const DECK_COL_INFO = {
      compose: { titleKey: "header.col_compose", defTitle: "Novo post", icon: "#i-draft" },
      timeline: { titleKey: "header.col_timeline", defTitle: "Timeline", icon: "#i-cross" },
      explore: { titleKey: "header.col_explore", defTitle: "Em Alta", icon: "#i-poll" },
      search: { titleKey: "header.col_search", defTitle: "Pesquisa", icon: "#i-search" },
      saved: { titleKey: "header.col_saved", defTitle: "Guardados", icon: "#i-bookmark" },
      notifs: { titleKey: "header.col_notifs", defTitle: "Notificações", icon: "#i-vis-public" },
      messages: { titleKey: "header.col_messages", defTitle: "Mensagens", icon: "#i-message" },
      lists: { titleKey: "header.col_lists", defTitle: "Feeds & Listas", icon: "#i-poll" },
      profile: { titleKey: "tabs.profile", defTitle: "Perfil", icon: "#i-net-both" },
      thread: { titleKey: "header.col_thread", defTitle: "Conversa", icon: "#i-thread" }
    };

    function flushDeckHitTestLayers(savedScrollMap) {
      const container = $("deckContainer");
      if (!container) return;
      const bodies = Array.from(container.querySelectorAll(".deck-col:not([hidden]) .deck-col-body"));
      const scrolls = bodies.map(b => (savedScrollMap && savedScrollMap.has(b)) ? savedScrollMap.get(b) : b.scrollTop);
      bodies.forEach(b => { b.style.overflowY = "hidden"; });
      void container.offsetWidth;
      bodies.forEach((b, idx) => {
        b.style.overflowY = "";
        b.scrollTop = scrolls[idx];
      });
    }

    function applyDeckColumnVisibility() {
      if (viewMode !== "deck") return;
      const container = $("deckContainer");
      const addCard = $("deckAddColCard");
      const colThread = $("colThread");
      const prevActive = document.activeElement;
      const savedScrollMap = new Map();
      if (container) {
        container.querySelectorAll(".deck-col-body").forEach(b => savedScrollMap.set(b, b.scrollTop));
      }

      const threadPrevCol = (colThread && !colThread.hidden && colThread.previousElementSibling?.classList.contains("deck-col"))
        ? colThread.previousElementSibling
        : null;

      const allCols = ["compose", "timeline", "explore", "search", "saved", "notifs", "messages", "lists", "profile"];
      allCols.forEach(c => {
        const el = $("col" + c.charAt(0).toUpperCase() + c.slice(1));
        if (!el) return;
        el.style.order = "";
        const idx = deckColumns.indexOf(c);
        const isVis = idx !== -1;
        el.hidden = !isVis;
        if (isVis) {
          const bL = el.querySelector(".deck-move-left");
          const bR = el.querySelector(".deck-move-right");
          if (bL) bL.disabled = idx === 0;
          if (bR) bR.disabled = idx === deckColumns.length - 1;
        }
      });

      if (container) {
        const expected = [];
        let addedThread = false;
        deckColumns.forEach(c => {
          const colEl = $("col" + c.charAt(0).toUpperCase() + c.slice(1));
          if (!colEl) return;
          expected.push(colEl);
          if (threadPrevCol === colEl && colThread && !colThread.hidden) {
            expected.push(colThread);
            addedThread = true;
          }
        });
        if (colThread && !colThread.hidden && !addedThread) {
          expected.push(colThread);
          addedThread = true;
        }
        if (addCard) expected.push(addCard);
        allCols.forEach(c => {
          if (deckColumns.includes(c)) return;
          const colEl = $("col" + c.charAt(0).toUpperCase() + c.slice(1));
          if (colEl) expected.push(colEl);
        });
        if (colThread && !addedThread) {
          expected.push(colThread);
        }

        const currentDeckChildren = Array.from(container.children).filter(ch => expected.includes(ch));
        const needsReorder = currentDeckChildren.length !== expected.length
          || expected.some((ch, i) => currentDeckChildren[i] !== ch);

        if (needsReorder) {
          expected.forEach(ch => container.appendChild(ch));
          if (prevActive && prevActive.isConnected && document.activeElement !== prevActive && typeof prevActive.focus === "function") {
            try { prevActive.focus({ preventScroll: true }); } catch (_) { }
          }
        }
      }

      if (addCard) {
        addCard.style.order = "";
        addCard.hidden = false;
      }
      if (colThread) {
        colThread.style.order = "";
      }
      flushDeckHitTestLayers(savedScrollMap);
    }

    function persistDeckColumns() {
      localStorage.setItem("mastosky_deck_columns", JSON.stringify(deckColumns));
      syncPrefsToServer();
      applyDeckColumnVisibility();
      syncDeckColsCheckboxes();
    }

    function moveDeckColumn(colId, delta) {
      const idx = deckColumns.indexOf(colId);
      if (idx < 0) return;
      const newIdx = idx + delta;
      if (newIdx < 0 || newIdx >= deckColumns.length) return;

      const item = deckColumns.splice(idx, 1)[0];
      deckColumns.splice(newIdx, 0, item);
      persistDeckColumns();

      const el = $("col" + colId.charAt(0).toUpperCase() + colId.slice(1));
      if (el) el.scrollIntoView({ behavior: "smooth", inline: "nearest" });
    }

    function closeDeckColumn(colId) {
      if (deckColumns.length <= 1) {
        const msg = $("msg");
        if (msg) {
          msg.className = "msg err";
          msg.textContent = t("deck.err_min_one_col");
          setTimeout(() => { if (msg.textContent === t("deck.err_min_one_col")) msg.textContent = ""; }, 2500);
        }
        return;
      }
      deckColumns = deckColumns.filter(c => c !== colId);
      persistDeckColumns();
      const fallbackTab = deckColumns.includes("timeline")
        ? "timeline"
        : (deckColumns.find(c => c !== "compose") || "timeline");
      if (tab === colId) {
        tab = fallbackTab;
      }
      if (activeDeckCol === colId) {
        activeDeckCol = deckColumns.includes(fallbackTab) ? fallbackTab : (deckColumns[0] || fallbackTab);
        if (typeof updateActiveDeckColUI === "function") updateActiveDeckColUI();
      }
      if ((location.hash || "").replace("#", "") === colId && history.replaceState) {
        history.replaceState(null, "", "#" + fallbackTab);
      }
    }

    function addDeckColumn(colId) {
      if (!deckColumns.includes(colId)) {
        deckColumns.push(colId);
        persistDeckColumns();
      }
      closeAddColMenu();
      const el = $("col" + colId.charAt(0).toUpperCase() + colId.slice(1));
      if (el) el.scrollIntoView({ behavior: "smooth", inline: "start" });
    }

    function reorderDeckColumn(draggedCol, targetCol, insertBefore) {
      const fromIdx = deckColumns.indexOf(draggedCol);
      if (fromIdx < 0) return;
      deckColumns.splice(fromIdx, 1);

      let toIdx = deckColumns.indexOf(targetCol);
      if (toIdx < 0) toIdx = deckColumns.length;
      if (!insertBefore) toIdx += 1;

      deckColumns.splice(toIdx, 0, draggedCol);
      persistDeckColumns();
    }

    function syncDeckColsCheckboxes() {
      const colIds = ["compose", "timeline", "explore", "search", "saved", "notifs", "messages", "lists", "profile"];
      colIds.forEach(c => {
        const chk = $("chkCol" + c.charAt(0).toUpperCase() + c.slice(1));
        if (chk) chk.checked = deckColumns.includes(c);
      });
    }

    function renderAddColMenu() {
      const list = $("deckAddColList");
      if (!list) return;
      list.replaceChildren();

      const allCols = ["compose", "timeline", "explore", "search", "saved", "notifs", "messages", "lists", "profile"];
      const available = allCols.filter(c => !deckColumns.includes(c));

      if (!available.length) {
        const empty = el("div", "deck-add-col-empty", t("deck.all_cols_open"));
        list.append(empty);
        return;
      }

      available.forEach(colId => {
        const info = DECK_COL_INFO[colId] || { defTitle: colId };
        const btn = el("button", "deck-add-col-item");
        btn.type = "button";
        btn.innerHTML = `<svg class="ico" style="width:14px;height:14px"><use href="${info.icon || '#i-plus'}"/></svg> <span>${t(info.titleKey) || info.defTitle}</span>`;
        btn.onclick = (e) => {
          e.stopPropagation();
          addDeckColumn(colId);
        };
        list.append(btn);
      });
    }

    function toggleAddColMenu(e) {
      if (e) e.stopPropagation();
      const menu = $("deckAddColMenu");
      if (!menu) return;
      const isHidden = menu.hidden;
      if (isHidden) {
        renderAddColMenu();
        menu.hidden = false;
      } else {
        menu.hidden = true;
      }
    }

    function closeAddColMenu() {
      const menu = $("deckAddColMenu");
      if (menu) menu.hidden = true;
    }

    function scrollToAddCol(e) {
      if (e) e.stopPropagation();
      const menu = $("deckAddColMenu");
      if (!menu) return;
      if (menu.hidden) {
        renderAddColMenu();
        menu.hidden = false;
      } else {
        menu.hidden = true;
      }
    }

    document.addEventListener("click", (e) => {
      if (!e.target.closest("#deckAddColCard") && !e.target.closest("#headerAddColBtn")) {
        closeAddColMenu();
      }
    });

    function initDeckDragAndDrop() {
      const container = $("deckContainer");
      if (!container) return;

      const cols = container.querySelectorAll(".deck-col:not(.deck-add-col-card):not(.deck-col-thread)");
      cols.forEach(col => {
        const head = col.querySelector(".deck-col-head");
        if (!head) return;
        head.setAttribute("draggable", "true");

        head.ondragstart = (e) => {
          if (e.target.closest("button")) {
            e.preventDefault();
            return;
          }
          col.classList.add("dragging");
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", col.dataset.col);
        };

        head.ondragend = () => {
          cols.forEach(c => c.classList.remove("dragging", "drag-over-left", "drag-over-right"));
        };

        col.ondragover = (e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          const rect = col.getBoundingClientRect();
          const mid = rect.left + rect.width / 2;
          const isLeft = e.clientX < mid;
          cols.forEach(c => {
            if (c !== col) c.classList.remove("drag-over-left", "drag-over-right");
          });
          col.classList.toggle("drag-over-left", isLeft);
          col.classList.toggle("drag-over-right", !isLeft);
        };

        col.ondragleave = (e) => {
          if (!col.contains(e.relatedTarget)) {
            col.classList.remove("drag-over-left", "drag-over-right");
          }
        };

        col.ondrop = (e) => {
          e.preventDefault();
          const draggedCol = e.dataTransfer.getData("text/plain");
          const targetCol = col.dataset.col;
          cols.forEach(c => c.classList.remove("dragging", "drag-over-left", "drag-over-right"));

          if (!draggedCol || !targetCol || draggedCol === targetCol) return;

          const rect = col.getBoundingClientRect();
          const mid = rect.left + rect.width / 2;
          const insertBefore = e.clientX < mid;

          reorderDeckColumn(draggedCol, targetCol, insertBefore);
        };
      });
    }

    function applyViewMode(mode) {
      viewMode = mode;
      localStorage.setItem(getViewModeStorageKey(), mode);
      if (!isCompactMobileViewport()) {
        syncPrefsToServer();
      }
      document.body.classList.toggle("view-deck", mode === "deck");

      const comp = $("composeSection");

      if (mode === "deck") {
        if (comp) $("deckComposeWrap")?.appendChild(comp);
      } else {
        if (comp) $("singleComposeWrap")?.appendChild(comp);
      }

      const viewBtn = $("viewToggleBtn");
      const viewIco = $("viewToggleIcon");
      if (viewBtn && viewIco) {
        const isDeck = mode === "deck";
        viewIco.querySelector("use").setAttribute("href", isDeck ? "#i-view-single" : "#i-view-deck");
        viewBtn.title = isDeck ? t("header.view_mode_deck_title") : t("header.view_mode_single_title");
        viewBtn.setAttribute("aria-label", viewBtn.title);
      }

      const sel = $("cfgViewModeSelect");
      if (sel && sel.value !== mode) sel.value = mode;
      if ($("deckColsConfig")) $("deckColsConfig").hidden = mode !== "deck";

      if (mode === "deck") {
        $("pTimeline").hidden = false;
        $("pExplore").hidden = false;
        if ($("pSearch")) $("pSearch").hidden = false;
        if ($("pSaved")) $("pSaved").hidden = false;
        $("pNotifs").hidden = false;
        if ($("pMessages")) $("pMessages").hidden = false;
        if ($("pLists")) $("pLists").hidden = false;
        if ($("pProfile")) $("pProfile").hidden = false;
        if (deckColumns.includes("explore") && !exploreItems.length) loadExplore();
        if (deckColumns.includes("lists") && !listsItems.length) {
          if (!availableLists.length) loadAvailableLists().then(() => loadSelectedListFeed());
          else loadSelectedListFeed();
        }
        if (deckColumns.includes("saved")) renderSavedFeed();
        if (deckColumns.includes("notifs") && !notifs) loadNotifs();
        if (deckColumns.includes("messages") && !conversations.length) loadConversations(true);
        if (deckColumns.includes("profile") && !profileLoaded) loadProfile();
        applyDeckColumnVisibility();
      } else {
        ALL_DECK_COLS.forEach(c => {
          const colEl = $("col" + c.charAt(0).toUpperCase() + c.slice(1));
          if (colEl) colEl.hidden = false;
        });
        if ($("deckAddColCard")) $("deckAddColCard").hidden = true;
        if ($("colThread") && !$("colThread").hidden) {
          closeDeckThread();
        }
        setTab(tab);
      }
      updateActiveDeckColUI();
    }

    function closeDeckDetail() {
      closeDeckThread();
    }
    let networks = [], reply = null, quote = null, activeBoostMenu = null, items = [], exploreItems = [], notifs = null, tab = "timeline", images = [], attachedVideo = null, hasPoll = false, pollOptions = ["", ""], hasCW = false;
    let threadPosts = [], nextThreadId = 1;
    let profileLoaded = false, profileData = null, profileItems = [], profileFilter = "all", profileCursors = {};

    let CSRF_TOKEN = document.querySelector('meta[name="csrf-token"]')?.getAttribute("content") || "";

    function getCsrfToken() {
      if (!CSRF_TOKEN) {
        CSRF_TOKEN = document.querySelector('meta[name="csrf-token"]')?.getAttribute("content") || "";
      }
      return CSRF_TOKEN;
    }

    let isServerOffline = false;
    let serverReconnectTimer = null;
    let netStatusDismissTimer = null;

    function showNetStatus(type, message, autoDismissMs = 0) {
      const pill = $("netStatusPill");
      const txt = $("netStatusText");
      const ico = $("netStatusIcon");
      if (!pill || !txt) return;

      if (netStatusDismissTimer) {
        clearTimeout(netStatusDismissTimer);
        netStatusDismissTimer = null;
      }

      pill.className = "net-status-pill " + type;
      txt.textContent = message;

      const icons = {
        offline: "📡",
        reconnecting: "⚠️",
        ratelimit: "⏳",
        "online-restored": "✅"
      };
      if (ico) ico.textContent = icons[type] || "ℹ️";

      pill.hidden = false;

      if (autoDismissMs > 0) {
        netStatusDismissTimer = setTimeout(() => {
          hideNetStatus();
        }, autoDismissMs);
      }
    }

    function hideNetStatus() {
      const pill = $("netStatusPill");
      if (!pill) return;
      pill.style.opacity = "0";
      pill.style.transform = "translateY(8px)";
      setTimeout(() => {
        pill.hidden = true;
        pill.style.opacity = "";
        pill.style.transform = "";
      }, 250);
    }

    function handleServerDisconnect() {
      if (!isServerOffline) {
        isServerOffline = true;
        showNetStatus("reconnecting", t("status.server_disconnected"));
      }
      if (!serverReconnectTimer) {
        serverReconnectTimer = setInterval(async () => {
          try {
            const r = await fetch("/api/csrf");
            if (r.ok) {
              clearInterval(serverReconnectTimer);
              serverReconnectTimer = null;
              handleServerReconnect();
            }
          } catch (_) { }
        }, 3000);
      }
    }

    function handleServerReconnect() {
      isServerOffline = false;
      if (serverReconnectTimer) {
        clearInterval(serverReconnectTimer);
        serverReconnectTimer = null;
      }
      showNetStatus("online-restored", t("status.server_reconnected"), 3500);
      fetch("/api/csrf").then(r => r.json()).then(j => {
        if (j.token) {
          CSRF_TOKEN = j.token;
          const meta = document.querySelector('meta[name="csrf-token"]');
          if (meta) meta.setAttribute("content", CSRF_TOKEN);
        }
        if (typeof load === "function") load();
      }).catch(() => { });
    }

    window.addEventListener("offline", () => {
      showNetStatus("offline", t("status.offline"));
    });

    window.addEventListener("online", () => {
      showNetStatus("online-restored", t("status.online_restored"), 3500);
      if (typeof load === "function") load();
    });

    async function api(path, body) {
      let token = getCsrfToken();
      const headers = { "Content-Type": "application/json" };
      if (token) headers["X-CSRF-Token"] = token;
      let r;
      try {
        r = await fetch(path, body ? { method: "POST", headers, body: JSON.stringify(body) } : {});
      } catch (err) {
        handleServerDisconnect();
        return { error: t("status.server_disconnected") };
      }

      if (isServerOffline) {
        handleServerReconnect();
      }

      let data = await r.json().catch(() => ({}));

      if (r.status === 429 || (data && data.error && (data.error.includes("limite de pedidos") || data.error.toLowerCase().includes("rate limit")))) {
        showNetStatus("ratelimit", data.error || t("status.rate_limit"), 7000);
      }

      // Se o serviço foi reiniciado com a página aberta, o token mudou.
      // Recarrega o token fresco do servidor e tenta novamente 1 vez.
      if (r.status === 403 && data && data.error && data.error.includes("Token de sessão")) {
        try {
          const rf = await fetch("/api/csrf");
          if (rf.ok) {
            const j = await rf.json();
            if (j.token) {
              CSRF_TOKEN = j.token;
              const meta = document.querySelector('meta[name="csrf-token"]');
              if (meta) meta.setAttribute("content", CSRF_TOKEN);
              headers["X-CSRF-Token"] = CSRF_TOKEN;
              r = await fetch(path, body ? { method: "POST", headers, body: JSON.stringify(body) } : {});
              data = await r.json().catch(() => ({}));
            }
          }
        } catch (_) { }
      }
      return data;
    }

    function ago(iso) {
      const s = (Date.now() - new Date(iso)) / 1000;
      if (s < 60) return t("time.now");
      if (s < 3600) return Math.floor(s / 60) + " " + t("time.min");
      if (s < 86400) return Math.floor(s / 3600) + " " + t("time.h");
      return new Date(iso).toLocaleDateString(currentLang === "pt" ? "pt-PT" : "en-US", { day: "numeric", month: "short" });
    }

    function fullDateStr(iso) {
      if (!iso) return "";
      try {
        const d = new Date(iso);
        if (isNaN(d.getTime())) return "";
        return d.toLocaleString(currentLang === "pt" ? "pt-PT" : "en-US", {
          dateStyle: "medium",
          timeStyle: "short"
        });
      } catch (_) {
        return "";
      }
    }

    let mutedWords = (() => {
      try {
        const raw = JSON.parse(localStorage.getItem("mastosky_muted_words") || "[]");
        return Array.isArray(raw) ? Array.from(new Set(raw.map(w => String(w || "").trim().toLowerCase()).filter(Boolean))) : [];
      } catch (_) {
        return [];
      }
    })();
    let muteMode = localStorage.getItem("mastosky_mute_mode") === "hide" ? "hide" : "warn";

    function persistMutedSettings() {
      try {
        localStorage.setItem("mastosky_muted_words", JSON.stringify(mutedWords));
        localStorage.setItem("mastosky_mute_mode", muteMode);
      } catch (_) { }
      if (typeof scheduleServerSync === "function") {
        scheduleServerSync({ muted_words: mutedWords, mute_mode: muteMode });
      }
    }

    function escapeRegExp(s) {
      return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }

    function normalizeMutedUserHandle(raw) {
      const s = String(raw || "").trim().toLowerCase().replace(/^@+/, "");
      return s ? ("@" + s) : "";
    }

    function isUserMuted(handle) {
      const norm = normalizeMutedUserHandle(handle);
      if (!norm) return false;
      const bare = norm.slice(1);
      return mutedWords.includes(norm) || mutedWords.includes(bare);
    }

    function toggleMuteUser(handle) {
      const norm = normalizeMutedUserHandle(handle);
      if (!norm) return false;
      if (isUserMuted(norm)) {
        const bare = norm.slice(1);
        mutedWords = mutedWords.filter(w => w !== norm && w !== bare);
        persistMutedSettings();
        renderMutedWordsChips();
        refreshMutedFeeds();
        return false;
      }
      addMutedWord(norm);
      return true;
    }

    function getMutedMatch(it) {
      if (!it || it.is_own || !mutedWords.length) return null;
      const authorHandles = [
        it.handle, it.author_handle,
        it.quote && it.quote.handle, it.quote && it.quote.author_handle,
        it.target_post && it.target_post.handle, it.target_post && it.target_post.author_handle
      ].map(normalizeMutedUserHandle).filter(Boolean);
      for (const kw of mutedWords) {
        if (!kw || !kw.startsWith("@")) continue;
        if (authorHandles.includes(kw)) return kw;
      }
      const parts = [it.cw || "", it.text || ""];
      if (it.quote) {
        parts.push(it.quote.cw || "", it.quote.text || "");
      }
      if (it.target_post) {
        parts.push(it.target_post.cw || "", it.target_post.text || "");
      }
      const haystack = parts.join("\n").trim();
      if (!haystack) return null;

      for (const kw of mutedWords) {
        if (!kw) continue;
        const esc = escapeRegExp(kw);
        let re = null;
        try {
          re = new RegExp(`(?:^|[^\\p{L}\\p{N}_])${esc}(?=$|[^\\p{L}\\p{N}_])`, "iu");
        } catch (_) {
          re = new RegExp(`(?:^|\\W)${esc}(?=$|\\W)`, "i");
        }
        if (re.test(haystack)) return kw;
      }
      return null;
    }

    function createMutedContentWrapper(container, mutedMatch) {
      if (!mutedMatch) return container;
      const muteBanner = el("div", "muted-post-banner");
      const muteLbl = el("span", "muted-post-label", "🔇 " + t("setup.muted_banner", { word: mutedMatch }));
      const muteBtn = el("button", "muted-toggle-btn", t("setup.muted_show"));
      muteBtn.type = "button";
      muteBtn.setAttribute("aria-expanded", "false");
      const muteContent = el("div", "muted-post-content");
      muteContent.hidden = true;
      muteBtn.onclick = (e) => {
        e.stopPropagation();
        const willShow = muteContent.hidden;
        muteContent.hidden = !willShow;
        muteBtn.textContent = willShow ? t("setup.muted_hide") : t("setup.muted_show");
        muteBtn.setAttribute("aria-expanded", String(willShow));
      };
      muteBanner.append(muteLbl, muteBtn);
      container.append(muteBanner, muteContent);
      return muteContent;
    }

    function refreshMutedFeeds() {
      if (typeof render === "function" && Array.isArray(items) && items.length) render();
      if (typeof renderNotifs === "function" && Array.isArray(notifs) && notifs.length) renderNotifs();
      if (typeof renderExplore === "function" && Array.isArray(exploreItems) && exploreItems.length) renderExplore();
      if (typeof renderSelectedListFeed === "function" && Array.isArray(listsItems) && listsItems.length) renderSelectedListFeed();
      if (typeof renderSavedFeed === "function") renderSavedFeed();
      if (typeof renderSearchResults === "function" && typeof searchResultsData !== "undefined" && searchResultsData) {
        renderSearchResults(searchResultsData);
      }
    }

    function renderMutedWordsChips() {
      const box = $("mutedChipsList");
      if (!box) return;
      box.replaceChildren();
      if (!mutedWords.length) {
        const empty = el("span", null, t("setup.muted_empty"));
        empty.style.fontSize = "12px";
        empty.style.color = "var(--muted)";
        box.append(empty);
        return;
      }
      mutedWords.forEach(w => {
        const chip = el("span", "muted-chip");
        chip.append(el("span", null, w));
        const rm = el("button", "muted-chip-rm", "×");
        rm.type = "button";
        rm.title = t("setup.muted_remove_aria");
        rm.setAttribute("aria-label", t("setup.muted_remove_aria"));
        rm.onclick = () => removeMutedWord(w);
        chip.append(rm);
        box.append(chip);
      });
    }

    function addMutedWord(raw) {
      const word = String(raw || "").trim().toLowerCase();
      if (!word) return;
      if (!mutedWords.includes(word)) {
        mutedWords.push(word);
        persistMutedSettings();
        renderMutedWordsChips();
        refreshMutedFeeds();
      }
      if ($("mutedWordInput")) $("mutedWordInput").value = "";
    }

    function removeMutedWord(word) {
      mutedWords = mutedWords.filter(w => w !== word);
      persistMutedSettings();
      renderMutedWordsChips();
      refreshMutedFeeds();
    }

    // Defesa em profundidade: só URLs http(s) chegam a href/src/window.open.
    function su(u) {
      try { const p = new URL(u); return (p.protocol === "http:" || p.protocol === "https:") ? u : null; }
      catch (_) { return null; }
    }

    function el(tag, cls, text) {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text != null) e.textContent = text;
      if (tag === "img") {
        e.loading = "lazy";
        e.decoding = "async";
      }
      return e;
    }

    const LOGO = {
      bluesky: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M12 10.8c-1.087-2.114-4.046-6.053-6.798-7.995C2.566.944 1.561 1.266.902 1.565.139 1.908 0 3.08 0 3.768c0 .69.378 5.65.624 6.479.815 2.736 3.713 3.66 6.383 3.364.136-.02.275-.039.415-.056-.138.022-.276.04-.415.056-3.912.58-7.387 2.005-2.83 7.078 5.013 5.19 6.87-1.113 7.823-4.308.953 3.195 2.05 9.271 7.733 4.308 4.267-4.308 1.172-6.498-2.74-7.078a8.741 8.741 0 0 1-.415-.056c.14.017.279.036.415.056 2.67.297 5.568-.628 6.383-3.364.246-.828.624-5.79.624-6.478 0-.69-.139-1.861-.902-2.206-.659-.298-1.664-.62-4.3 1.24C16.046 4.748 13.087 8.687 12 10.8Z"/></svg>',
      mastodon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M23.193 7.88c0-5.207-3.411-6.733-3.411-6.733C18.062.357 15.108.025 12.041 0h-.076c-3.069.025-6.02.357-7.74 1.147 0 0-3.412 1.526-3.412 6.732 0 1.193-.023 2.619.015 4.13.124 5.092.934 10.11 5.641 11.355 2.17.574 4.034.695 5.536.612 2.722-.15 4.25-.972 4.25-.972l-.09-1.975s-1.945.613-4.13.54c-2.165-.075-4.449-.234-4.799-2.892a5.5 5.5 0 0 1-.048-.745s2.125.52 4.818.643c1.646.075 3.19-.097 4.758-.283 3.007-.359 5.625-2.212 5.954-3.905.517-2.665.475-6.508.475-6.508zm-4.024 6.709h-2.497v-6.12c0-1.29-.543-1.944-1.628-1.944-1.2 0-1.802.776-1.802 2.313v3.349h-2.484v-3.35c0-1.537-.602-2.313-1.802-2.313-1.085 0-1.628.655-1.628 1.945v6.119H4.831V8.285c0-1.29.328-2.314.987-3.07.68-.759 1.57-1.147 2.674-1.147 1.278 0 2.246.491 2.886 1.474L12 6.585l.622-1.043c.64-.983 1.608-1.474 2.886-1.474 1.104 0 1.994.388 2.674 1.146.658.757.986 1.781.986 3.07v6.305z"/></svg>'
    };
    function brandIconHtml(net, extraCls) {
      const id = net === "bluesky" ? "#i-brand-bsky" : "#i-brand-masto";
      const cls = "ico-inline " + (net === "bluesky" ? "net-ico-bsky" : "net-ico-masto") + (extraCls ? " " + extraCls : "");
      return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><use href="${id}"/></svg>`;
    }
    function brandIconEl(net, extraCls) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      svg.setAttribute("class", "ico-inline " + (net === "bluesky" ? "net-ico-bsky" : "net-ico-masto") + (extraCls ? " " + extraCls : ""));
      const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
      use.setAttribute("href", net === "bluesky" ? "#i-brand-bsky" : "#i-brand-masto");
      svg.appendChild(use);
      return svg;
    }
    const ICONS = {
      reply: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><use href="#i-reply"/></svg>',
      boost: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><use href="#i-repost"/></svg>',
      like: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><use href="#i-heart"/></svg>',
      bookmark: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><use href="#i-bookmark"/></svg>',
      bookmarkFill: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><use href="#i-bookmark-fill"/></svg>',
      thread: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><use href="#i-thread"/></svg>',
      translate: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><use href="#i-translate"/></svg>',
      edit: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><use href="#i-edit"/></svg>',
      trash: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><use href="#i-trash"/></svg>',
      share: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><use href="#i-share"/></svg>',
      download: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><use href="#i-download"/></svg>',
      folder: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><use href="#i-folder"/></svg>',
      more: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><use href="#i-more"/></svg>'
    };

    function getDownloadableVideoHref(mediaList) {
      if (!Array.isArray(mediaList)) return "";
      for (const x of mediaList) {
        if (!x || (x.type !== "video" && x.type !== "gifv")) continue;
        if (x.did && x.cid) {
          return "/api/download_video?did=" + encodeURIComponent(x.did) + "&cid=" + encodeURIComponent(x.cid);
        }
        const safeVidUrl = su(x.url);
        if (!safeVidUrl) continue;
        const mHls = safeVidUrl.match(/\/(?:hls|watch)\/(did:[^/]+)\/([A-Za-z0-9]+)\//i);
        if (mHls) {
          return "/api/download_video?did=" + encodeURIComponent(mHls[1]) + "&cid=" + encodeURIComponent(mHls[2]);
        }
        if (!safeVidUrl.includes(".m3u8") && !safeVidUrl.includes("playlist")) {
          return "/api/download_video?url=" + encodeURIComponent(safeVidUrl);
        }
      }
      return "";
    }

    async function sharePostExternal(it, btn) {
      const url = su(it && it.url) || "";
      const text = ((it && it.text) || "").trim();
      const title = (it && (it.name || it.handle)) || "MastoSky";
      if (!url && !text) return;
      if (typeof navigator.share === "function") {
        try {
          const shareData = url ? { title, text: text.slice(0, 220), url } : { title, text: text.slice(0, 220) };
          await navigator.share(shareData);
          return;
        } catch (err) {
          if (err && err.name === "AbortError") return;
        }
      }
      const toCopy = url || text;
      let copied = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(toCopy);
          copied = true;
        }
      } catch (_) { }
      if (!copied) {
        try {
          const ta = document.createElement("textarea");
          ta.value = toCopy;
          ta.setAttribute("readonly", "");
          ta.style.position = "fixed";
          ta.style.top = "0";
          ta.style.left = "0";
          ta.style.opacity = "0";
          ta.style.fontSize = "16px";
          document.body.appendChild(ta);
          ta.focus({ preventScroll: true });
          ta.select();
          ta.setSelectionRange(0, toCopy.length);
          copied = document.execCommand("copy");
          ta.remove();
        } catch (_) { }
      }
      if (copied) {
        if (btn) {
          btn.classList.add("on");
          setTimeout(() => btn.classList.remove("on"), 1500);
        }
        if ($("msg")) {
          $("msg").className = "msg";
          $("msg").textContent = t("actions.link_copied");
          setTimeout(() => { if ($("msg").textContent === t("actions.link_copied")) $("msg").textContent = ""; }, 2500);
        }
        showNetStatus("online-restored", t("actions.link_copied"), 2400);
      } else {
        showAppAlert(toCopy, t("actions.share_ext"));
      }
    }
    function netBadge(n) {
      const s = el("span", "net net-" + n);
      s.innerHTML = LOGO[n]; // SVG fixo, não vem das redes
      s.title = LABEL[n]; s.setAttribute("role", "img"); s.setAttribute("aria-label", LABEL[n]);
      return s;
    }

    function pauseVideosIn(container) {
      if (!container) return;
      container.querySelectorAll("video").forEach(v => {
        if (!v.paused && !v.loop) {
          try { v.pause(); } catch (_) { }
        }
      });
    }

    function cleanupFeedMedia(container) {
      if (!container) return;
      container.querySelectorAll("video").forEach(v => {
        if (v._hls) {
          try { v._hls.destroy(); } catch (_) { }
          v._hls = null;
        }
        if (v._hlsObserver) {
          try { v._hlsObserver.disconnect(); } catch (_) { }
          v._hlsObserver = null;
        }
      });
      container.querySelectorAll(".post.notif").forEach(n => {
        if (n._hoverTimer) {
          clearTimeout(n._hoverTimer);
          n._hoverTimer = null;
        }
      });
    }

    function clearFeedContainer(container, ...nodes) {
      if (!container) return;
      cleanupFeedMedia(container);
      container.replaceChildren(...nodes);
    }

    let _hlsLoadPromise = null;
    function ensureHlsLoaded() {
      if (window.Hls) return Promise.resolve(window.Hls);
      if (_hlsLoadPromise) return _hlsLoadPromise;
      _hlsLoadPromise = new Promise((resolve) => {
        const s = document.createElement("script");
        s.src = "/vendor/hls.min.js";
        s.async = true;
        s.onload = () => resolve(window.Hls || null);
        s.onerror = () => { _hlsLoadPromise = null; resolve(null); };
        document.head.appendChild(s);
      });
      return _hlsLoadPromise;
    }

    function attachVideo(v, src) {
      if (!src) return;
      const isHls = src.includes(".m3u8") || src.includes("playlist");
      if (isHls) {
        if (v.canPlayType('application/vnd.apple.mpegurl')) {
          v.src = src;
        } else {
          const initHls = async () => {
            if (v._hls || !v.isConnected) return;
            const HlsLib = await ensureHlsLoaded();
            if (!v.isConnected || v._hls) return;
            if (HlsLib && HlsLib.isSupported()) {
              const hls = new HlsLib({ enableWorker: true });
              hls.loadSource(src);
              hls.attachMedia(v);
              v._hls = hls;
            } else {
              v.src = src;
            }
          };
          if ("IntersectionObserver" in window) {
            const obs = new IntersectionObserver((entries) => {
              if (entries.some(en => en.isIntersecting)) {
                obs.disconnect();
                v._hlsObserver = null;
                initHls();
              }
            }, { rootMargin: "200px" });
            obs.observe(v);
            v._hlsObserver = obs;
          } else {
            initHls();
          }
        }
      } else {
        v.src = src;
      }
    }

    let lightboxImages = [];
    let lightboxCurrentIndex = 0;

    function openImageLightbox(items, startIndex = 0) {
      if (!items) return;
      if (typeof items === "string") {
        lightboxImages = [{ url: items, alt: "" }];
        lightboxCurrentIndex = 0;
      } else if (Array.isArray(items)) {
        lightboxImages = items.map(m => ({
          url: su(m.url || m.thumb) || "",
          alt: m.alt || ""
        })).filter(m => Boolean(m.url));
        lightboxCurrentIndex = Math.max(0, Math.min(startIndex, lightboxImages.length - 1));
      } else {
        return;
      }
      if (!lightboxImages.length) return;

      renderLightboxSlide();
      const overlay = $("imageLightbox");
      if (overlay) {
        overlay.hidden = false;
        document.body.style.overflow = "hidden";
      }
    }

    function renderLightboxSlide() {
      const cur = lightboxImages[lightboxCurrentIndex];
      if (!cur) return;
      const img = $("lightboxImg");
      const origLink = $("lightboxOriginalLink");
      const altText = $("lightboxAltText");
      const prevBtn = $("lightboxPrevBtn");
      const nextBtn = $("lightboxNextBtn");
      const countEl = $("lightboxCount");

      if (img) {
        img.src = cur.url;
        img.alt = cur.alt || "";
      }
      if (origLink) {
        origLink.href = cur.url;
      }
      if (altText) {
        altText.textContent = cur.alt || "";
        altText.hidden = !cur.alt;
      }
      if (countEl) {
        countEl.textContent = lightboxImages.length > 1 ? `${lightboxCurrentIndex + 1} / ${lightboxImages.length}` : "";
        countEl.hidden = lightboxImages.length <= 1;
      }
      if (prevBtn) prevBtn.hidden = lightboxImages.length <= 1;
      if (nextBtn) nextBtn.hidden = lightboxImages.length <= 1;
    }

    function prevLightboxImage() {
      if (lightboxImages.length <= 1) return;
      lightboxCurrentIndex = (lightboxCurrentIndex - 1 + lightboxImages.length) % lightboxImages.length;
      renderLightboxSlide();
    }

    function nextLightboxImage() {
      if (lightboxImages.length <= 1) return;
      lightboxCurrentIndex = (lightboxCurrentIndex + 1) % lightboxImages.length;
      renderLightboxSlide();
    }

    function closeImageLightbox() {
      const overlay = $("imageLightbox");
      const img = $("lightboxImg");
      if (overlay) overlay.hidden = true;
      if (img) img.src = "";
      lightboxImages = [];
      document.body.style.overflow = "";
    }

    /* ==========================================================================
       NAVEGAÇÃO POR ATALHOS DE TECLADO (POWER USER / TWEETDECK EXPERIENCE)
       ========================================================================== */

    let currentFocusedPost = null;
    let activeDeckCol = "timeline";

    function updateActiveDeckColUI() {
      document.querySelectorAll(".deck-col").forEach(col => {
        col.classList.toggle("is-active-col", viewMode === "deck" && col.dataset.col === activeDeckCol);
      });
    }

    function setKeyboardFocusedPost(postEl, shouldScroll = true) {
      if (currentFocusedPost && currentFocusedPost !== postEl) {
        currentFocusedPost.classList.remove("is-keyboard-focused");
      }
      currentFocusedPost = postEl;
      if (currentFocusedPost) {
        currentFocusedPost.classList.add("is-keyboard-focused");
        const col = currentFocusedPost.closest(".deck-col");
        if (col && col.dataset.col) {
          activeDeckCol = col.dataset.col;
          updateActiveDeckColUI();
        }
        if (shouldScroll) {
          currentFocusedPost.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
      }
    }

    function clearKeyboardFocusedPost() {
      if (currentFocusedPost) {
        currentFocusedPost.classList.remove("is-keyboard-focused");
        currentFocusedPost = null;
      }
    }

    function getActivePostsContainer() {
      if (viewMode === "deck") {
        if ($("colThread") && !$("colThread").hidden && (activeDeckCol === "thread" || (currentFocusedPost && $("colThread").contains(currentFocusedPost)))) {
          return $("deckThreadContent");
        }
        const map = {
          timeline: $("feed"),
          explore: $("efeed"),
          search: $("sfeed"),
          saved: $("savedFeed"),
          notifs: $("nfeed"),
          profile: $("profilePosts"),
          thread: $("deckThreadContent")
        };
        return map[activeDeckCol] || $("feed");
      } else {
        const capTab = tab.charAt(0).toUpperCase() + tab.slice(1);
        const th = $("thread" + capTab);
        if (th && !th.hidden && th.children.length > 0) {
          return th;
        }
        const map = {
          timeline: $("feed"),
          explore: $("efeed"),
          search: $("sfeed"),
          saved: $("savedFeed"),
          notifs: $("nfeed"),
          profile: $("profilePosts")
        };
        return map[tab] || $("feed");
      }
    }

    function navigateKeyboardPost(direction) {
      const container = getActivePostsContainer();
      if (!container) return;
      const posts = Array.from(container.querySelectorAll("article.post")).filter(p => !p.hidden && p.offsetParent !== null);
      if (!posts.length) return;

      let nextIndex = 0;
      if (currentFocusedPost && posts.includes(currentFocusedPost)) {
        const curIdx = posts.indexOf(currentFocusedPost);
        nextIndex = curIdx + direction;
        if (nextIndex < 0) nextIndex = 0;
        if (nextIndex >= posts.length) nextIndex = posts.length - 1;
      } else {
        const viewportTop = viewMode === "deck" && container.parentElement ? container.parentElement.getBoundingClientRect().top : 0;
        const found = posts.find(p => {
          const r = p.getBoundingClientRect();
          return r.bottom > viewportTop + 50 && r.top < window.innerHeight;
        });
        const startIdx = found ? posts.indexOf(found) : 0;
        nextIndex = direction > 0 ? startIdx : Math.max(0, startIdx - 1);
      }

      setKeyboardFocusedPost(posts[nextIndex], true);
    }

    function replyToFocusedPost() {
      if (!currentFocusedPost) return;
      const replyBtn = currentFocusedPost.querySelector(".act-reply");
      if (replyBtn) {
        replyBtn.click();
        setTimeout(() => {
          const txt = $("text");
          if (txt) {
            txt.focus();
            txt.selectionStart = txt.selectionEnd = txt.value.length;
          }
        }, 60);
      }
    }

    function likeFocusedPost() {
      if (!currentFocusedPost) return;
      const likeBtn = currentFocusedPost.querySelector(".act-like");
      if (likeBtn) likeBtn.click();
    }

    function boostFocusedPost() {
      if (!currentFocusedPost) return;
      const boostBtn = currentFocusedPost.querySelector(".act-boost");
      if (boostBtn) boostBtn.click();
    }

    function saveFocusedPost() {
      if (!currentFocusedPost) return;
      const saveBtn = currentFocusedPost.querySelector(".act-save");
      if (saveBtn) saveBtn.click();
    }

    function openFocusedPostThread() {
      if (!currentFocusedPost) return;
      const threadBtn = currentFocusedPost.querySelector(".act-thread");
      if (threadBtn) {
        threadBtn.click();
      } else {
        currentFocusedPost.click();
      }
    }

    function focusComposer() {
      if (viewMode === "deck") {
        if (!deckColumns.includes("compose")) {
          addDeckColumn("compose");
        } else {
          $("colCompose")?.scrollIntoView({ behavior: "smooth", inline: "start" });
        }
      }
      const txt = $("text");
      if (txt) {
        txt.focus();
        txt.selectionStart = txt.selectionEnd = txt.value.length;
      }
    }

    function focusSearch() {
      if (viewMode === "deck") {
        if (!deckColumns.includes("search")) {
          addDeckColumn("search");
        } else {
          $("colSearch")?.scrollIntoView({ behavior: "smooth", inline: "start" });
        }
      } else {
        setTab("search");
      }
      const inp = $("searchInput");
      if (inp) {
        setTimeout(() => {
          inp.focus();
          inp.select();
        }, 50);
      }
    }

    function scrollActiveColTop() {
      if (viewMode === "deck") {
        const map = {
          timeline: $("colTimelineBody"),
          explore: $("colExploreBody"),
          search: $("colSearchBody"),
          saved: $("colSavedBody"),
          notifs: $("colNotifsBody"),
          messages: $("colMessagesBody"),
          lists: $("colListsBody"),
          profile: $("colProfileBody"),
          thread: $("colThreadBody")
        };
        const b = map[activeDeckCol];
        if (b) b.scrollTo({ top: 0, behavior: "smooth" });
        const pillMap = {
          timeline: $("timelineNewPostsPill"),
          explore: $("exploreNewPostsPill"),
          notifs: $("notifsNewPostsPill")
        };
        if (pillMap[activeDeckCol] && !pillMap[activeDeckCol].hidden) {
          pillMap[activeDeckCol].click();
        }
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
        const pillMap = {
          timeline: $("timelineNewPostsPill"),
          explore: $("exploreNewPostsPill"),
          notifs: $("notifsNewPostsPill")
        };
        if (pillMap[tab] && !pillMap[tab].hidden) {
          pillMap[tab].click();
        }
      }
    }

    function jumpToColumnOrTab(key) {
      const colMap = {
        "1": "timeline",
        "2": "explore",
        "3": "search",
        "4": "saved",
        "5": "notifs",
        "6": "messages",
        "7": "profile"
      };
      const target = colMap[key];
      if (!target) return;
      setTab(target);
      activeDeckCol = target;
      updateActiveDeckColUI();
      clearKeyboardFocusedPost();
    }

    let _lastModalTriggerEl = null;

    function rememberModalFocus() {
      const ae = document.activeElement;
      if (ae && ae !== document.body && typeof ae.focus === "function") {
        _lastModalTriggerEl = ae;
      }
    }

    function restoreModalFocus() {
      if (!isAnyModalOpen()) {
        document.body.style.overflow = "";
        if (_lastModalTriggerEl && _lastModalTriggerEl.isConnected && typeof _lastModalTriggerEl.focus === "function") {
          try { _lastModalTriggerEl.focus(); } catch (_) { }
        }
        _lastModalTriggerEl = null;
      }
    }

    function openShortcutsModal() {
      const overlay = $("shortcutsOverlay");
      if (!overlay) return;
      rememberModalFocus();
      overlay.hidden = false;
      document.body.style.overflow = "hidden";
    }

    function closeShortcutsModal() {
      const overlay = $("shortcutsOverlay");
      if (!overlay) return;
      overlay.hidden = true;
      restoreModalFocus();
    }

    let lanInfoCache = null;

    async function fetchLanInfo() {
      try {
        const res = await api("/api/lan");
        lanInfoCache = res;
        return res;
      } catch (e) {
        return { lan: false, url: "http://127.0.0.1:8000", local_ip: "127.0.0.1", qr_svg: "" };
      }
    }

    async function updateLanBadges() {
      const info = lanInfoCache || await fetchLanInfo();
      if ($("headerLanBadge")) {
        $("headerLanBadge").hidden = !info.lan;
      }
      if ($("settingsLanBadgeText")) {
        const isEn = (currentLang === "en");
        const t = info.lan
          ? (isEn ? `🟢 Active on local network (${info.local_ip})` : `🟢 Ativo na rede local (${info.local_ip})`)
          : (isEn ? "⚪ Inactive (computer only)" : "⚪ Inativo (apenas no computador)");
        $("settingsLanBadgeText").textContent = t;
      }
    }

    async function openMobileModal() {
      const overlay = $("mobileModalOverlay");
      if (!overlay) return;
      rememberModalFocus();
      overlay.hidden = false;
      document.body.style.overflow = "hidden";

      const info = await fetchLanInfo();
      const h = (window.location.hostname || "").toLowerCase();
      const isClientTs = h.endsWith(".ts.net") || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+$/.test(h);
      const tsUrl = (info && info.tailscale_url) || (isClientTs ? window.location.origin : "");
      const tsWrap = $("mobileTailscaleWrap");

      if (info && info.lan) {
        if ($("mobileLanActiveWrap")) $("mobileLanActiveWrap").hidden = false;
        if ($("mobileLanInactiveWrap")) $("mobileLanInactiveWrap").hidden = true;
        if ($("mobileQrSvg")) {
          $("mobileQrSvg").innerHTML = (isClientTs && info.tailscale_qr_svg) ? info.tailscale_qr_svg : (info.qr_svg || "");
        }
        if ($("mobileUrlText")) $("mobileUrlText").textContent = info.url || "";
        if (tsWrap) tsWrap.hidden = !tsUrl;
        if ($("mobileTailscaleUrlText")) $("mobileTailscaleUrlText").textContent = tsUrl || "";
      } else {
        if ($("mobileLanActiveWrap")) $("mobileLanActiveWrap").hidden = true;
        if ($("mobileLanInactiveWrap")) $("mobileLanInactiveWrap").hidden = false;
        if (tsWrap) tsWrap.hidden = true;
      }
    }

    function closeMobileModal() {
      const overlay = $("mobileModalOverlay");
      if (!overlay) return;
      overlay.hidden = true;
      restoreModalFocus();
    }

    function isAnyModalOpen() {
      const modalIds = [
        "confirmModalOverlay",
        "mobileModalOverlay",
        "setupOverlay",
        "partialPostOverlay",
        "userProfileOverlay",
        "draftsOverlay",
        "scheduledOverlay",
        "catchUpOverlay",
        "cropModalOverlay",
        "readerOverlay",
        "crossPostOverlay",
        "shortcutsOverlay",
        "imageLightbox",
        "newConvoModalOverlay",
        "gifPickerOverlay",
        "editPostOverlay"
      ];
      return modalIds.some(id => {
        const el = $(id);
        return el && !el.hidden;
      });
    }

    let confirmModalResolver = null;

    function closeConfirmModal(result = false) {
      const overlay = $("confirmModalOverlay");
      if (overlay) overlay.hidden = true;
      if (confirmModalResolver) {
        const resolve = confirmModalResolver;
        confirmModalResolver = null;
        resolve(Boolean(result));
      }
    }

    function askConfirm(message, opts = {}) {
      const overlay = $("confirmModalOverlay");
      const titleEl = $("confirmModalTitle");
      const msgEl = $("confirmModalMessage");
      const okBtn = $("confirmModalOkBtn");
      const cancelBtn = $("confirmModalCancelBtn");
      if (!overlay || !msgEl || !okBtn) {
        return Promise.resolve(window.confirm(message));
      }
      if (confirmModalResolver) closeConfirmModal(false);
      if (titleEl) titleEl.textContent = opts.title || t("common.confirm_title");
      msgEl.textContent = String(message || "");
      if (cancelBtn) cancelBtn.hidden = false;
      okBtn.textContent = opts.okText || t("common.confirm_btn");
      overlay.hidden = false;
      setTimeout(() => okBtn.focus(), 40);
      return new Promise(resolve => {
        confirmModalResolver = resolve;
      });
    }

    function showAppAlert(message, title = null) {
      const overlay = $("confirmModalOverlay");
      const titleEl = $("confirmModalTitle");
      const msgEl = $("confirmModalMessage");
      const okBtn = $("confirmModalOkBtn");
      const cancelBtn = $("confirmModalCancelBtn");
      if (!overlay || !msgEl || !okBtn) {
        window.alert(message);
        return Promise.resolve();
      }
      if (confirmModalResolver) closeConfirmModal(false);
      if (titleEl) titleEl.textContent = title || t("common.alert_title");
      msgEl.textContent = String(message || "");
      if (cancelBtn) cancelBtn.hidden = true;
      okBtn.textContent = t("common.ok");
      overlay.hidden = false;
      setTimeout(() => okBtn.focus(), 40);
      return new Promise(resolve => {
        confirmModalResolver = resolve;
      });
    }

    if ($("confirmModalOkBtn")) $("confirmModalOkBtn").onclick = () => closeConfirmModal(true);
    if ($("confirmModalCancelBtn")) $("confirmModalCancelBtn").onclick = () => closeConfirmModal(false);
    if ($("closeConfirmModalBtn")) $("closeConfirmModalBtn").onclick = () => closeConfirmModal(false);
    if ($("confirmModalOverlay")) {
      $("confirmModalOverlay").addEventListener("click", (e) => {
        if (e.target === $("confirmModalOverlay")) closeConfirmModal(false);
      });
    }

    let _lastPointerStart = { ts: 0, post: null, quote: null, inMediaOrControl: false };

    function recordPointerStart(e) {
      const tEl = e && e.target && e.target.closest ? e.target : null;
      if (!tEl) return;
      _lastPointerStart = {
        ts: Date.now(),
        post: tEl.closest("article.post"),
        quote: tEl.closest(".quote-card"),
        inMediaOrControl: Boolean(tEl.closest("a, button, input, textarea, select, video, .media, .author-link"))
      };
    }

    function shouldSuppressPostCardClick(postEl) {
      if (Date.now() - _lastPointerStart.ts >= 800) return false;
      if (_lastPointerStart.inMediaOrControl) return true;
      return Boolean(_lastPointerStart.post && postEl && _lastPointerStart.post !== postEl);
    }

    document.addEventListener("pointerdown", recordPointerStart, { capture: true, passive: true });
    document.addEventListener("touchstart", recordPointerStart, { capture: true, passive: true });

    document.addEventListener("click", (e) => {
      const post = e.target.closest("article.post");
      if (post && !e.target.closest("a, button, input, textarea, select")) {
        setKeyboardFocusedPost(post, false);
      }
      const col = e.target.closest(".deck-col");
      if (col && col.dataset.col) {
        activeDeckCol = col.dataset.col;
        updateActiveDeckColUI();
      }
    }, true);

    window.addEventListener("keydown", (e) => {
      // 0. Focus trap dentro de modais abertos
      if (e.key === "Tab" && isAnyModalOpen()) {
        const openModals = Array.from(document.querySelectorAll(".setup-overlay:not([hidden]), #imageLightbox:not([hidden])"));
        const topModal = openModals[openModals.length - 1];
        if (topModal) {
          const focusables = Array.from(topModal.querySelectorAll('button:not([disabled]):not([hidden]), [href], input:not([disabled]):not([hidden]), select:not([disabled]):not([hidden]), textarea:not([disabled]):not([hidden]), [tabindex]:not([tabindex="-1"])'))
            .filter(el => el.offsetParent !== null);
          if (focusables.length) {
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (e.shiftKey && (document.activeElement === first || !topModal.contains(document.activeElement))) {
              e.preventDefault();
              last.focus();
            } else if (!e.shiftKey && (document.activeElement === last || !topModal.contains(document.activeElement))) {
              e.preventDefault();
              first.focus();
            }
          }
        }
      }

      // 1. Atalho universal de submissão (Cmd+Enter / Ctrl+Enter) dentro de campos de composição
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        if (document.activeElement === $("text")) {
          e.preventDefault();
          const sendBtn = $("send");
          if (sendBtn && !sendBtn.disabled) sendBtn.click();
          return;
        }
        if (document.activeElement === $("crossComment")) {
          e.preventDefault();
          const submitBtn = $("submitCrossPost");
          if (submitBtn && !submitBtn.disabled) submitBtn.click();
          return;
        }
      }

      // 2. Tecla Escape: fecho contextual em cascata
      if (e.key === "Escape") {
        if ($("confirmModalOverlay") && !$("confirmModalOverlay").hidden) {
          closeConfirmModal(false);
          return;
        }
        const lightbox = $("imageLightbox");
        if (lightbox && !lightbox.hidden) {
          closeImageLightbox();
          return;
        }
        if ($("mobileModalOverlay") && !$("mobileModalOverlay").hidden) {
          closeMobileModal();
          return;
        }
        if ($("shortcutsOverlay") && !$("shortcutsOverlay").hidden) {
          closeShortcutsModal();
          return;
        }
        if ($("setupOverlay") && !$("setupOverlay").hidden && $("closeSetup") && !$("closeSetup").hidden) {
          closeSetup();
          return;
        }
        if ($("partialPostOverlay") && !$("partialPostOverlay").hidden) {
          closePartialPostModal();
          return;
        }
        if ($("crossPostOverlay") && !$("crossPostOverlay").hidden) {
          closeCrossPostModal();
          return;
        }
        if ($("userProfileOverlay") && !$("userProfileOverlay").hidden) {
          closeUserProfileModal();
          return;
        }
        if ($("draftsOverlay") && !$("draftsOverlay").hidden) {
          closeDraftsModal();
          return;
        }
        if ($("scheduledOverlay") && !$("scheduledOverlay").hidden) {
          closeScheduledModal();
          return;
        }
        if ($("catchUpOverlay") && !$("catchUpOverlay").hidden) {
          closeCatchUpModal();
          return;
        }
        if ($("readerOverlay") && !$("readerOverlay").hidden) {
          closeReaderModal();
          return;
        }
        if ($("newConvoModalOverlay") && !$("newConvoModalOverlay").hidden) {
          closeNewConvoModal();
          return;
        }
        if ($("gifPickerOverlay") && !$("gifPickerOverlay").hidden) {
          closeGifPicker();
          return;
        }
        if ($("editPostOverlay") && !$("editPostOverlay").hidden) {
          closeEditPostModal();
          return;
        }
        if ($("cropModalOverlay") && !$("cropModalOverlay").hidden) {
          $("closeCropModal")?.click();
          return;
        }
        if (activeBoostMenu) {
          closeBoostMenu();
          return;
        }
        if (document.body.classList.contains("mobile-compose-open")) {
          closeMobileCompose();
          return;
        }
        if (activeConvo) {
          closeConvoThread();
          return;
        }
        if (viewMode === "deck" && $("colThread") && !$("colThread").hidden) {
          closeDeckThread();
          return;
        }
        if (viewMode !== "deck") {
          const capTab = tab.charAt(0).toUpperCase() + tab.slice(1);
          const th = $("thread" + capTab);
          if (th && !th.hidden && th.children.length > 0) {
            closeColumnThread(tab);
            return;
          }
        }
        if (currentFocusedPost) {
          clearKeyboardFocusedPost();
          return;
        }
        if (document.activeElement && (document.activeElement.tagName === "INPUT" || document.activeElement.tagName === "TEXTAREA")) {
          document.activeElement.blur();
          return;
        }
      }

      // 3. Navegação do Lightbox de imagens
      const lightbox = $("imageLightbox");
      if (lightbox && !lightbox.hidden) {
        if (e.key === "ArrowLeft") {
          prevLightboxImage();
        } else if (e.key === "ArrowRight") {
          nextLightboxImage();
        }
        return;
      }

      // 4. Se algum modal estiver aberto, não processar atalhos de navegação
      if (isAnyModalOpen()) return;

      // 5. Se o utilizador estiver a escrever num campo de texto ou formulário, não intercetar
      const activeEl = document.activeElement;
      if (activeEl) {
        const tag = activeEl.tagName ? activeEl.tagName.toLowerCase() : "";
        if (tag === "input" || tag === "textarea" || tag === "select" || activeEl.isContentEditable) {
          return;
        }
      }

      // 6. Não interferir com atalhos de sistema/navegador que utilizem Cmd/Ctrl/Alt
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      // 7. Processamento dos atalhos de navegação e ações
      const k = e.key.toLowerCase();

      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        navigateKeyboardPost(1);
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        navigateKeyboardPost(-1);
      } else if (e.key === "Enter" || k === "o") {
        if (currentFocusedPost) {
          e.preventDefault();
          openFocusedPostThread();
        }
      } else if (k === "r") {
        if (currentFocusedPost) {
          e.preventDefault();
          replyToFocusedPost();
        }
      } else if (k === "l") {
        if (currentFocusedPost) {
          e.preventDefault();
          likeFocusedPost();
        }
      } else if (k === "t") {
        if (currentFocusedPost) {
          e.preventDefault();
          boostFocusedPost();
        }
      } else if (k === "s") {
        if (currentFocusedPost) {
          e.preventDefault();
          saveFocusedPost();
        }
      } else if (k === "n" || k === "c") {
        e.preventDefault();
        focusComposer();
      } else if (e.key === "/") {
        e.preventDefault();
        focusSearch();
      } else if (e.key === ".") {
        e.preventDefault();
        scrollActiveColTop();
      } else if (e.key >= "1" && e.key <= "7") {
        e.preventDefault();
        jumpToColumnOrTab(e.key);
      } else if (k === "m") {
        e.preventDefault();
        toggleThemeQuick();
      } else if (e.key === "?") {
        e.preventDefault();
        openShortcutsModal();
      }
    });

    function attachPostTranslator(container, textToTranslate) {
      if (!textToTranslate || !textToTranslate.trim()) return;
      const wrap = el("div", "post-translate-wrap");
      const link = el("button", "post-translate-link");
      link.type = "button";
      link.innerHTML = ICONS.translate + ' <span>' + t("actions.translate") + '</span>';
      let translatedBox = null;
      let isTranslating = false;

      link.onclick = async (e) => {
        e.stopPropagation();
        if (translatedBox) {
          translatedBox.hidden = !translatedBox.hidden;
          return;
        }
        if (isTranslating) return;
        isTranslating = true;
        link.innerHTML = ICONS.translate + ' <span>' + (currentLang === "en" ? "Translating..." : "A traduzir...") + '</span>';
        link.disabled = true;

        try {
          const res = await api("/api/translate", {
            text: textToTranslate,
            target_lang: currentLang
          });
          if (res && res.translated) {
            translatedBox = el("div", "post-translated-box");
            const badge = el("div", "post-translated-badge");
            badge.innerHTML = ICONS.translate + ' <span>' + t("actions.translated_with_ai") + '</span>';
            const content = el("div", "post-translated-text", res.translated);
            translatedBox.append(badge, content);
            wrap.append(translatedBox);
            link.innerHTML = ICONS.translate + ' <span>' + t("actions.translate") + '</span>';
          } else {
            throw new Error(res?.error || "Falha na tradução");
          }
        } catch (err) {
          link.replaceChildren("⚠️ ", el("span", null, err.message || "Erro"));
          setTimeout(() => {
            link.innerHTML = ICONS.translate + ' <span>' + t("actions.translate") + '</span>';
          }, 3000);
        } finally {
          isTranslating = false;
          link.disabled = false;
        }
      };

      wrap.append(link);
      container.append(wrap);
    }

    function renderMedia(mediaList) {
      if (!mediaList || !mediaList.length) return null;
      const m = el("div", "media");
      const imgList = mediaList.filter(x => x && x.type !== "video" && x.type !== "gifv" && x.type !== "external");

      for (const x of mediaList) {
        if (x.type === "video" || x.type === "gifv") {
          const v = el("video", "post-video");
          v.controls = true;
          v.preload = "metadata";
          v.playsInline = true;
          if (su(x.thumb)) v.poster = x.thumb;
          if (x.aspectRatio && x.aspectRatio.width > 0 && x.aspectRatio.height > 0) {
            v.style.aspectRatio = Number(x.aspectRatio.width) + " / " + Number(x.aspectRatio.height);
          } else if (su(x.thumb)) {
            const probeImg = new Image();
            probeImg.onload = () => {
              if (!v.style.aspectRatio && probeImg.naturalWidth > 0 && probeImg.naturalHeight > 0) {
                v.style.aspectRatio = probeImg.naturalWidth + " / " + probeImg.naturalHeight;
              }
            };
            probeImg.src = x.thumb;
          }
          const lockVideoAspect = () => {
            if (!v.style.aspectRatio && v.clientWidth > 0 && v.clientHeight > 0) {
              v.style.aspectRatio = v.clientWidth + " / " + v.clientHeight;
            }
          };
          v.addEventListener("pointerdown", lockVideoAspect, { passive: true });
          v.addEventListener("touchstart", lockVideoAspect, { passive: true });
          v.addEventListener("loadedmetadata", () => {
            if (v.videoWidth > 0 && v.videoHeight > 0) {
              v.style.aspectRatio = v.videoWidth + " / " + v.videoHeight;
            }
          });
          v.addEventListener("click", (e) => e.stopPropagation());
          if (x.type === "gifv") {
            v.autoplay = true;
            v.loop = true;
            v.muted = true;
          }
          attachVideo(v, su(x.url));
          if (x.type !== "gifv") {
            v.addEventListener("play", () => {
              document.querySelectorAll("video").forEach(other => {
                if (other !== v && !other.paused && !other.loop) {
                  try { other.pause(); } catch (_) { }
                }
              });
            });
            const onVideoStop = () => {
              if (_deferredTimelineRender && !isFeedVideoPlaying($("feed"))) {
                const f = $("feed");
                const a = captureScrollAnchor("timeline", f);
                if (a && a.atTop) {
                  _deferredTimelineRender = false;
                  render();
                }
              }
            };
            v.addEventListener("pause", onVideoStop);
            v.addEventListener("ended", onVideoStop);
          }
          m.append(v);
        } else if (x.type === "external") {
          const a = el("a", "ext-card" + (x.thumb ? "" : " no-thumb"));
          a.href = su(x.url) || "#"; a.target = "_blank"; a.rel = "opener";
          if (x.thumb) {
            const img = el("img"); img.src = su(x.thumb) || ""; img.loading = "lazy"; a.append(img);
          } else {
            const ph = el("div", "ext-placeholder");
            ph.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><use href="#i-draft"/></svg>';
            a.append(ph);
          }
          const info = el("div", "ext-info");
          const domRow = el("div", "ext-domain-row");
          let hostLabel = "";
          try {
            hostLabel = new URL(x.url).hostname;
          } catch (_) { }
          domRow.append(el("span", "ext-domain", hostLabel || "LINK"));
          const safeExtUrl = su(x.url);
          if (safeExtUrl) {
            const readBtn = el("button", "ext-read-btn");
            readBtn.innerHTML = '<svg class="ico-inline" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-book"/></svg>';
            readBtn.append(" " + t("post.read_clean"));
            readBtn.type = "button";
            readBtn.onclick = (e) => {
              e.preventDefault();
              e.stopPropagation();
              openArticleReader(safeExtUrl, x);
            };
            domRow.append(readBtn);
          }
          info.append(domRow);
          if (x.title) info.append(el("b", null, x.title));
          if (x.description) info.append(el("p", null, x.description));
          a.append(info);
          m.append(a);
        } else {
          const wrap = el("div", "media-img-wrap");
          const img = el("img");
          const fullUrl = su(x.url || x.thumb) || "";
          img.src = fullUrl;
          img.alt = x.alt || "";
          img.loading = "lazy";
          img.style.cursor = "zoom-in";
          const idx = imgList.indexOf(x);
          img.onclick = (e) => {
            e.stopPropagation();
            openImageLightbox(imgList, idx >= 0 ? idx : 0);
          };
          wrap.append(img);
          if (x.is_gif || /\.gif(\?|$)/i.test(x.url || "")) {
            wrap.append(el("span", "media-gif-badge", "GIF"));
          }
          const altText = (x.alt || "").trim();
          if (altText) {
            const altBtn = el("button", "media-alt-badge", "ALT");
            altBtn.type = "button";
            altBtn.title = t("post.alt_view");
            altBtn.setAttribute("aria-label", t("post.alt_view"));
            altBtn.setAttribute("aria-expanded", "false");
            const pop = el("div", "media-alt-popover", altText);
            pop.hidden = true;
            pop.onclick = (e) => e.stopPropagation();
            altBtn.onclick = (e) => {
              e.stopPropagation();
              const willShow = pop.hidden;
              pop.hidden = !willShow;
              altBtn.setAttribute("aria-expanded", String(willShow));
            };
            wrap.append(altBtn, pop);
          }
          m.append(wrap);
        }
      }
      return m;
    }

    function renderQuote(q) {
      if (!q) return null;
      if (!q.ref && q.url) {
        if (q.network === "bluesky" || (!q.network && q.url.includes("bsky.app"))) {
          const m = q.url.match(/bsky\.app\/profile\/([^/?#]+)\/post\/([^/?#]+)/);
          if (m) {
            q.ref = { uri: "at://" + m[1] + "/app.bsky.feed.post/" + m[2] };
          }
        } else if (q.network === "mastodon" || (!q.network && !q.url.includes("bsky.app"))) {
          const m = q.url.match(/\/(\d+)(?:[/?#]|$)/);
          if (m) {
            q.ref = { id: m[1] };
          }
        }
      }
      const card = el("div", "quote-card");
      card.title = t("actions.view_thread");
      const head = el("div", "quote-head");
      const onAuthorClick = (e) => {
        e.stopPropagation();
        openUserProfile(q.network, q.author_id || q.author_handle || q.handle);
      };
      if (q.avatar) {
        const av = el("img", "quote-av author-link");
        av.src = su(q.avatar) || "";
        av.loading = "lazy";
        av.title = t("post.view_profile", { name: q.name || q.handle });
        av.onclick = onAuthorClick;
        head.append(av);
      }
      const who = el("div", "quote-who");
      const bQName = el("b", "author-link");
      if (q.name_html) bQName.innerHTML = q.name_html;
      else bQName.textContent = q.name;
      bQName.title = t("post.view_profile", { name: q.name || q.handle });
      bQName.onclick = onAuthorClick;
      who.append(bQName, el("span", null, " " + q.handle));
      head.append(who);
      if (q.time) {
        const qWhen = el("span", "when", ago(q.time));
        qWhen.title = fullDateStr(q.time);
        head.append(qWhen);
      }
      if (q.url && !q.ref) {
        const ext = el("a", "quote-ext-link", "↗");
        ext.href = su(q.url) || "#";
        ext.target = "_blank";
        ext.rel = "opener";
        ext.title = t("post.view_web");
        head.append(ext);
      }
      card.append(head);
      if (q.html) {
        const body = el("div", "quote-body");
        body.innerHTML = q.html;
        body.addEventListener("click", (e) => handlePostHtmlClicks(e, q.network));
        card.append(body);
      }
      if (q.media && q.media.length) {
        const qm = renderMedia(q.media);
        if (qm) card.append(qm);
      }
      card.onclick = (e) => {
        if (e.target.closest("a, button, video, img, input, textarea, select, .media")) return;
        if (Date.now() - _lastPointerStart.ts < 800 && (_lastPointerStart.inMediaOrControl || (_lastPointerStart.quote && _lastPointerStart.quote !== card))) return;
        e.stopPropagation();
        openThread(q);
      };
      return card;
    }

    // --- SISTEMA DE POSTS GUARDADOS (BOOKMARKS) E COLEÇÕES ---
    let savedFilterQuery = "";
    let savedFilterCollection = "all";
    let editingSavedColId = null;

    function getPostKey(it) {
      if (!it) return "";
      if (it.network && it.id) return it.network + ":" + it.id;
      if (it.url) return it.url;
      if (it.ref && typeof it.ref === "object") {
        if (it.ref.uri) return "bsky:" + it.ref.uri;
        if (it.ref.id) return "masto:" + it.ref.id;
      }
      return (it.network || "") + ":" + (it.time || "") + ":" + (it.handle || "");
    }

    function normalizeSavedCollections(rawCols) {
      if (!Array.isArray(rawCols)) return [];
      const out = [];
      const seen = new Set();
      for (const c of rawCols) {
        if (!c || typeof c !== "object") continue;
        const id = String(c.id || "").trim().slice(0, 64);
        const name = String(c.name || "").trim().slice(0, 80);
        if (!id || !name || seen.has(id)) continue;
        seen.add(id);
        const item = { id, name };
        if (typeof c.created_at === "number" && Number.isFinite(c.created_at)) {
          item.created_at = Math.trunc(c.created_at);
        }
        out.push(item);
        if (out.length >= 100) break;
      }
      return out;
    }

    let _savedColsCache = null;
    let _savedPostsCache = null;

    function _invalidateSavedCaches() {
      _savedColsCache = null;
      _savedPostsCache = null;
    }

    try {
      window.addEventListener("storage", (ev) => {
        if (!ev || !ev.key || ev.key === "mastosky_saved_posts" || ev.key === "mastosky_saved_collections") {
          _invalidateSavedCaches();
        }
      });
    } catch (_) { }

    function _getSavedColsState() {
      if (_savedColsCache) return _savedColsCache;
      let list = [];
      try {
        const raw = localStorage.getItem("mastosky_saved_collections");
        list = raw ? normalizeSavedCollections(JSON.parse(raw)) : [];
      } catch (_) {
        list = [];
      }
      const byId = new Map();
      for (const c of list) byId.set(c.id, c);
      _savedColsCache = { list, byId };
      return _savedColsCache;
    }

    function _getSavedPostsState() {
      if (_savedPostsCache) return _savedPostsCache;
      let list = [];
      try {
        const raw = localStorage.getItem("mastosky_saved_posts");
        list = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(list)) list = [];
      } catch (_) {
        list = [];
      }
      const byKey = new Map();
      for (const p of list) {
        const k = getPostKey(p);
        if (k) byKey.set(k, p);
      }
      _savedPostsCache = { list, byKey };
      return _savedPostsCache;
    }

    function getSavedCollections() {
      return _getSavedColsState().list.slice();
    }

    function persistSavedCollections(cols) {
      const clean = normalizeSavedCollections(cols);
      try {
        localStorage.setItem("mastosky_saved_collections", JSON.stringify(clean));
        _savedColsCache = null;
        if (typeof scheduleServerSync === "function") {
          scheduleServerSync({ saved_collections: clean });
        }
        return true;
      } catch (err) {
        if (err.name === "QuotaExceededError" || err.code === 22) {
          showAppAlert(t("saved.quota_err") || "Limite de armazenamento atingido.");
        }
        return false;
      }
    }

    function getSavedPosts() {
      return _getSavedPostsState().list.slice();
    }

    function persistSavedPosts(list) {
      try {
        localStorage.setItem("mastosky_saved_posts", JSON.stringify(list));
        _savedPostsCache = null;
        if (typeof scheduleServerSync === "function") {
          scheduleServerSync({ saved_posts: list });
        }
        return true;
      } catch (err) {
        if (err.name === "QuotaExceededError" || err.code === 22) {
          showAppAlert(t("saved.quota_err") || "Limite de armazenamento atingido.");
        }
        return false;
      }
    }

    function getSavedPostRecord(it) {
      const key = getPostKey(it);
      if (!key) return null;
      return _getSavedPostsState().byKey.get(key) || null;
    }

    function getSavedPostCollectionId(it, colsOpt) {
      const rec = getSavedPostRecord(it);
      if (!rec || !rec.collection_id) return null;
      const cid = String(rec.collection_id);
      if (colsOpt) return colsOpt.some(c => c.id === cid) ? cid : null;
      return _getSavedColsState().byId.has(cid) ? cid : null;
    }

    function isPostSaved(it) {
      return Boolean(getSavedPostRecord(it));
    }

    function renderSaveButtonContent(btn, key, saved, colsOpt, savedMapOpt) {
      if (!btn) return;
      if (!saved) {
        btn.innerHTML = ICONS.bookmark;
        return;
      }
      const rec = savedMapOpt
        ? (key ? savedMapOpt.get(key) : null)
        : (key ? _getSavedPostsState().byKey.get(key) : null);
      const cid = (rec && rec.collection_id) ? String(rec.collection_id) : "";
      const colObj = cid
        ? (colsOpt ? colsOpt.find(c => c.id === cid) : _getSavedColsState().byId.get(cid))
        : null;
      btn.innerHTML = ICONS.bookmarkFill;
      if (colObj) {
        btn.append(el("span", "saved-col-chip", colObj.name));
      } else {
        btn.append(el("span", "saved-col-chip is-empty", t("saved.col_assign_chip")));
      }
    }

    function refreshAllVisibleSaveButtons() {
      const cols = getSavedCollections();
      const savedList = getSavedPosts();
      const savedMap = new Map();
      savedList.forEach(p => {
        const k = getPostKey(p);
        if (k) savedMap.set(k, p);
      });
      document.querySelectorAll(".act-save[data-post-key]").forEach(b => {
        const k = b.dataset.postKey || "";
        const isSaved = k ? savedMap.has(k) : false;
        b.classList.toggle("on", isSaved);
        b.title = isSaved ? t("actions.saved_rm") : t("actions.save");
        b.setAttribute("aria-label", b.title);
        renderSaveButtonContent(b, k, isSaved, cols, savedMap);
      });
    }

    function syncSaveButtonsUI(key, saved, btnEl) {
      const cols = getSavedCollections();
      const savedList = getSavedPosts();
      const savedMap = new Map();
      savedList.forEach(p => {
        const k = getPostKey(p);
        if (k) savedMap.set(k, p);
      });
      const applyBtnState = (b) => {
        b.classList.toggle("on", saved);
        b.title = saved ? t("actions.saved_rm") : t("actions.save");
        b.setAttribute("aria-label", b.title);
        renderSaveButtonContent(b, key, saved, cols, savedMap);
      };
      if (key) {
        document.querySelectorAll(`.act-save[data-post-key="${CSS.escape(key)}"]`).forEach(applyBtnState);
      }
      if (btnEl) applyBtnState(btnEl);
    }

    function showSavedToast(text) {
      const msg = $("msg");
      if (!msg || !text) return;
      msg.className = "msg";
      msg.textContent = text;
      setTimeout(() => {
        if (msg.textContent === text) msg.textContent = "";
      }, 2500);
    }

    function createSavedCollection(name) {
      const cleanName = String(name || "").trim().slice(0, 80);
      if (!cleanName) return null;
      const cols = getSavedCollections();
      const existing = cols.find(c => c.name.toLowerCase() === cleanName.toLowerCase());
      if (existing) return existing;
      const newCol = {
        id: "col_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
        name: cleanName,
        created_at: Date.now()
      };
      cols.push(newCol);
      persistSavedCollections(cols);
      renderSavedCollectionsBar(null, cols);
      return newCol;
    }

    function renameSavedCollection(colId, newName) {
      const cleanName = String(newName || "").trim().slice(0, 80);
      if (!cleanName || !colId) return false;
      const cols = getSavedCollections();
      const col = cols.find(c => c.id === colId);
      if (!col) return false;
      col.name = cleanName;
      persistSavedCollections(cols);
      refreshAllVisibleSaveButtons();
      renderSavedFeed();
      return true;
    }

    async function deleteSavedCollection(colId) {
      const cols = getSavedCollections();
      const col = cols.find(c => c.id === colId);
      if (!col) return;
      const confirmed = await askConfirm(t("saved.col_delete_confirm", { name: col.name }));
      if (!confirmed) return;

      const nextCols = cols.filter(c => c.id !== colId);
      persistSavedCollections(nextCols);

      const posts = getSavedPosts();
      let changedPosts = false;
      const nextPosts = posts.map(p => {
        if (p && p.collection_id === colId) {
          changedPosts = true;
          return { ...p, collection_id: null };
        }
        return p;
      });
      if (changedPosts) persistSavedPosts(nextPosts);

      if (savedFilterCollection === colId) savedFilterCollection = "all";
      closeSavedColForm();
      refreshAllVisibleSaveButtons();
      renderSavedFeed();
    }

    function removeSavedPost(it, btnEl) {
      const key = getPostKey(it);
      if (!key) return;
      const list = getSavedPosts();
      const idx = list.findIndex(p => getPostKey(p) === key);
      if (idx < 0) return;
      list.splice(idx, 1);
      persistSavedPosts(list);
      syncSaveButtonsUI(key, false, btnEl);
      showSavedToast(t("saved.toast_removed"));
      if (tab === "saved" || viewMode === "deck") {
        renderSavedFeed();
      }
    }

    function setPostCollection(it, colId) {
      const key = getPostKey(it);
      if (!key) return;
      const cols = getSavedCollections();
      const colObj = colId ? cols.find(c => c.id === String(colId)) : null;
      const targetColId = colObj ? colObj.id : null;

      const list = getSavedPosts();
      const idx = list.findIndex(p => getPostKey(p) === key);
      let wasNew = false;

      if (idx >= 0) {
        list[idx] = { ...list[idx], collection_id: targetColId };
      } else {
        list.unshift({ ...it, saved_at: Date.now(), collection_id: targetColId });
        wasNew = true;
      }

      persistSavedPosts(list);
      syncSaveButtonsUI(key, true, null);

      if (colObj) {
        showSavedToast(t("saved.toast_moved_col", { name: colObj.name }));
      } else {
        showSavedToast(wasNew ? t("saved.toast_saved") : t("saved.toast_removed_col"));
      }

      if (tab === "saved" || viewMode === "deck") {
        renderSavedFeed();
      }
    }

    function openSavedCollectionMenu(it, btnEl) {
      if (!btnEl) return;
      if (activeBoostMenu) {
        const isSame = activeBoostMenu._btn === btnEl;
        closeBoostMenu();
        if (isSame) return;
      }

      const menu = el("div", "boost-popover saved-col-popover");
      menu._btn = btnEl;

      const cols = getSavedCollections();
      const currentColId = getSavedPostCollectionId(it, cols);

      menu.append(el("div", "boost-header", t("saved.col_picker_title")));

      const listWrap = el("div", "saved-col-opt-list");
      let popEditingColId = null;
      let inp = null;
      let addBtn = null;

      const setPopoverCreateMode = () => {
        popEditingColId = null;
        if (inp) {
          inp.value = "";
          inp.placeholder = t("saved.col_create_ph");
        }
        if (addBtn) {
          addBtn.textContent = "+";
          addBtn.title = t("saved.col_save_btn");
          addBtn.setAttribute("aria-label", t("saved.col_save_btn"));
        }
      };

      const renderOptList = () => {
        listWrap.replaceChildren();
        const curCols = getSavedCollections();
        const activeColId = getSavedPostCollectionId(it, curCols);

        const mkOptionBtn = (id, label, iconHtml) => {
          const isSelected = (id === null && activeColId === null) || (id !== null && activeColId === id);
          const optBtn = el("button", "saved-col-opt-btn" + (isSelected ? " active" : ""));
          optBtn.type = "button";
          const icoWrap = el("span", "saved-col-opt-ico");
          icoWrap.innerHTML = iconHtml;
          optBtn.append(icoWrap);
          const nameSpan = el("span", "saved-col-opt-name", label);
          optBtn.append(nameSpan);
          if (isSelected) {
            optBtn.append(el("span", "saved-col-opt-check", "✓"));
          }
          optBtn.onclick = (e) => {
            e.stopPropagation();
            closeBoostMenu();
            setPostCollection(it, id);
          };
          return optBtn;
        };

        listWrap.append(mkOptionBtn(null, t("saved.col_none"), ICONS.bookmark));

        curCols.forEach(c => {
          const row = el("div", "saved-col-opt-row");
          const optBtn = mkOptionBtn(c.id, c.name, ICONS.folder);
          const editBtn = el("button", "saved-col-opt-act");
          editBtn.type = "button";
          editBtn.title = t("saved.col_rename_title");
          editBtn.setAttribute("aria-label", editBtn.title);
          editBtn.innerHTML = ICONS.edit;
          editBtn.onclick = (e) => {
            e.stopPropagation();
            popEditingColId = c.id;
            if (inp) {
              inp.value = c.name;
              inp.placeholder = t("saved.col_rename_ph");
              inp.focus();
              inp.select();
            }
            if (addBtn) {
              addBtn.textContent = "✓";
              addBtn.title = t("saved.col_save_btn");
              addBtn.setAttribute("aria-label", t("saved.col_save_btn"));
            }
          };

          const delBtn = el("button", "saved-col-opt-act danger");
          delBtn.type = "button";
          delBtn.title = t("saved.col_delete_title");
          delBtn.setAttribute("aria-label", delBtn.title);
          delBtn.innerHTML = ICONS.trash;
          delBtn.onclick = (e) => {
            e.stopPropagation();
            closeBoostMenu();
            deleteSavedCollection(c.id);
          };

          row.append(optBtn, editBtn, delBtn);
          listWrap.append(row);
        });
      };

      renderOptList();
      menu.append(listWrap, el("div", "boost-divider"));

      const form = el("div", "saved-col-pop-form");
      inp = document.createElement("input");
      inp.type = "text";
      inp.maxLength = 80;
      inp.autocomplete = "off";
      inp.placeholder = t("saved.col_create_ph");
      addBtn = el("button", "saved-col-pop-add", "+");
      addBtn.type = "button";
      addBtn.title = t("saved.col_save_btn");
      addBtn.setAttribute("aria-label", t("saved.col_save_btn"));

      const handleQuickSubmit = (e) => {
        if (e) e.stopPropagation();
        if (popEditingColId) {
          if (!renameSavedCollection(popEditingColId, inp.value)) {
            inp.focus();
            return;
          }
          setPopoverCreateMode();
          renderOptList();
          return;
        }
        const created = createSavedCollection(inp.value);
        if (!created) {
          inp.focus();
          return;
        }
        closeBoostMenu();
        setPostCollection(it, created.id);
      };

      inp.onclick = (e) => e.stopPropagation();
      inp.onkeydown = (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          handleQuickSubmit();
        } else if (e.key === "Escape" && popEditingColId) {
          e.preventDefault();
          e.stopPropagation();
          setPopoverCreateMode();
        }
      };
      addBtn.onclick = handleQuickSubmit;
      form.append(inp, addBtn);
      menu.append(form);

      if (isPostSaved(it)) {
        menu.append(el("div", "boost-divider"));
        const rmBtn = el("button", "saved-col-remove-btn");
        rmBtn.type = "button";
        rmBtn.innerHTML = ICONS.trash + " <span></span>";
        rmBtn.querySelector("span").textContent = t("actions.saved_rm");
        rmBtn.onclick = (e) => {
          e.stopPropagation();
          closeBoostMenu();
          removeSavedPost(it, btnEl && btnEl.classList.contains("act-save") ? btnEl : null);
        };
        menu.append(rmBtn);
      }

      document.body.append(menu);

      const rect = btnEl.getBoundingClientRect();
      const mw = menu.offsetWidth || 235;
      const mh = menu.offsetHeight || 220;
      const left = Math.max(10, Math.min(window.innerWidth - mw - 10, rect.left));
      const spaceBelow = window.innerHeight - rect.bottom;
      const top = spaceBelow < mh + 16 && rect.top > mh + 16
        ? Math.max(10, rect.top - mh - 4)
        : (rect.bottom + 4);
      menu.style.top = top + "px";
      menu.style.left = left + "px";

      activeBoostMenu = menu;
    }

    function toggleSavePost(it, btnEl) {
      if (btnEl && activeBoostMenu && activeBoostMenu._btn === btnEl && activeBoostMenu.classList.contains("saved-col-popover")) {
        closeBoostMenu();
        removeSavedPost(it, btnEl);
        return;
      }

      const key = getPostKey(it);
      if (!key) return;
      const list = getSavedPosts();
      const idx = list.findIndex(p => getPostKey(p) === key);

      if (idx < 0) {
        const inSavedFiltered = Boolean(
          savedFilterCollection &&
          savedFilterCollection !== "all" &&
          savedFilterCollection !== "none" &&
          ((btnEl && btnEl.closest("#pSaved")) || (viewMode === "single" && tab === "saved"))
        );
        const validCols = inSavedFiltered ? getSavedCollections() : [];
        const defaultColId = (inSavedFiltered && validCols.some(c => c.id === savedFilterCollection))
          ? savedFilterCollection
          : null;
        const clone = { ...it, saved_at: Date.now(), collection_id: defaultColId };
        list.unshift(clone);
        persistSavedPosts(list);
        syncSaveButtonsUI(key, true, btnEl);
        showSavedToast(t("saved.toast_saved"));
        if (tab === "saved" || viewMode === "deck") {
          renderSavedFeed();
        }
        if (btnEl && btnEl.isConnected) {
          openSavedCollectionMenu(it, btnEl);
        }
        return;
      }

      if (btnEl) {
        openSavedCollectionMenu(it, btnEl);
      } else {
        removeSavedPost(it, null);
      }
    }

    function openSavedColForm(colId = null) {
      const row = $("savedColFormRow");
      const inp = $("savedColNameInput");
      if (!row || !inp) return;
      editingSavedColId = colId || null;
      if (editingSavedColId) {
        const col = getSavedCollections().find(c => c.id === editingSavedColId);
        inp.value = col ? col.name : "";
        inp.placeholder = t("saved.col_rename_ph");
      } else {
        inp.value = "";
        inp.placeholder = t("saved.col_create_ph");
      }
      row.hidden = false;
      setTimeout(() => {
        inp.focus();
        inp.select();
      }, 20);
    }

    function closeSavedColForm() {
      const row = $("savedColFormRow");
      const inp = $("savedColNameInput");
      editingSavedColId = null;
      if (inp) inp.value = "";
      if (row) row.hidden = true;
    }

    function submitSavedColForm() {
      const inp = $("savedColNameInput");
      if (!inp) return;
      const val = inp.value.trim();
      if (!val) {
        inp.focus();
        return;
      }
      if (editingSavedColId) {
        renameSavedCollection(editingSavedColId, val);
        closeSavedColForm();
      } else {
        const created = createSavedCollection(val);
        closeSavedColForm();
        if (created) {
          savedFilterCollection = created.id;
          renderSavedFeed();
        }
      }
    }

    function renderSavedCollectionsBar(allSavedOpt, colsOpt) {
      const bar = $("savedCollectionsBar");
      if (!bar) return;

      const allSaved = allSavedOpt || getSavedPosts();
      const cols = colsOpt || getSavedCollections();
      const validColIds = new Set(cols.map(c => c.id));

      if (savedFilterCollection !== "all" && savedFilterCollection !== "none" && !validColIds.has(savedFilterCollection)) {
        savedFilterCollection = "all";
      }

      const counts = new Map();
      let uncategorizedCount = 0;
      allSaved.forEach(p => {
        const cid = (p && p.collection_id && validColIds.has(String(p.collection_id))) ? String(p.collection_id) : null;
        if (cid) counts.set(cid, (counts.get(cid) || 0) + 1);
        else uncategorizedCount++;
      });

      bar.replaceChildren();
      const pillsWrap = el("div", "saved-col-pills");

      const makePill = (filterKey, label, count, isCustomCol = false) => {
        const isActive = savedFilterCollection === filterKey;
        const btn = el("button", "saved-col-pill" + (isActive ? " active" : ""));
        btn.type = "button";
        btn.dataset.savedCol = filterKey;
        const lbl = el("span", "saved-col-pill-label", label);
        const cnt = el("span", "saved-col-count", String(count));
        btn.append(lbl, cnt);
        btn.onclick = () => {
          savedFilterCollection = filterKey;
          renderSavedFeed();
        };

        if (isCustomCol && isActive) {
          const acts = el("span", "saved-col-pill-acts");

          const mkAct = (cls, titleStr, iconHtml, actionFn) => {
            const actEl = el("span", cls);
            actEl.setAttribute("role", "button");
            actEl.setAttribute("tabindex", "0");
            actEl.title = titleStr;
            actEl.setAttribute("aria-label", titleStr);
            actEl.innerHTML = iconHtml;
            actEl.onclick = (e) => {
              e.stopPropagation();
              actionFn();
            };
            actEl.onkeydown = (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                actionFn();
              }
            };
            return actEl;
          };

          acts.append(
            mkAct("saved-col-pill-act", t("saved.col_rename_title"), ICONS.edit, () => openSavedColForm(filterKey)),
            mkAct("saved-col-pill-act danger", t("saved.col_delete_title"), ICONS.trash, () => deleteSavedCollection(filterKey))
          );
          btn.append(acts);
        }
        return btn;
      };

      pillsWrap.append(makePill("all", t("saved.col_all"), allSaved.length, false));
      if (cols.length > 0) {
        pillsWrap.append(makePill("none", t("saved.col_none"), uncategorizedCount, false));
      }
      cols.forEach(c => {
        pillsWrap.append(makePill(c.id, c.name, counts.get(c.id) || 0, true));
      });

      const addBtn = el("button", "saved-col-pill saved-col-add-btn", t("saved.col_new_btn"));
      addBtn.type = "button";
      addBtn.onclick = () => openSavedColForm(null);
      pillsWrap.append(addBtn);

      bar.append(pillsWrap);
    }

    function renderSavedFeed() {
      const feed = $("savedFeed");
      if (!feed) return;

      const allSaved = getSavedPosts();
      const cols = getSavedCollections();
      const colById = new Map(cols.map(c => [c.id, c]));

      renderSavedCollectionsBar(allSaved, cols);

      const savedBox = document.querySelector("#pSaved .saved-box");
      const isColFormOpen = Boolean($("savedColFormRow") && !$("savedColFormRow").hidden);
      if (savedBox) {
        savedBox.hidden = (allSaved.length === 0 && cols.length === 0 && !savedFilterQuery && !isColFormOpen);
      }

      let filtered = allSaved;

      if (savedFilterCollection === "none") {
        filtered = filtered.filter(p => !(p && p.collection_id && colById.has(String(p.collection_id))));
      } else if (savedFilterCollection && savedFilterCollection !== "all") {
        filtered = filtered.filter(p => p && String(p.collection_id || "") === savedFilterCollection);
      }

      if (savedFilterQuery) {
        const q = savedFilterQuery.toLowerCase();
        filtered = filtered.filter(p => {
          const txt = (p.text || "").toLowerCase();
          const author = (p.name || p.handle || "").toLowerCase();
          return txt.includes(q) || author.includes(q);
        });
      }

      if (muteMode === "hide") {
        filtered = filtered.filter(p => !getMutedMatch(p));
      }

      clearFeedContainer(feed);

      if (!filtered.length) {
        const empty = el("div", "drafts-empty");
        empty.innerHTML = `
      <svg class="ico" style="width:36px;height:36px;opacity:0.4"><use href="#i-bookmark"/></svg>
      <div><b>${allSaved.length ? t("saved.empty_filter") : t("saved.empty")}</b></div>
      <div style="font-size:12.5px;max-width:340px">${t("saved.empty_tip")}</div>
    `;
        feed.append(empty);
        return;
      }

      filtered.forEach(it => {
        const p = postCard(it);
        feed.append(p);
      });
    }

    function initSavedEvents() {
      const sInp = $("savedSearchInput");
      if (sInp) {
        sInp.oninput = (e) => {
          savedFilterQuery = (e.target.value || "").trim();
          renderSavedFeed();
        };
      }
      if ($("savedColSaveBtn")) $("savedColSaveBtn").onclick = submitSavedColForm;
      if ($("savedColCancelBtn")) $("savedColCancelBtn").onclick = closeSavedColForm;
      if ($("savedColNameInput")) {
        $("savedColNameInput").onkeydown = (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            submitSavedColForm();
          } else if (e.key === "Escape") {
            e.preventDefault();
            closeSavedColForm();
          }
        };
      }
    }

    const tabScrolls = {};

    function handlePostHtmlClicks(e, network) {
      const a = e.target.closest("a");
      if (!a) return;
      const href = a.getAttribute("href") || a.href || "";
      const txt = (a.textContent || "").trim();

      // 1. Hashtags: #tag ou links explícitos de hashtag
      const mBskyTag = href.match(/^https?:\/\/(?:[\w.-]+\.)?bsky\.app\/hashtag\/([^/?#]+)/i);
      const mMastoTag = (txt.startsWith("#") || a.classList.contains("hashtag")) ? href.match(/\/(?:tags|hashtag)\/([^/?#]+)/i) : null;
      const tagRaw = mBskyTag ? mBskyTag[1] : (mMastoTag ? mMastoTag[1] : (txt.startsWith("#") ? txt.slice(1) : ""));
      if (tagRaw) {
        e.preventDefault();
        e.stopPropagation();
        closeModalsForNavigation();
        const tagName = decodeURIComponent(tagRaw).replace(/^#/, "");
        if (typeof setSearchType === "function") setSearchType("posts");
        setTab("search");
        doSearch("#" + tagName);
        return;
      }

      // 2. Posts / Publicações do Bluesky e Mastodon: abrir conversa dentro do MastoSky
      const mBskyPost = href.match(/^https?:\/\/(?:[\w.-]+\.)?bsky\.app\/profile\/([^/?#]+)\/post\/([^/?#]+)/i);
      if (mBskyPost && networks.includes("bluesky")) {
        e.preventDefault();
        e.stopPropagation();
        closeModalsForNavigation();
        openThread({ network: "bluesky", url: href, ref: { url: href } }, false, a);
        return;
      }

      const mMastoPost = href.match(/^https?:\/\/[^/]+\/(?:@[^/?#]+|users\/[^/?#]+\/statuses)\/(\d+)(?:[/?#]|$)/i);
      if (mMastoPost && networks.includes("mastodon")) {
        e.preventDefault();
        e.stopPropagation();
        closeModalsForNavigation();
        openThread({ network: "mastodon", url: href, ref: { url: href, id: mMastoPost[1] } }, false, a);
        return;
      }

      // 3. Menções @user: apenas links diretos para perfis (sem /post/ ou sub-caminhos) ou textos que começam por @
      const mBskyProf = href.match(/^https?:\/\/(?:[\w.-]+\.)?bsky\.app\/profile\/([^/?#]+)\/?$/i);
      const mMastoProf = href.match(/^https?:\/\/[^/]+\/@([^/?#]+)\/?$/i);
      const targetNet = mBskyProf ? "bluesky" : (mMastoProf ? "mastodon" : (network || "bluesky"));
      if ((mBskyProf && networks.includes("bluesky"))
          || (mMastoProf && networks.includes("mastodon"))
          || txt.startsWith("@")
          || a.classList.contains("mention")
          || a.classList.contains("u-url")) {
        e.preventDefault();
        e.stopPropagation();
        let actor = href;
        if (mBskyProf) actor = decodeURIComponent(mBskyProf[1]);
        else if (mMastoProf) actor = decodeURIComponent(href);
        else if (txt.startsWith("@")) actor = txt;
        try { actor = decodeURIComponent(actor); } catch (_) { }
        openUserProfile(targetNet, actor);
        return;
      }
    }

    function openExternalLinkClick(e) {
      const a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!a || a.hasAttribute("download")) return;
      const href = su(a.getAttribute("href") || a.href || "");
      if (!href) return;
      a.target = "_blank";
      a.rel = "opener";
    }
    document.addEventListener("click", openExternalLinkClick, true);

    let crosstalkDedupEnabled = localStorage.getItem("mastosky_crosstalk_dedup") !== "false";
    let warnMissingAlt = localStorage.getItem("mastosky_warn_missing_alt") !== "false";
    let boostClusterEnabled = localStorage.getItem("mastosky_boost_cluster") !== "false";
    const expandedBoostClusters = new Set();
    const crosstalkActiveNet = new Map();
    const crosstalkDiscoveredPairs = new Map();

    function normalizeHandleToken(h) {
      let s = String(h || "").trim().toLowerCase();
      if (!s) return "";
      if (!s.startsWith("@")) s = "@" + s;
      return s;
    }

    let handleMappings = (() => {
      try {
        const raw = localStorage.getItem("mastosky_handle_mappings");
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.filter(m => m && m.bluesky && m.mastodon) : [];
      } catch (_) {
        return [];
      }
    })();

    function saveHandleMappings(syncServer = true) {
      try { localStorage.setItem("mastosky_handle_mappings", JSON.stringify(handleMappings)); } catch (_) { }
      if (syncServer && typeof syncPrefsToServer === "function") syncPrefsToServer();
    }

    function getAllActiveHandlePairs() {
      const seen = new Set();
      const list = [];
      for (const m of handleMappings) {
        const b = normalizeHandleToken(m.bluesky);
        const ms = normalizeHandleToken(m.mastodon);
        if (!b || !ms) continue;
        const key = b + "|" + ms;
        if (seen.has(key)) continue;
        seen.add(key);
        list.push({ bluesky: b, mastodon: ms, name: m.name || "", explicit: true });
      }
      for (const [, p] of crosstalkDiscoveredPairs.entries()) {
        const b = normalizeHandleToken(p.bluesky);
        const ms = normalizeHandleToken(p.mastodon);
        if (!b || !ms) continue;
        const key = b + "|" + ms;
        if (seen.has(key)) continue;
        seen.add(key);
        list.push({ bluesky: b, mastodon: ms, name: p.name || "", explicit: false });
      }
      return list;
    }

    function findMappedHandle(rawHandle, targetNet) {
      const norm = normalizeHandleToken(rawHandle);
      if (!norm) return null;
      const pairs = getAllActiveHandlePairs();
      for (const p of pairs) {
        if (p.bluesky === norm || p.mastodon === norm) {
          return targetNet === "mastodon" ? p.mastodon : p.bluesky;
        }
      }
      return null;
    }

    function applyHandleMappings(text, targetNet) {
      const src = String(text || "");
      if (!src || !targetNet) return { text: src, changed: 0 };
      let changed = 0;
      const out = src.replace(/(^|[^\w@])(@[a-zA-Z0-9._-]+(?:@[a-zA-Z0-9.-]+)?)/g, (full, prefix, mention) => {
        const mapped = findMappedHandle(mention, targetNet);
        if (mapped && mapped.toLowerCase() !== mention.toLowerCase()) {
          changed++;
          return prefix + mapped;
        }
        return full;
      });
      return { text: out, changed };
    }

    function countActiveMappedMentions(text, targets) {
      const src = String(text || "");
      if (!src || !Array.isArray(targets) || !targets.length) return 0;
      const matched = new Set();
      const re = /(^|[^\w@])(@[a-zA-Z0-9._-]+(?:@[a-zA-Z0-9.-]+)?)/g;
      let m;
      while ((m = re.exec(src)) !== null) {
        const mention = m[2];
        for (const net of targets) {
          const mapped = findMappedHandle(mention, net);
          if (mapped && mapped.toLowerCase() !== mention.toLowerCase()) {
            matched.add(mention.toLowerCase());
          }
        }
      }
      return matched.size;
    }

    function normalizeCrossPostText(it) {
      if (!it) return "";
      let txt = (it.text || "").trim();
      if (!txt && it.html) {
        const tmp = document.createElement("div");
        tmp.innerHTML = it.html.replace(/<br\s*\/?>/gi, "\n");
        txt = tmp.textContent || "";
      }
      return txt
        .replace(/^⚠️?\s*\[CW:\s*([^\]]+)\]\s*/i, "$1 ")
        .replace(/🌐/g, " ")
        .replace(/https?:\/\/\S+/gi, " ")
        .replace(/(?:^|\s)(?:www\.)?[a-z0-9-]+(?:\.[a-z]{2,})+\/\S*/gi, " ")
        .replace(/@([a-z0-9_-]+)(?:@[a-z0-9.-]+|\.[a-z0-9.-]+)/gi, "@$1")
        .replace(/\s+\d+\/\d+\s*$/, "")
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .replace(/\s+/g, " ")
        .trim();
    }

    function sameCrossPostAuthor(a, b) {
      if (!a || !b) return false;
      if (a.is_own && b.is_own) return true;
      const cleanName = (s) => String(s || "")
        .replace(/:[a-z0-9_+-]+:/gi, "")
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, "");
      const na = cleanName(a.name);
      const nb = cleanName(b.name);
      if (na.length >= 2 && nb.length >= 2 && na === nb) return true;
      const rootHandle = (it) => String(it.author_handle || it.handle || "")
        .replace(/^@/, "")
        .toLowerCase()
        .split(/[.@]/)[0]
        .replace(/[^a-z0-9_-]/g, "");
      const ha = rootHandle(a);
      const hb = rootHandle(b);
      return ha.length >= 3 && hb.length >= 3 && ha === hb;
    }

    function getExternalUrlForPair(it) {
      if (!it || !Array.isArray(it.media)) return "";
      for (const m of it.media) {
        if (m && m.type === "external" && m.url) {
          return String(m.url).trim().replace(/[?#].*$/, "").replace(/\/+$/, "").toLowerCase();
        }
      }
      return "";
    }

    function isCrossPostPair(a, b) {
      if (!a || !b || a.network === b.network) return false;
      if ((a.network !== "mastodon" && a.network !== "bluesky") || (b.network !== "mastodon" && b.network !== "bluesky")) return false;
      const hasReply = (x) => Boolean(x.is_reply || (x.reply_to && (x.reply_to.name || x.reply_to.text)));
      if (hasReply(a) || hasReply(b)) return false;
      if (Boolean(a.boosted_by) !== Boolean(b.boosted_by)) return false;
      if (a.boosted_by && b.boosted_by) {
        const normB = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
        if (normB(a.boosted_by) !== normB(b.boosted_by)) return false;
      }
      const ta = a.time ? new Date(a.time).getTime() : 0;
      const tb = b.time ? new Date(b.time).getTime() : 0;
      if (!ta || !tb || Math.abs(ta - tb) > 45 * 60 * 1000) return false;
      if (!sameCrossPostAuthor(a, b)) return false;

      const na = normalizeCrossPostText(a);
      const nb = normalizeCrossPostText(b);
      if (na.length >= 6 && nb.length >= 6) {
        if (na === nb) return true;
        const minLen = Math.min(na.length, nb.length);
        if (minLen >= 60 && (na.startsWith(nb.slice(0, 60)) || nb.startsWith(na.slice(0, 60)))) return true;
      }
      if (Math.abs(ta - tb) <= 10 * 60 * 1000) {
        const extA = getExternalUrlForPair(a);
        const extB = getExternalUrlForPair(b);
        if (extA && extB && extA === extB && (!na || !nb || na.slice(0, 20) === nb.slice(0, 20))) return true;
        const imgCountA = (a.media || []).filter(m => m && m.type !== "external").length;
        const imgCountB = (b.media || []).filter(m => m && m.type !== "external").length;
        if (imgCountA > 0 && imgCountA === imgCountB && (!na || !nb || na === nb)) return true;
      }
      return false;
    }

    function groupCrossPosts(list) {
      if (!crosstalkDedupEnabled || !Array.isArray(list) || list.length < 2) return list || [];
      const MAX_WINDOW = 45 * 60 * 1000;
      const MEDIA_WINDOW = 10 * 60 * 1000;
      const cleanName = (s) => String(s || "")
        .replace(/:[a-z0-9_+-]+:/gi, "")
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, "");
      const rootHandle = (it) => String(it.author_handle || it.handle || "")
        .replace(/^@/, "")
        .toLowerCase()
        .split(/[.@]/)[0]
        .replace(/[^a-z0-9_-]/g, "");
      const normBoost = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

      const meta = list.map((it) => {
        if (!it || (it.network !== "mastodon" && it.network !== "bluesky")) return null;
        if (it.is_reply || (it.reply_to && (it.reply_to.name || it.reply_to.text))) return null;
        const ts = it.time ? (Date.parse(it.time) || 0) : 0;
        if (!ts) return null;
        return {
          net: it.network,
          ts,
          hasBoost: Boolean(it.boosted_by),
          boostNorm: it.boosted_by ? normBoost(it.boosted_by) : "",
          isOwn: Boolean(it.is_own),
          nameNorm: cleanName(it.name),
          handleRoot: rootHandle(it),
          textNorm: normalizeCrossPostText(it),
          extUrl: getExternalUrlForPair(it),
          imgCount: Array.isArray(it.media) ? it.media.filter(m => m && m.type !== "external").length : 0,
        };
      });

      const consumed = new Set();
      const out = [];
      for (let i = 0; i < list.length; i++) {
        if (consumed.has(i)) continue;
        const a = list[i];
        const ma = meta[i];
        let matchIdx = -1;
        if (ma) {
          for (let j = i + 1; j < list.length; j++) {
            if (consumed.has(j)) continue;
            const mb = meta[j];
            if (!mb || ma.net === mb.net) continue;
            const dt = Math.abs(ma.ts - mb.ts);
            if (dt > MAX_WINDOW) continue;
            if (ma.hasBoost !== mb.hasBoost) continue;
            if (ma.hasBoost && ma.boostNorm !== mb.boostNorm) continue;
            const sameAuthor = (ma.isOwn && mb.isOwn)
              || (ma.nameNorm.length >= 2 && mb.nameNorm.length >= 2 && ma.nameNorm === mb.nameNorm)
              || (ma.handleRoot.length >= 3 && mb.handleRoot.length >= 3 && ma.handleRoot === mb.handleRoot);
            if (!sameAuthor) continue;

            const na = ma.textNorm, nb = mb.textNorm;
            let matched = false;
            if (na.length >= 6 && nb.length >= 6) {
              if (na === nb) {
                matched = true;
              } else if (Math.min(na.length, nb.length) >= 60 && (na.startsWith(nb.slice(0, 60)) || nb.startsWith(na.slice(0, 60)))) {
                matched = true;
              }
            }
            if (!matched && dt <= MEDIA_WINDOW) {
              if (ma.extUrl && mb.extUrl && ma.extUrl === mb.extUrl && (!na || !nb || na.slice(0, 20) === nb.slice(0, 20))) {
                matched = true;
              } else if (ma.imgCount > 0 && ma.imgCount === mb.imgCount && (!na || !nb || na === nb)) {
                matched = true;
              }
            }
            if (matched) {
              matchIdx = j;
              break;
            }
          }
        }
        if (matchIdx >= 0) {
          consumed.add(matchIdx);
          const b = list[matchIdx];
          const mastoIt = a.network === "mastodon" ? a : b;
          const bskyIt = a.network === "bluesky" ? a : b;
          const mHandle = normalizeHandleToken(mastoIt.author_handle || mastoIt.handle);
          const bHandle = normalizeHandleToken(bskyIt.author_handle || bskyIt.handle);
          if (mHandle && bHandle) {
            crosstalkDiscoveredPairs.set(bHandle + "|" + mHandle, {
              bluesky: bHandle,
              mastodon: mHandle,
              name: mastoIt.name || bskyIt.name || ""
            });
          }
          const groupKey = getPostKey(mastoIt) + "|" + getPostKey(bskyIt);
          const activeNet = crosstalkActiveNet.get(groupKey) || "mastodon";
          const activeIt = activeNet === "bluesky" ? bskyIt : mastoIt;
          out.push({
            ...activeIt,
            _crosstalk: { groupKey, mastodon: mastoIt, bluesky: bskyIt, activeNet }
          });
        } else {
          out.push(a);
        }
      }
      return out;
    }

    function renderPostPoll(it) {
      const box = el("div", "post-poll");
      const draw = () => {
        box.replaceChildren();
        const poll = it.poll;
        if (!poll || !Array.isArray(poll.options)) return;
        const showResults = Boolean(poll.voted || poll.expired);
        const totalVotes = Number(poll.votes_count || 0);
        const ownSet = new Set(Array.isArray(poll.own_votes) ? poll.own_votes : []);
        const selected = new Set();

        const voteBtn = !showResults ? el("button", "post-poll-vote-btn", t("post.poll_vote")) : null;
        if (voteBtn) {
          voteBtn.type = "button";
          voteBtn.disabled = true;
        }

        poll.options.forEach((opt, idx) => {
          const row = el(showResults ? "div" : "label", "post-poll-opt" + (showResults ? " is-result" : "") + (ownSet.has(idx) ? " is-voted" : ""));
          row.onclick = (e) => e.stopPropagation();

          if (showResults) {
            const pct = totalVotes > 0 ? Math.round((Number(opt.votes_count || 0) * 100) / totalVotes) : 0;
            const bar = el("div", "post-poll-bar");
            bar.style.width = pct + "%";
            const lbl = el("span", "post-poll-opt-label", (ownSet.has(idx) ? "✓ " : "") + opt.title);
            const pctEl = el("span", "post-poll-opt-pct", pct + "%");
            row.append(bar, lbl, pctEl);
          } else {
            const inp = document.createElement("input");
            inp.type = poll.multiple ? "checkbox" : "radio";
            inp.name = "poll_" + poll.id + "_" + Math.random().toString(36).slice(2, 7);
            inp.value = String(idx);
            inp.onchange = () => {
              if (!poll.multiple) selected.clear();
              if (inp.checked) selected.add(idx);
              else selected.delete(idx);
              if (voteBtn) voteBtn.disabled = selected.size === 0;
            };
            const lbl = el("span", "post-poll-opt-label");
            lbl.append(inp, el("span", null, opt.title));
            row.append(lbl);
          }
          box.append(row);
        });

        const footer = el("div", "post-poll-footer");
        const votesLabel = totalVotes === 1 ? t("post.poll_votes_one", { n: 1 }) : t("post.poll_votes_many", { n: totalVotes });
        const stateLabel = poll.expired ? t("post.poll_closed") : t("post.poll_open");
        footer.append(el("span", null, `${votesLabel} · ${stateLabel}`));

        if (voteBtn) {
          voteBtn.onclick = async (e) => {
            e.stopPropagation();
            if (!selected.size) return;
            voteBtn.disabled = true;
            try {
              const res = await api("/api/poll/vote", {
                network: it.network,
                poll_id: poll.id,
                choices: Array.from(selected).sort((a, b) => a - b)
              });
              if (res && res.ok && res.poll) {
                it.poll = res.poll;
                draw();
              } else {
                voteBtn.disabled = false;
              }
            } catch (_) {
              voteBtn.disabled = false;
            }
          };
          footer.append(voteBtn);
        }
        box.append(footer);
      };
      draw();
      return box;
    }

