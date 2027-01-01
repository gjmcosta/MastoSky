    function postCard(it, o = {}) {
      const postKey = getPostKey(it);
      const isReplyTarget = Boolean(reply && getPostKey(reply) === postKey);
      const isThreadTarget = Boolean(threadIt && getPostKey(threadIt) === postKey);
      const p = el("article", "post " + it.network + (o.focus ? " focus" : "") + (isReplyTarget ? " is-reply-target" : "") + (isThreadTarget ? " is-thread-active" : ""));
      if (postKey) p.dataset.postKey = postKey;
      if (it.time) p.dataset.postTime = it.time;
      if (it.boosted_by) p.append(el("div", "boost", t("post.shared_by", { name: it.boosted_by })));
      const head = el("div", "head");
      const onProfile = (e) => {
        e.stopPropagation();
        openUserProfile(it.network, it.author_id || it.author_handle || it.handle);
      };
      if (it.avatar) {
        const i = el("img", "author-link");
        i.src = su(it.avatar) || "";
        i.alt = "";
        i.loading = "lazy";
        i.decoding = "async";
        i.title = t("post.view_profile", { name: it.name || it.handle });
        i.onclick = onProfile;
        head.append(i);
      } else {
        head.append(el("div", "ph"));
      }
      const who = el("div", "who");
      const bItName = el("b", "author-link");
      if (it.name_html) bItName.innerHTML = it.name_html;
      else bItName.textContent = it.name;
      bItName.title = t("post.view_profile", { name: it.name || it.handle });
      bItName.onclick = onProfile;
      if (it.is_own) {
        const star = el("span", "star-badge");
        star.title = t("profile.your_account");
        star.style.marginLeft = "5px";
        bItName.append(star);
      }
      who.append(bItName, el("span", null, it.handle));
      if (it.network === "mastodon" && (it.visibility === "private" || it.visibility === "direct")) {
        const visBadge = el("span", "post-vis-lock");
        const visIcoId = it.visibility === "direct" ? "#i-vis-direct" : "#i-vis-private";
        visBadge.innerHTML = `<svg class="ico"><use href="${visIcoId}" /></svg>`;
        visBadge.title = it.visibility === "direct" ? t("post.vis_direct") : t("post.vis_private");
        who.lastChild.append(visBadge);
      }
      const when = el("a", "when", ago(it.time));
      when.href = su(it.url) || "#"; when.target = "_blank"; when.rel = "opener";
      when.title = fullDateStr(it.time);
      let netEl;
      if (it._crosstalk && !o.focus) {
        const ct = it._crosstalk;
        const sw = el("div", "crosstalk-switch");
        sw.setAttribute("role", "group");
        ["mastodon", "bluesky"].forEach(net => {
          const isActive = ct.activeNet === net;
          const btn = el("button", "crosstalk-btn net-" + net + (isActive ? " active" : ""));
          btn.type = "button";
          btn.innerHTML = LOGO[net];
          btn.setAttribute("aria-pressed", isActive ? "true" : "false");
          btn.title = isActive
            ? t("post.crosstalk_active", { net: LABEL[net] })
            : t("post.crosstalk_switch_to", { net: LABEL[net] });
          btn.setAttribute("aria-label", btn.title);
          btn.onclick = (e) => {
            e.stopPropagation();
            if (ct.activeNet === net) return;
            if (ct[ct.activeNet]) {
              Object.assign(ct[ct.activeNet], {
                liked: it.liked,
                likes: it.likes,
                boosted: it.boosted,
                boosts: it.boosts,
                ref: it.ref
              });
            }
            crosstalkActiveNet.set(ct.groupKey, net);
            const nextBase = net === "bluesky" ? ct.bluesky : ct.mastodon;
            const nextItem = {
              ...nextBase,
              _crosstalk: { ...ct, activeNet: net }
            };
            const wasFocused = p.classList.contains("is-keyboard-focused");
            const nextCard = postCard(nextItem, o);
            p.replaceWith(nextCard);
            if (wasFocused) setKeyboardFocusedPost(nextCard, false);
          };
          sw.append(btn);
        });
        netEl = sw;
      } else {
        netEl = netBadge(it.network);
      }
      head.append(who, netEl, when);
      if (it.edited) {
        const edTag = el("span", "post-edited-tag", t("actions.edited_label"));
        if (it.edited_at) edTag.title = fullDateStr(it.edited_at);
        head.append(edTag);
      }
      const body = el("div", "body");
      body.innerHTML = it.html; // já limpo no servidor
      const cwText = (it.cw || "").trim();
      if (cwText && body.firstElementChild && body.firstElementChild.tagName === "STRONG" && body.firstElementChild.nextSibling && body.firstElementChild.nextSibling.nodeName === "BR") {
        const brNode = body.firstElementChild.nextSibling;
        body.firstElementChild.remove();
        brNode.remove();
      }
      body.addEventListener("click", (e) => handlePostHtmlClicks(e, it.network));
      p.append(head);

      const mutedMatch = (!o.focus && muteMode !== "hide") ? getMutedMatch(it) : null;
      const contentTarget = createMutedContentWrapper(p, mutedMatch);

      if (it.reply_to && !o.focus) {
        const r = el("button", "replyto"), rt = it.reply_to;
        r.title = t("actions.view_thread");
        r.append(el("b", null, "↩ " + t("composer.replying_to", { name: rt.name || "...", net: LABEL[it.network] })));
        if (rt.text) r.append(el("span", "pv", rt.text));
        r.onclick = () => openThread(it);
        contentTarget.append(r);
      }

      const m = renderMedia(it.media);
      const qEl = it.quote ? renderQuote(it.quote) : null;
      const pollEl = it.poll ? renderPostPoll(it) : null;

      if (cwText) {
        const cwBanner = el("div", "cw-banner");
        const cwLbl = el("span", "cw-label");
        cwLbl.innerHTML = '<svg class="ico"><use href="#i-cw" /></svg>';
        cwLbl.append(el("span", null, cwText));
        const cwBtn = el("button", "cw-toggle-btn", t("post.cw_show"));
        cwBtn.type = "button";
        cwBtn.setAttribute("aria-expanded", "false");
        const cwContent = el("div", "cw-content");
        cwContent.hidden = true;
        cwContent.append(body);
        if (m) cwContent.append(m);
        if (qEl) cwContent.append(qEl);
        if (pollEl) cwContent.append(pollEl);
        cwBtn.onclick = (e) => {
          e.stopPropagation();
          const willShow = cwContent.hidden;
          cwContent.hidden = !willShow;
          cwBtn.textContent = willShow ? t("post.cw_hide") : t("post.cw_show");
          cwBtn.setAttribute("aria-expanded", String(willShow));
        };
        cwBanner.append(cwLbl, cwBtn);
        contentTarget.append(cwBanner, cwContent);
      } else {
        contentTarget.append(body);
        if (m) contentTarget.append(m);
        if (qEl) contentTarget.append(qEl);
        if (pollEl) contentTarget.append(pollEl);
      }
      const acts = el("div", "acts");
      const bR = el("button", "act-btn act-reply" + (isReplyTarget ? " active" : ""));
      if (postKey) bR.dataset.replyKey = postKey;
      bR.title = t("actions.reply");
      bR.setAttribute("aria-label", t("actions.reply"));
      bR.innerHTML = ICONS.reply + (it.replies ? '<span>' + Number(it.replies) + '</span>' : '');
      bR.onclick = () => startReply(it);

      const bB = el("button", "act-btn act-boost" + (it.boosted ? " on" : ""));
      bB.title = t("actions.share");
      bB.setAttribute("aria-label", bB.title);
      bB.innerHTML = ICONS.boost + (it.boosts ? '<span>' + Number(it.boosts) + '</span>' : '');
      bB.onclick = (e) => {
        e.stopPropagation();
        openBoostMenu(it, bB);
      };

      const bL = el("button", "act-btn act-like" + (it.liked ? " on" : ""));
      bL.title = it.liked ? t("actions.liked") : t("actions.like");
      bL.setAttribute("aria-label", bL.title);
      bL.innerHTML = ICONS.like + (it.likes ? '<span>' + Number(it.likes) + '</span>' : '');
      bL.onclick = () => act(it, "like", bL);

      const isSaved = isPostSaved(it);
      const bS = el("button", "act-btn act-save" + (isSaved ? " on" : ""));
      bS.dataset.postKey = postKey;
      bS.title = isSaved ? t("actions.saved_rm") : t("actions.save");
      bS.setAttribute("aria-label", bS.title);
      renderSaveButtonContent(bS, postKey, isSaved);
      bS.onclick = (e) => {
        e.stopPropagation();
        toggleSavePost(it, bS);
      };

      acts.append(bR, bB, bL, bS);

      const bMore = buildPostMoreButton(it, p, body, acts, { allowOwnActions: true });
      if (bMore) acts.append(bMore);

      p.append(acts);

      if (!o.focus) {
        p.classList.add("clickable-post");
        p.onclick = (e) => {
          if (e.target.closest("a, button, input, textarea, select, video, .media, .author-link, .quote-box")) return;
          if (shouldSuppressPostCardClick(p)) return;
          const sel = window.getSelection ? window.getSelection().toString() : "";
          if (sel && sel.trim().length > 0) return;
          openThread(it, false, p);
        };
      }
      return p;
    }

    let timelineCursors = {}, exploreCursors = {}, notifsCursors = {};

    function dedupSort(existing, incoming, sortDesc = true) {
      const seen = new Set();
      const all = [];
      const list = sortDesc ? (incoming || []).concat(existing || []) : (existing || []).concat(incoming || []);
      for (const it of list) {
        const refId = it.ref ? (it.ref.uri || it.ref.id || "") : "";
        const key = it.kind
          ? ("notif:" + it.network + ":" + getNotifKey(it))
          : (it.url || (it.network + ":" + refId + ":" + (it.time || "")));
        if (!seen.has(key)) {
          seen.add(key);
          all.push(it);
        }
      }
      if (sortDesc) {
        const decorated = all.map((it) => ({ it, ts: it.time ? (Date.parse(it.time) || 0) : 0 }));
        decorated.sort((a, b) => b.ts - a.ts);
        return decorated.map((d) => d.it);
      }
      return all;
    }

    function renderLoadMore(container, cursors, onLoadMore) {
      const hasMore = cursors && (cursors.bluesky || cursors.mastodon);
      if (!hasMore) return;
      const wrap = el("div", "more-wrap");
      wrap.style.textAlign = "center";
      wrap.style.padding = "20px 0";
      const btn = el("button", "ghost", t("actions.load_more"));
      btn.onclick = async () => {
        btn.disabled = true;
        btn.textContent = t("actions.loading");
        try {
          await onLoadMore();
        } finally {
          btn.disabled = false;
          btn.textContent = t("actions.load_more");
        }
      };
      wrap.append(btn);
      container.append(wrap);
    }

    function getColScrollContainer(colId) {
      if (viewMode === "single") return window;
      const capCol = colId.charAt(0).toUpperCase() + colId.slice(1);
      return $("col" + capCol + "Body") || window;
    }

    function captureScrollAnchor(colId, feedEl) {
      if (!feedEl) return null;
      const sc = getColScrollContainer(colId);
      const isWin = sc === window;
      const scrollTop = isWin ? window.scrollY : sc.scrollTop;
      if (scrollTop < 30) {
        return { atTop: true };
      }

      const posts = feedEl.querySelectorAll(".post");
      if (!posts.length) return null;

      const containerTop = isWin ? 0 : sc.getBoundingClientRect().top;
      const headerOffset = isWin ? 110 : 0;

      for (const p of posts) {
        const rect = p.getBoundingClientRect();
        const topRel = rect.top - containerTop - headerOffset;
        if (rect.bottom - containerTop - headerOffset > 5) {
          return {
            atTop: false,
            key: p.dataset.notifKey || p.dataset.postKey || null,
            offset: topRel,
            fallbackScroll: scrollTop
          };
        }
      }
      return { atTop: false, fallbackScroll: scrollTop };
    }

    function restoreScrollAnchor(colId, feedEl, anchor) {
      if (!anchor || !feedEl) return;
      const sc = getColScrollContainer(colId);
      const isWin = sc === window;

      if (anchor.atTop) {
        if (isWin) window.scrollTo(0, 0);
        else sc.scrollTop = 0;
        return;
      }

      if (anchor.key) {
        const safeKey = (typeof CSS !== "undefined" && CSS.escape)
          ? CSS.escape(anchor.key)
          : String(anchor.key).replace(/"/g, '\\"');
        const target = feedEl.querySelector(`[data-notif-key="${safeKey}"], [data-post-key="${safeKey}"]`);
        if (target) {
          const containerTop = isWin ? 0 : sc.getBoundingClientRect().top;
          const headerOffset = isWin ? 110 : 0;
          const currentTop = target.getBoundingClientRect().top - containerTop - headerOffset;
          const delta = currentTop - anchor.offset;
          if (Math.abs(delta) > 1) {
            const currentScroll = isWin ? window.scrollY : sc.scrollTop;
            const nextScroll = Math.max(0, currentScroll + delta);
            if (isWin) {
              window.scrollTo(0, nextScroll);
            } else {
              sc.scrollTop = nextScroll;
            }
          }
          return;
        }
      }

      if (typeof anchor.fallbackScroll === "number") {
        if (isWin) window.scrollTo(0, Math.max(0, anchor.fallbackScroll));
        else sc.scrollTop = Math.max(0, anchor.fallbackScroll);
      }
    }

    function scrollColToTop(colId) {
      const capCol = colId.charAt(0).toUpperCase() + colId.slice(1);
      const bodyEl = $("col" + capCol + "Body");
      const pill = $(colId + "NewPostsPill");

      // Animação suave para o topo
      if (viewMode === "deck" && bodyEl) {
        try {
          bodyEl.scrollTo({ top: 0, behavior: "smooth" });
        } catch (_) {
          bodyEl.scrollTop = 0;
        }
      } else {
        try {
          window.scrollTo({ top: 0, behavior: "smooth" });
        } catch (_) {
          window.scrollTo(0, 0);
          document.documentElement.scrollTop = 0;
          document.body.scrollTop = 0;
        }
      }

      // Desvanece a pílula suavemente sem abortar o layout/scroll
      if (pill) {
        pill.style.opacity = "0";
        pill.style.pointerEvents = "none";
        setTimeout(() => {
          pill.hidden = true;
          pill.style.opacity = "";
          pill.style.pointerEvents = "";
        }, 300);
      }

      // Garantia de reposicionamento no topo após a transição
      setTimeout(() => {
        if (viewMode === "deck" && bodyEl && bodyEl.scrollTop > 5) {
          bodyEl.scrollTop = 0;
        } else if (viewMode === "single" && (window.scrollY > 5 || document.documentElement.scrollTop > 5)) {
          window.scrollTo(0, 0);
          document.documentElement.scrollTop = 0;
        }
      }, 400);
    }

    let timelineFilterNet = localStorage.getItem("mastosky_tl_filter_net") || "all";
    if (!["all", "bluesky", "mastodon"].includes(timelineFilterNet)) timelineFilterNet = "all";
    let timelineHideBoosts = localStorage.getItem("mastosky_tl_hide_boosts") === "true";

    function syncTimelineFilterUI() {
      document.querySelectorAll("[data-tl-net]").forEach(btn => {
        btn.classList.toggle("active", btn.getAttribute("data-tl-net") === timelineFilterNet);
      });
      const hb = $("tlHideBoostsBtn");
      if (hb) hb.classList.toggle("active", timelineHideBoosts);
    }

    function getFilteredTimelineItems() {
      let list = muteMode === "hide" ? items.filter(it => !getMutedMatch(it)) : items;
      if (timelineHideBoosts) {
        list = list.filter(it => !it.boosted_by);
      }
      if (timelineFilterNet !== "all") {
        list = list.filter(it => it.network === timelineFilterNet);
      }
      return list;
    }

    function groupBoostClusters(list) {
      if (!boostClusterEnabled || timelineHideBoosts || !Array.isArray(list) || list.length < 2) {
        return (list || []).map(it => ({ type: "single", item: it }));
      }
      const out = [];
      let i = 0;
      while (i < list.length) {
        const cur = list[i];
        if (!cur || !cur.boosted_by) {
          out.push({ type: "single", item: cur });
          i++;
          continue;
        }
        const boosterKey = cur.boosted_by.trim().toLowerCase();
        const run = [cur];
        let j = i + 1;
        while (j < list.length && list[j] && list[j].boosted_by && list[j].boosted_by.trim().toLowerCase() === boosterKey) {
          run.push(list[j]);
          j++;
        }
        if (run.length >= 2) {
          const firstKey = cur.url || cur.uri || cur.id || String(i);
          out.push({
            type: "cluster",
            key: boosterKey + "|" + firstKey,
            booster: cur.boosted_by,
            items: run
          });
        } else {
          out.push({ type: "single", item: cur });
        }
        i = j;
      }
      return out;
    }

    function renderBoostCluster(cluster) {
      const wrap = el("div", "boost-cluster");
      const first = cluster.items[0];
      const rest = cluster.items.slice(1);
      wrap.append(postCard(first));

      const restWrap = el("div", "boost-cluster-rest");
      let isOpen = expandedBoostClusters.has(cluster.key);
      restWrap.hidden = !isOpen;
      if (isOpen) {
        for (const it of rest) restWrap.append(postCard(it));
      }

      const toggleBtn = el("button", "boost-cluster-toggle");
      toggleBtn.type = "button";
      const updateToggle = () => {
        const label = isOpen
          ? t("feed.boost_cluster_less", { name: cluster.booster })
          : (rest.length === 1
            ? t("feed.boost_cluster_more_one", { name: cluster.booster })
            : t("feed.boost_cluster_more", { n: rest.length, name: cluster.booster }));
        toggleBtn.innerHTML =
          `<span class="boost-cluster-toggle-left"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-repost"/></svg><span></span></span>` +
          `<span>${isOpen ? "▴" : "▾"}</span>`;
        toggleBtn.querySelector(".boost-cluster-toggle-left span").textContent = label;
        toggleBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
      };
      updateToggle();
      toggleBtn.onclick = () => {
        isOpen = !isOpen;
        if (isOpen) {
          expandedBoostClusters.add(cluster.key);
          if (!restWrap.childElementCount) {
            for (const it of rest) restWrap.append(postCard(it));
          }
        } else {
          expandedBoostClusters.delete(cluster.key);
        }
        restWrap.hidden = !isOpen;
        updateToggle();
      };

      wrap.append(toggleBtn, restWrap);
      return wrap;
    }

    function render() {
      _deferredTimelineRender = false;
      syncTimelineFilterUI();
      const feed = $("feed");
      cleanupFeedMedia(feed);
      const frag = document.createDocumentFragment();
      const filtered = getFilteredTimelineItems();
      const visible = timelineFilterNet === "all" ? groupCrossPosts(filtered) : filtered;
      if (!visible.length) {
        const emptyMsg = items.length ? t("feed.empty_filtered") : t("feed.empty_timeline");
        frag.append(el("div", "empty", emptyMsg));
      }
      for (const entry of groupBoostClusters(visible)) {
        frag.append(entry.type === "cluster" ? renderBoostCluster(entry) : postCard(entry.item));
      }
      feed.replaceChildren(frag);
      renderLoadMore(feed, timelineCursors, loadMoreTimeline);
      updateResumeReadingBanner();
    }

    document.querySelectorAll("[data-tl-net]").forEach(btn => {
      btn.onclick = () => {
        timelineFilterNet = btn.getAttribute("data-tl-net") || "all";
        try { localStorage.setItem("mastosky_tl_filter_net", timelineFilterNet); } catch (_) { }
        render();
      };
    });
    if ($("tlHideBoostsBtn")) {
      $("tlHideBoostsBtn").onclick = () => {
        timelineHideBoosts = !timelineHideBoosts;
        try { localStorage.setItem("mastosky_tl_hide_boosts", timelineHideBoosts ? "true" : "false"); } catch (_) { }
        render();
      };
    }

    let catchUpHours = 12;
    let catchUpRankedCache = [];

    function getCatchUpRankedPosts(hours) {
      const cutoffMs = Date.now() - (hours * 3600 * 1000);
      const base = getFilteredTimelineItems().filter(it => {
        const ts = Date.parse(it.time || "");
        return !Number.isNaN(ts) && ts >= cutoffMs;
      });
      const deduped = timelineFilterNet === "all" ? groupCrossPosts(base) : base;
      const scored = deduped.map(it => {
        const score = (Number(it.likes) || 0) + (Number(it.boosts) || 0) * 1.5 + (Number(it.replies) || 0) * 2;
        return { it, score, ts: Date.parse(it.time || "") || 0 };
      });
      scored.sort((a, b) => (b.score - a.score) || (b.ts - a.ts));
      return { totalInWindow: deduped.length, top: scored.slice(0, 20).map(x => x.it) };
    }

    function renderCatchUpFeed() {
      const feedEl = $("catchUpFeed");
      const metaEl = $("catchUpMeta");
      if (!feedEl) return;
      document.querySelectorAll("[data-cu-hours]").forEach(b => {
        b.classList.toggle("active", Number(b.getAttribute("data-cu-hours")) === catchUpHours);
      });
      const { totalInWindow, top } = getCatchUpRankedPosts(catchUpHours);
      catchUpRankedCache = top;
      if (metaEl) {
        metaEl.textContent = t("catchup.meta", { total: totalInWindow, hours: catchUpHours, shown: top.length });
      }
      pauseVideosIn(feedEl);
      cleanupFeedMedia(feedEl);
      feedEl.replaceChildren();
      if (!top.length) {
        feedEl.append(el("div", "empty", t("catchup.empty", { hours: catchUpHours })));
        return;
      }
      top.forEach(it => feedEl.append(postCard(it)));
    }

    function openCatchUpModal() {
      const overlay = $("catchUpOverlay");
      if (!overlay) return;
      rememberModalFocus();
      const aiBox = $("catchUpAiBox");
      if (aiBox) { aiBox.hidden = true; aiBox.textContent = ""; }
      overlay.hidden = false;
      document.body.style.overflow = "hidden";
      renderCatchUpFeed();
    }

    function closeCatchUpModal() {
      const overlay = $("catchUpOverlay");
      if (!overlay) return;
      pauseVideosIn(overlay);
      cleanupFeedMedia($("catchUpFeed"));
      overlay.hidden = true;
      restoreModalFocus();
    }

    async function generateCatchUpAiSummary() {
      const aiBox = $("catchUpAiBox");
      const btn = $("catchUpAiBtn");
      if (!aiBox || !btn) return;
      if (!aiConfig || !aiConfig.provider || aiConfig.provider === "none") {
        aiBox.hidden = false;
        aiBox.textContent = t("catchup.ai_not_configured");
        return;
      }
      if (!catchUpRankedCache.length) return;
      btn.disabled = true;
      aiBox.hidden = false;
      aiBox.textContent = t("catchup.ai_loading");
      try {
        const payloadPosts = catchUpRankedCache.map(it => ({
          author: it.name || it.handle,
          handle: it.handle,
          network: it.network,
          text: (it.text || "").trim()
        }));
        const res = await api("/api/catchup_summary", {
          posts: payloadPosts,
          hours: catchUpHours,
          lang: currentLang
        });
        if (res && res.ok && res.summary) {
          aiBox.textContent = res.summary;
        } else {
          aiBox.textContent = (res && res.error) || "Erro ao gerar resumo.";
        }
      } catch (err) {
        aiBox.textContent = err.message || "Erro ao gerar resumo.";
      } finally {
        btn.disabled = false;
      }
    }

    if ($("catchUpBtn")) $("catchUpBtn").onclick = openCatchUpModal;
    if ($("closeCatchUp")) $("closeCatchUp").onclick = closeCatchUpModal;
    if ($("catchUpOverlay")) {
      $("catchUpOverlay").onclick = (e) => {
        if (e.target === $("catchUpOverlay")) closeCatchUpModal();
      };
    }
    document.querySelectorAll("[data-cu-hours]").forEach(btn => {
      btn.onclick = () => {
        catchUpHours = Number(btn.getAttribute("data-cu-hours")) || 12;
        const aiBox = $("catchUpAiBox");
        if (aiBox) { aiBox.hidden = true; aiBox.textContent = ""; }
        renderCatchUpFeed();
      };
    });
    if ($("catchUpAiBtn")) $("catchUpAiBtn").onclick = generateCatchUpAiSummary;

    // --- MODO DE LEITURA LIMPA (READER VIEW) ---
    let readerFontSize = Number(localStorage.getItem("mastosky_reader_font") || 16);
    if (!Number.isFinite(readerFontSize) || readerFontSize < 13 || readerFontSize > 24) readerFontSize = 16;
    const _readerClientCache = new Map();

    function applyReaderFontSize() {
      const box = $("readerContent");
      if (box) box.style.setProperty("--reader-font", readerFontSize + "px");
      try { localStorage.setItem("mastosky_reader_font", String(readerFontSize)); } catch (_) { }
    }

    function closeReaderModal() {
      const overlay = $("readerOverlay");
      if (overlay) overlay.hidden = true;
      restoreModalFocus();
    }

    function renderReaderArticleData(data, fallbackCard = null) {
      const titleEl = $("readerArticleTitle");
      const siteEl = $("readerSiteLabel");
      const metaEl = $("readerMeta");
      const heroEl = $("readerHeroImg");
      const contentEl = $("readerContent");
      const statusEl = $("readerStatus");
      if (!contentEl) return;

      if (statusEl) statusEl.textContent = "";
      if (siteEl) siteEl.textContent = data.site_name || data.domain || t("reader.title");
      if (titleEl) titleEl.textContent = data.title || (fallbackCard && fallbackCard.title) || data.domain || "";

      if (metaEl) {
        const parts = [];
        if (data.author) parts.push(data.author);
        if (data.domain) parts.push(data.domain);
        if (data.reading_minutes) parts.push(t("reader.read_time", { min: data.reading_minutes }));
        metaEl.textContent = parts.join(" · ");
      }

      const heroSrc = data.image || (fallbackCard && fallbackCard.thumb) || "";
      if (heroEl) {
        if (heroSrc) {
          heroEl.src = "/api/proxy_image?url=" + encodeURIComponent(heroSrc);
          heroEl.hidden = false;
          heroEl.onerror = () => { heroEl.hidden = true; };
        } else {
          heroEl.hidden = true;
        }
      }

      contentEl.replaceChildren();
      const blocks = Array.isArray(data.blocks) ? data.blocks : [];
      if (!blocks.length) {
        contentEl.append(el("p", null, t("reader.empty")));
        return;
      }

      let ulEl = null;
      blocks.forEach(b => {
        if (!b || !b.text) return;
        if (b.tag === "li") {
          if (!ulEl) {
            ulEl = document.createElement("ul");
            contentEl.append(ulEl);
          }
          ulEl.append(el("li", null, b.text));
          return;
        }
        ulEl = null;
        const tag = (b.tag === "h2" || b.tag === "blockquote" || b.tag === "pre") ? b.tag : "p";
        contentEl.append(el(tag, null, b.text));
      });
    }

    async function openArticleReader(url, cardMeta = null) {
      const overlay = $("readerOverlay");
      const safeU = su(url);
      if (!overlay || !safeU) return;
      rememberModalFocus();
      applyReaderFontSize();

      if ($("readerOpenOrigLink")) $("readerOpenOrigLink").href = safeU;
      if ($("readerArticleTitle")) $("readerArticleTitle").textContent = (cardMeta && cardMeta.title) || "";
      if ($("readerSiteLabel")) $("readerSiteLabel").textContent = t("reader.title");
      if ($("readerMeta")) $("readerMeta").textContent = "";
      if ($("readerHeroImg")) $("readerHeroImg").hidden = true;
      if ($("readerContent")) $("readerContent").replaceChildren();
      if ($("readerStatus")) {
        $("readerStatus").className = "msg";
        $("readerStatus").textContent = t("reader.loading");
      }
      if ($("readerScrollBody")) $("readerScrollBody").scrollTop = 0;

      overlay.hidden = false;
      document.body.style.overflow = "hidden";

      if (_readerClientCache.has(safeU)) {
        renderReaderArticleData(_readerClientCache.get(safeU), cardMeta);
        return;
      }

      try {
        const res = await api("/api/reader?url=" + encodeURIComponent(safeU));
        if (res && res.ok) {
          _readerClientCache.set(safeU, res);
          renderReaderArticleData(res, cardMeta);
        } else {
          if ($("readerStatus")) {
            $("readerStatus").className = "msg err";
            $("readerStatus").textContent = (res && res.error) || t("reader.empty");
          }
          if (cardMeta && cardMeta.desc && $("readerContent")) {
            $("readerContent").replaceChildren(el("p", null, cardMeta.desc));
          }
        }
      } catch (err) {
        if ($("readerStatus")) {
          $("readerStatus").className = "msg err";
          $("readerStatus").textContent = err.message || t("reader.empty");
        }
        if (cardMeta && cardMeta.desc && $("readerContent")) {
          $("readerContent").replaceChildren(el("p", null, cardMeta.desc));
        }
      }
    }

    if ($("closeReader")) $("closeReader").onclick = closeReaderModal;
    if ($("readerOverlay")) {
      $("readerOverlay").onclick = (e) => {
        if (e.target === $("readerOverlay")) closeReaderModal();
      };
    }
    if ($("readerFontDecBtn")) {
      $("readerFontDecBtn").onclick = () => {
        readerFontSize = Math.max(13, readerFontSize - 1);
        applyReaderFontSize();
      };
    }
    if ($("readerFontIncBtn")) {
      $("readerFontIncBtn").onclick = () => {
        readerFontSize = Math.min(24, readerFontSize + 1);
        applyReaderFontSize();
      };
    }

    async function loadMoreTimeline() {
      const q = new URLSearchParams();
      if (timelineCursors.bluesky) q.set("cursor_bluesky", timelineCursors.bluesky);
      if (timelineCursors.mastodon) q.set("cursor_mastodon", timelineCursors.mastodon);
      const d = await api("/api/timeline?" + q.toString());
      timelineCursors = d.cursors || {};
      items = dedupSort(items, d.items || []);
      render();
    }

    let _deferredTimelineRender = false;

    function isFeedVideoPlaying(feedEl) {
      if (!feedEl) return false;
      return Array.from(feedEl.querySelectorAll("video")).some(v => !v.paused && !v.ended && !v.loop);
    }

    function renderFeedErrorBanner(msg, onRetry) {
      const b = el("div", "banner");
      b.style.display = "flex";
      b.style.alignItems = "center";
      b.style.justifyContent = "space-between";
      b.style.gap = "8px";
      b.append(el("span", null, msg));
      if (typeof onRetry === "function") {
        const retryBtn = el("button", "ghost-sm", t("cross_post.retry"));
        retryBtn.type = "button";
        retryBtn.onclick = () => onRetry();
        b.append(retryBtn);
      }
      return b;
    }

    let _timelineLoading = false;
    async function load() {
      if (_timelineLoading) return;
      _timelineLoading = true;
      const feedInit = $("feed");
      if (feedInit && !items.length && !feedInit.children.length) {
        feedInit.replaceChildren(el("div", "empty", t("search.searching")));
      }
      try {
        const d = await api("/api/timeline");
        if (!d || d.error) throw new Error(d?.error || t("feed.error_server"));
        const newItems = d.items || [];
        networks = d.networks || [];
        timelineCursors = d.cursors || {};
        if (!networks || networks.length === 0) {
          openSetup(true);
          return;
        }
        const errList = Object.entries(d.errors || {}).map(([n, e]) => el("div", "banner", (LABEL[n] || n) + ": " + e));
        $("errors").replaceChildren(...errList);
        buildTargets();

        let newlyArrivedCount = 0;
        if (items.length && newItems.length) {
          const oldTopKey = getPostKey(items[0]);
          const idx = newItems.findIndex(it => getPostKey(it) === oldTopKey);
          if (idx > 0) newlyArrivedCount = idx;
          else if (idx === -1) newlyArrivedCount = newItems.length;
        }

        const feedEl = $("feed");
        const hadItems = items.length > 0 && feedEl && feedEl.querySelector(".post");
        const videoPlaying = isFeedVideoPlaying(feedEl);
        const anchor = captureScrollAnchor("timeline", feedEl);

        items = dedupSort(items, newItems);
        if (anchor && anchor.atTop && items.length > 400) {
          items = items.slice(0, 400);
        }
        const shouldDefer = videoPlaying || (hadItems && anchor && !anchor.atTop);
        if (shouldDefer) {
          _deferredTimelineRender = true;
        } else {
          _deferredTimelineRender = false;
          render();
          restoreScrollAnchor("timeline", feedEl, anchor);
        }

        const pill = $("timelineNewPostsPill");
        if (pill) {
          if (newlyArrivedCount > 0 && (videoPlaying || (anchor && !anchor.atTop))) {
            pill.hidden = false;
            pill.textContent = newlyArrivedCount === 1 ? t("feed.new_posts_pill_one") : t("feed.new_posts_pill_many", { n: newlyArrivedCount });
            pill.onclick = () => {
              if (_deferredTimelineRender) {
                _deferredTimelineRender = false;
                render();
              }
              scrollColToTop("timeline");
            };
          } else if (anchor && anchor.atTop) {
            pill.hidden = true;
          }
        }

        update();
      } catch (e) {
        console.error("load() error:", e);
        const msg = (e && e.message && e.message !== "Failed to fetch") ? e.message : t("feed.error_server");
        $("errors").replaceChildren(renderFeedErrorBanner(msg, load));
      } finally {
        _timelineLoading = false;
      }
    }

    let availableLists = [];
    let activeListKey = localStorage.getItem("mastosky_active_list") || "";
    let listsItems = [];
    let listsCursors = {};
    let exploreSourceKey = "";

    function parseListKey(key) {
      const idx = String(key || "").indexOf("::");
      if (idx <= 0) return null;
      return { network: key.slice(0, idx), id: key.slice(idx + 2) };
    }

    function populateListSelects() {
      const expSel = $("exploreSourceSelect");
      const deckSel = $("deckListSelect");
      const buildOptions = (sel, includeTrending) => {
        if (!sel) return;
        sel.replaceChildren();
        if (includeTrending) {
          const opt = document.createElement("option");
          opt.value = "";
          opt.textContent = t("lists.explore_trending");
          sel.append(opt);
        } else if (!availableLists.length) {
          const opt = document.createElement("option");
          opt.value = "";
          opt.textContent = t("lists.select_ph");
          sel.append(opt);
        }
        const bskyFeeds = availableLists.filter(x => x.network === "bluesky");
        const mastoLists = availableLists.filter(x => x.network === "mastodon");
        if (bskyFeeds.length) {
          const grp = document.createElement("optgroup");
          grp.label = "Bluesky Feeds";
          bskyFeeds.forEach(item => {
            const o = document.createElement("option");
            o.value = item.network + "::" + item.id;
            o.textContent = (item.pinned ? "📌 " : "") + item.name;
            grp.append(o);
          });
          sel.append(grp);
        }
        if (mastoLists.length) {
          const grp = document.createElement("optgroup");
          grp.label = "Mastodon Listas";
          mastoLists.forEach(item => {
            const o = document.createElement("option");
            o.value = item.network + "::" + item.id;
            o.textContent = item.name;
            grp.append(o);
          });
          sel.append(grp);
        }
      };
      buildOptions(expSel, true);
      if (expSel) expSel.value = exploreSourceKey;
      buildOptions(deckSel, false);
      if (deckSel) {
        if (!activeListKey && availableLists.length) {
          activeListKey = availableLists[0].network + "::" + availableLists[0].id;
          localStorage.setItem("mastosky_active_list", activeListKey);
        }
        if (activeListKey) deckSel.value = activeListKey;
      }
    }

    async function loadAvailableLists() {
      try {
        const d = await api("/api/lists");
        availableLists = (d && Array.isArray(d.items)) ? d.items : [];
        populateListSelects();
        const errList = Object.entries((d && d.errors) || {}).map(([n, e]) => el("div", "banner", (LABEL[n] || n) + ": " + e));
        if ($("listsErrors")) $("listsErrors").replaceChildren(...errList);
      } catch (e) {
        console.error("loadAvailableLists() error:", e);
      }
    }

    function renderSelectedListFeed() {
      const feed = $("listsFeed");
      if (!feed) return;
      clearFeedContainer(feed);
      if (!availableLists.length && !listsItems.length) {
        feed.append(el("div", "empty", t("lists.empty_none")));
        return;
      }
      const filtered = muteMode === "hide" ? listsItems.filter(it => !getMutedMatch(it)) : listsItems;
      const visible = groupCrossPosts(filtered);
      if (!visible.length) {
        feed.append(el("div", "empty", t("lists.empty_feed")));
        return;
      }
      for (const it of visible) feed.append(postCard(it));
      renderLoadMore(feed, listsCursors, loadMoreSelectedListFeed);
    }

    async function loadSelectedListFeed(reset = true) {
      const parsed = parseListKey(activeListKey);
      if (!parsed) {
        listsItems = [];
        listsCursors = {};
        renderSelectedListFeed();
        return;
      }
      if (reset && $("listsFeed")) {
        clearFeedContainer($("listsFeed"), el("div", "empty", t("lists.loading")));
      }
      try {
        const q = new URLSearchParams({ network: parsed.network, id: parsed.id });
        const d = await api("/api/list_feed?" + q.toString());
        if (!d || d.error) throw new Error(d?.error || t("feed.error_server"));
        if ($("listsErrors")) $("listsErrors").replaceChildren();
        listsItems = dedupSort([], d.items || [], false);
        listsCursors = d.cursor ? { [parsed.network]: d.cursor } : {};
        renderSelectedListFeed();
      } catch (e) {
        if ($("listsErrors")) $("listsErrors").replaceChildren(el("div", "banner", e.message || t("feed.error_server")));
        if ($("listsFeed")) clearFeedContainer($("listsFeed"));
      }
    }

    async function loadMoreSelectedListFeed() {
      const parsed = parseListKey(activeListKey);
      const cursor = parsed ? listsCursors[parsed.network] : null;
      if (!parsed || !cursor) return;
      const q = new URLSearchParams({ network: parsed.network, id: parsed.id, cursor });
      const d = await api("/api/list_feed?" + q.toString());
      listsCursors = d.cursor ? { [parsed.network]: d.cursor } : {};
      listsItems = dedupSort(listsItems, d.items || [], false);
      renderSelectedListFeed();
    }

    function initListsFeature() {
      const expSel = $("exploreSourceSelect");
      if (expSel) {
        expSel.onchange = () => {
          exploreSourceKey = expSel.value || "";
          exploreItems = [];
          exploreCursors = {};
          loadExplore();
        };
      }
      const deckSel = $("deckListSelect");
      if (deckSel) {
        deckSel.onchange = () => {
          activeListKey = deckSel.value || "";
          localStorage.setItem("mastosky_active_list", activeListKey);
          listsItems = [];
          listsCursors = {};
          loadSelectedListFeed(true);
        };
      }
      populateListSelects();
      loadAvailableLists().then(() => {
        if ((viewMode === "deck" && deckColumns.includes("lists")) || tab === "lists") {
          loadSelectedListFeed(true);
        }
      });
    }

    async function loadMoreExplore() {
      const parsed = parseListKey(exploreSourceKey);
      if (parsed) {
        const cursor = exploreCursors[parsed.network];
        if (!cursor) return;
        const q = new URLSearchParams({ network: parsed.network, id: parsed.id, cursor });
        const d = await api("/api/list_feed?" + q.toString());
        exploreCursors = d.cursor ? { [parsed.network]: d.cursor } : {};
        exploreItems = dedupSort(exploreItems, d.items || [], false);
        renderExplore();
        return;
      }
      const q = new URLSearchParams();
      if (exploreCursors.bluesky) q.set("cursor_bluesky", exploreCursors.bluesky);
      if (exploreCursors.mastodon) q.set("cursor_mastodon", exploreCursors.mastodon);
      const d = await api("/api/explore?" + q.toString());
      exploreCursors = d.cursors || {};
      exploreItems = dedupSort(exploreItems, d.items || [], false);
      renderExplore();
    }

    let _exploreLoading = false;
    async function loadExplore() {
      if (_exploreLoading) return;
      _exploreLoading = true;
      const efeedInit = $("efeed");
      if (efeedInit && !exploreItems.length && !efeedInit.children.length) {
        efeedInit.replaceChildren(el("div", "empty", t("search.searching")));
      }
      try {
        const parsed = parseListKey(exploreSourceKey);
        const url = parsed
          ? "/api/list_feed?" + new URLSearchParams({ network: parsed.network, id: parsed.id }).toString()
          : "/api/explore";
        const d = await api(url);
        if (!d || d.error) throw new Error(d?.error || t("feed.error_server"));
        const newItems = d.items || [];
        exploreCursors = parsed ? (d.cursor ? { [parsed.network]: d.cursor } : {}) : (d.cursors || {});
        const errList = Object.entries(d.errors || {}).map(([n, e]) => el("div", "banner", (LABEL[n] || n) + ": " + e));
        $("eerrors").replaceChildren(...errList);

        let newlyArrivedCount = 0;
        if (exploreItems.length && newItems.length) {
          const oldTopKey = getPostKey(exploreItems[0]);
          const idx = newItems.findIndex(it => getPostKey(it) === oldTopKey);
          if (idx > 0) newlyArrivedCount = idx;
          else if (idx === -1) newlyArrivedCount = newItems.length;
        }

        const feedEl = $("efeed");
        const anchor = captureScrollAnchor("explore", feedEl);

        exploreItems = dedupSort(exploreItems, newItems, false);
        if (anchor && anchor.atTop && exploreItems.length > 400) {
          exploreItems = exploreItems.slice(0, 400);
        }
        renderExplore();

        restoreScrollAnchor("explore", feedEl, anchor);

        const pill = $("exploreNewPostsPill");
        if (pill) {
          if (newlyArrivedCount > 0 && anchor && !anchor.atTop) {
            pill.hidden = false;
            pill.textContent = newlyArrivedCount === 1 ? t("feed.new_posts_pill_one") : t("feed.new_posts_pill_many", { n: newlyArrivedCount });
            pill.onclick = () => scrollColToTop("explore");
          } else if (anchor && anchor.atTop) {
            pill.hidden = true;
          }
        }
      } catch (e) {
        console.error("loadExplore() error:", e);
        const msg = (e && e.message && e.message !== "Failed to fetch") ? e.message : t("feed.error_server");
        $("eerrors").replaceChildren(renderFeedErrorBanner(msg, loadExplore));
      } finally {
        _exploreLoading = false;
      }
    }

    function renderExplore() {
      const feed = $("efeed");
      cleanupFeedMedia(feed);
      feed.replaceChildren();
      const filtered = muteMode === "hide" ? exploreItems.filter(it => !getMutedMatch(it)) : exploreItems;
      const visible = groupCrossPosts(filtered);
      if (!visible.length) feed.append(el("div", "empty", t("feed.empty_explore")));
      for (const it of visible) feed.append(postCard(it));
      renderLoadMore(feed, exploreCursors, loadMoreExplore);
    }

    let currentSearchQuery = "";
    let currentSearchType = "all";
    let currentSearchNet = "all";
    let searchResultsData = null;

    function getRecentSearches() {
      try {
        const raw = JSON.parse(localStorage.getItem("mastosky_recent_searches") || "[]");
        return Array.isArray(raw) ? raw.map(s => String(s || "").trim()).filter(Boolean).slice(0, 8) : [];
      } catch (_) {
        return [];
      }
    }

    function saveRecentSearch(q) {
      const cleanQ = String(q || "").trim();
      if (!cleanQ) return;
      const lower = cleanQ.toLowerCase();
      const next = [cleanQ, ...getRecentSearches().filter(item => item.toLowerCase() !== lower)].slice(0, 8);
      try { localStorage.setItem("mastosky_recent_searches", JSON.stringify(next)); } catch (_) { }
    }

    function removeRecentSearch(q) {
      const lower = String(q || "").trim().toLowerCase();
      const next = getRecentSearches().filter(item => item.toLowerCase() !== lower);
      try { localStorage.setItem("mastosky_recent_searches", JSON.stringify(next)); } catch (_) { }
      if (!currentSearchQuery) renderSearchEmptyState();
    }

    function clearRecentSearches() {
      try { localStorage.removeItem("mastosky_recent_searches"); } catch (_) { }
      if (!currentSearchQuery) renderSearchEmptyState();
    }

    function renderSearchEmptyState() {
      const feed = $("sfeed");
      if (!feed) return;
      clearFeedContainer(feed, el("div", "empty", t("search.empty_start")));
      const recent = getRecentSearches();
      if (!recent.length) return;
      const box = el("div", "search-recent-box");
      const head = el("div", "search-recent-head");
      const title = el("span", null, currentLang === "en" ? "Recent searches" : "Pesquisas recentes");
      const clearBtn = el("button", "search-recent-clear", currentLang === "en" ? "Clear" : "Limpar");
      clearBtn.type = "button";
      clearBtn.onclick = clearRecentSearches;
      head.append(title, clearBtn);

      const chips = el("div", "search-recent-chips");
      for (const q of recent) {
        const chip = el("span", "search-recent-chip");
        const qBtn = el("button", "search-recent-chip-btn", q);
        qBtn.type = "button";
        qBtn.onclick = () => doSearch(q);
        const rmBtn = el("button", "search-recent-chip-rm", "×");
        rmBtn.type = "button";
        rmBtn.setAttribute("aria-label", currentLang === "en" ? `Remove ${q}` : `Remover ${q}`);
        rmBtn.onclick = (e) => {
          e.stopPropagation();
          removeRecentSearch(q);
        };
        chip.append(qBtn, rmBtn);
        chips.append(chip);
      }
      box.append(head, chips);
      feed.append(box);
    }

    async function doSearch(queryOverride = null) {
      const inp = $("searchInput");
      const query = (queryOverride !== null ? queryOverride : (inp ? inp.value : "")).trim();
      if (inp && queryOverride !== null) inp.value = query;

      if ($("searchClearBtn")) {
        $("searchClearBtn").hidden = !query;
      }

      if (!query) {
        currentSearchQuery = "";
        searchResultsData = null;
        renderSearchEmptyState();
        $("sActorsSection").hidden = true;
        $("sHashtagsSection").hidden = true;
        $("sPostsHead").hidden = true;
        $("serrors").replaceChildren();
        return;
      }

      currentSearchQuery = query;
      saveRecentSearch(query);

      if (query.startsWith("@") && currentSearchType === "all") {
        setSearchType("actors");
        return;
      } else if (query.startsWith("#") && currentSearchType === "all") {
        setSearchType("hashtags");
        return;
      }

      $("sfeed").innerHTML = '<div class="empty">' + t("search.searching") + '</div>';
      $("sActorsSection").hidden = true;
      $("sHashtagsSection").hidden = true;
      $("sPostsHead").hidden = true;
      $("serrors").replaceChildren();

      try {
        let url = "/api/search?q=" + encodeURIComponent(query) + "&type=" + encodeURIComponent(currentSearchType);
        if (currentSearchNet !== "all") {
          url += "&network=" + encodeURIComponent(currentSearchNet);
        }
        const data = await api(url);
        searchResultsData = data;
        renderSearchResults(data);
      } catch (err) {
        $("sfeed").replaceChildren(el("div", "empty err", t("search.err_search", { err: err.message })));
      }
    }

    function renderSearchResults(data) {
      if (!data) return;
      const { posts = [], actors = [], hashtags = [], errors = {} } = data;

      // Erros parciais de rede
      const errWrap = $("serrors");
      errWrap.replaceChildren();
      Object.entries(errors).forEach(([net, msg]) => {
        errWrap.append(el("div", "banner", (LABEL[net] || net) + ": " + msg));
      });

      // 1. Actores / Utilizadores
      const actorsSec = $("sActorsSection");
      const actorsList = $("sActorsList");
      if (currentSearchType === "all" || currentSearchType === "actors") {
        if (actors.length > 0) {
          actorsSec.hidden = false;
          $("sActorsCount").textContent = String(actors.length);
          actorsList.replaceChildren();
          actors.forEach(a => {
            const card = el("div", "search-actor-card");
            card.onclick = () => openUserProfile(a.network, a.raw_handle || a.handle || a.did || a.id);

            const img = el("img", "search-actor-avatar");
            img.src = su(a.avatar) || "/brand/favicon.svg";
            img.alt = a.name || "";

            const info = el("div", "search-actor-info");
            const nameRow = el("div", "search-actor-name");
            nameRow.textContent = a.name || a.handle;

            const handleRow = el("div", "search-actor-handle");
            handleRow.textContent = a.handle + " · " + (LABEL[a.network] || a.network);

            info.append(nameRow, handleRow);
            if (a.description) {
              const bio = el("div", "search-actor-bio");
              bio.textContent = a.description;
              info.append(bio);
            }

            card.append(img, info);
            actorsList.append(card);
          });
        } else {
          actorsSec.hidden = true;
        }
      } else {
        actorsSec.hidden = true;
      }

      // 2. Hashtags
      const tagsSec = $("sHashtagsSection");
      const tagsList = $("sHashtagsList");
      if (currentSearchType === "all" || currentSearchType === "hashtags") {
        if (hashtags.length > 0) {
          tagsSec.hidden = false;
          tagsList.replaceChildren();
          hashtags.forEach(h => {
            const chip = el("button", "search-tag-chip");
            chip.type = "button";
            chip.textContent = "#" + h.name + " (" + (LABEL[h.network] || h.network) + ")";
            chip.onclick = () => {
              doSearch("#" + h.name);
            };
            tagsList.append(chip);
          });
        } else {
          tagsSec.hidden = true;
        }
      } else {
        tagsSec.hidden = true;
      }

      // 3. Publicações (Posts)
      const feed = $("sfeed");
      const postsHead = $("sPostsHead");
      const visiblePosts = muteMode === "hide" ? posts.filter(p => !getMutedMatch(p)) : posts;
      if (currentSearchType === "all" || currentSearchType === "posts") {
        feed.replaceChildren();
        if (visiblePosts.length > 0) {
          postsHead.hidden = false;
          $("sPostsCount").textContent = String(visiblePosts.length);
          visiblePosts.forEach(p => feed.append(postCard(p)));
        } else {
          postsHead.hidden = true;
          if (!actors.length && !hashtags.length) {
            clearFeedContainer(feed, el("div", "empty", t("search.empty_results", { q: currentSearchQuery })));
          }
        }
      } else {
        postsHead.hidden = true;
        clearFeedContainer(feed);
        if (currentSearchType === "actors" && !actors.length) {
          clearFeedContainer(feed, el("div", "empty", t("search.empty_results", { q: currentSearchQuery })));
        } else if (currentSearchType === "hashtags" && !hashtags.length) {
          clearFeedContainer(feed, el("div", "empty", t("search.empty_results", { q: currentSearchQuery })));
        }
      }
    }

    function setSearchType(newType) {
      currentSearchType = newType;
      document.querySelectorAll("#searchTypePills .filter-pill").forEach(p => {
        p.classList.toggle("active", p.dataset.type === newType);
      });
      if (currentSearchQuery) {
        doSearch();
      }
    }

    function setSearchNet(newNet) {
      currentSearchNet = newNet;
      document.querySelectorAll("#searchNetPills .filter-pill").forEach(p => {
        p.classList.toggle("active", p.dataset.net === newNet);
      });
      if (currentSearchQuery) {
        doSearch();
      }
    }

    if ($("searchInput")) {
      $("searchInput").addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          doSearch();
        }
      });
      $("searchInput").addEventListener("input", (e) => {
        if ($("searchClearBtn")) {
          $("searchClearBtn").hidden = !e.target.value;
        }
      });
    }
    if ($("searchBtn")) {
      $("searchBtn").onclick = () => doSearch();
    }
    if ($("searchClearBtn")) {
      $("searchClearBtn").onclick = () => {
        $("searchInput").value = "";
        $("searchClearBtn").hidden = true;
        doSearch("");
      };
    }
    document.querySelectorAll("#searchTypePills .filter-pill").forEach(p => {
      p.onclick = () => setSearchType(p.dataset.type);
    });
    document.querySelectorAll("#searchNetPills .filter-pill").forEach(p => {
      p.onclick = () => setSearchNet(p.dataset.net);
    });

    const NOTIF_ICONS = {
      like: '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-heart"/></svg>',
      like_repost: '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-heart"/></svg>',
      boost: '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-repost"/></svg>',
      boost_repost: '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-repost"/></svg>',
      reply: '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-reply"/></svg>',
      mention: '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-mention"/></svg>',
      quote: '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-quote"/></svg>',
      poll: '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-poll"/></svg>',
      update: '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-edit"/></svg>',
      status: '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-status"/></svg>',
      other: '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-bell"/></svg>'
    };
    const GLYPH = NOTIF_ICONS;
    let seenBefore = localStorage.getItem("notifSeen");
    if (!seenBefore) { seenBefore = new Date().toISOString(); localStorage.setItem("notifSeen", seenBefore); }

    let currentNotifFilter = localStorage.getItem("mastosky_notif_filter") || "all";
    let currentNotifNet = localStorage.getItem("mastosky_notif_net") || "all";
    let notifSoundEnabled = localStorage.getItem("mastosky_notif_sound") === "true";
    let notifDesktopEnabled = localStorage.getItem("mastosky_notif_desktop") === "true";
    let notifTypesEnabled = (() => {
      try {
        const raw = JSON.parse(localStorage.getItem("mastosky_notif_types") || "{}");
        return {
          replies: raw.replies !== false,
          likes: raw.likes !== false,
          boosts: raw.boosts !== false,
          follows: raw.follows !== false
        };
      } catch (_) {
        return { replies: true, likes: true, boosts: true, follows: true };
      }
    })();

    let knownNotifKeys = new Set();
    let isInitialNotifsLoad = true;

    let audioCtx = null;
    function getAudioContext() {
      try {
        if (!audioCtx) {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (AudioCtx) audioCtx = new AudioCtx();
        }
        if (audioCtx && audioCtx.state === "suspended") {
          audioCtx.resume().catch(() => { });
        }
        return audioCtx;
      } catch (_) {
        return null;
      }
    }

    document.addEventListener("click", () => {
      if (audioCtx && audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => { });
      }
    }, { passive: true });

    let notifSoundVolume = (() => {
      const saved = Number(localStorage.getItem("mastosky_notif_volume"));
      return Number.isFinite(saved) && saved >= 0.1 && saved <= 1 ? saved : 0.75;
    })();
    const NOTIF_SOUND_PACKS = ["orchid", "crystal", "marimba", "rhodes", "minimal"];
    let notifSoundPack = (() => {
      const saved = localStorage.getItem("mastosky_notif_pack");
      return NOTIF_SOUND_PACKS.includes(saved) ? saved : "orchid";
    })();
    let _lastNotifSoundAt = 0;

    function normalizeSoundEventKind(kind) {
      if (kind === "reply" || kind === "mention") return "reply";
      if (kind === "like" || kind === "like_repost" || kind === "favourite") return "like";
      if (kind === "quote") return "quote";
      if (kind === "boost" || kind === "boost_repost" || kind === "reblog") return "boost";
      if (kind === "follow" || kind === "follow_request") return "follow";
      return "dm";
    }

    function playOrchidChord(ctx, notes, opts = {}) {
      const now = ctx.currentTime;
      const pack = opts.pack || notifSoundPack || "orchid";
      const strumSec = (opts.strumMs || 32) / 1000;
      const attack = opts.attack || 0.022;
      const hold = opts.hold || 0.22;
      const release = opts.release || 0.55;
      const cutoffPeak = opts.cutoffPeak || 2200;
      const cutoffEnd = opts.cutoffEnd || 520;
      const voiceGainScale = (opts.gain || 0.11) / Math.max(1, Math.sqrt(notes.length));

      const master = ctx.createGain();
      master.gain.setValueAtTime(Math.max(0.05, Math.min(1, notifSoundVolume)), now);

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-16, now);
      comp.ratio.setValueAtTime(4, now);
      master.connect(comp);
      comp.connect(ctx.destination);

      // Tremolo suave opcional para Rhodes
      let tremLfo = null;
      if (pack === "rhodes") {
        const tremGain = ctx.createGain();
        tremGain.gain.setValueAtTime(0.14, now);
        tremLfo = ctx.createOscillator();
        tremLfo.type = "sine";
        tremLfo.frequency.setValueAtTime(5.2, now);
        tremLfo.connect(tremGain);
        tremGain.connect(master.gain);
        tremLfo.start(now);
        tremLfo.stop(now + notes.length * strumSec + attack + hold + release + 0.1);
      }

      // Ambiência por delay (desativada em Minimal quando wet = 0)
      const wetLevel = typeof opts.wet === "number" ? opts.wet : 0.24;
      let wet = null;
      if (wetLevel > 0) {
        wet = ctx.createGain();
        wet.gain.setValueAtTime(wetLevel, now);
        const d1 = ctx.createDelay(1.0);
        const d2 = ctx.createDelay(1.0);
        d1.delayTime.setValueAtTime(pack === "crystal" ? 0.14 : 0.115, now);
        d2.delayTime.setValueAtTime(pack === "crystal" ? 0.23 : 0.185, now);
        const fbFilter = ctx.createBiquadFilter();
        fbFilter.type = "lowpass";
        fbFilter.frequency.setValueAtTime(pack === "crystal" ? 2600 : 1550, now);
        const fbGain = ctx.createGain();
        fbGain.gain.setValueAtTime(pack === "marimba" ? 0.15 : 0.28, now);

        wet.connect(d1);
        d1.connect(d2);
        d2.connect(fbFilter);
        fbFilter.connect(fbGain);
        fbGain.connect(d1);
        d1.connect(master);
        d2.connect(master);
      }

      notes.forEach((freq, idx) => {
        const t0 = now + idx * strumSec;
        const tEnd = t0 + attack + hold + release;

        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.Q.setValueAtTime(pack === "crystal" ? 0.8 : 1.4, t0);
        filter.frequency.setValueAtTime(Math.max(260, cutoffEnd * 0.8), t0);
        filter.frequency.exponentialRampToValueAtTime(cutoffPeak, t0 + attack + 0.03);
        filter.frequency.exponentialRampToValueAtTime(cutoffEnd, tEnd);

        const vGain = ctx.createGain();
        vGain.gain.setValueAtTime(0.0001, t0);
        vGain.gain.linearRampToValueAtTime(voiceGainScale, t0 + attack);
        vGain.gain.setValueAtTime(voiceGainScale * (pack === "marimba" || pack === "crystal" ? 0.65 : 0.85), t0 + attack + hold);
        vGain.gain.exponentialRampToValueAtTime(0.0001, tEnd);

        const oscMain = ctx.createOscillator();
        const oscSub = ctx.createOscillator();
        const subGain = ctx.createGain();
        const detuneDir = idx % 2 === 0 ? 1 : -1;

        if (pack === "crystal") {
          oscMain.type = "sine";
          oscMain.frequency.setValueAtTime(freq, t0);
          oscSub.type = "sine";
          oscSub.frequency.setValueAtTime(freq * 2, t0);
          oscSub.detune.setValueAtTime(detuneDir * 4, t0);
          subGain.gain.setValueAtTime(0.22, t0);
        } else if (pack === "marimba") {
          oscMain.type = "sine";
          oscMain.frequency.setValueAtTime(freq * 1.06, t0);
          oscMain.frequency.exponentialRampToValueAtTime(freq, t0 + 0.014);
          oscSub.type = "triangle";
          oscSub.frequency.setValueAtTime(freq, t0);
          subGain.gain.setValueAtTime(0.26, t0);
        } else if (pack === "rhodes") {
          oscMain.type = "sine";
          oscMain.frequency.setValueAtTime(freq, t0);
          oscSub.type = "triangle";
          oscSub.frequency.setValueAtTime(freq * 2, t0);
          subGain.gain.setValueAtTime(0.16, t0);
        } else if (pack === "minimal") {
          oscMain.type = "sine";
          oscMain.frequency.setValueAtTime(freq, t0);
          oscSub.type = "sine";
          oscSub.frequency.setValueAtTime(freq, t0);
          subGain.gain.setValueAtTime(0, t0);
        } else {
          // orchid: camada dupla analógica (triangle quente + sawtooth suave detunada)
          oscMain.type = "triangle";
          oscMain.frequency.setValueAtTime(freq, t0);
          oscMain.detune.setValueAtTime(detuneDir * 3.5, t0);
          oscSub.type = "sawtooth";
          oscSub.frequency.setValueAtTime(freq, t0);
          oscSub.detune.setValueAtTime(-detuneDir * 7.5, t0);
          subGain.gain.setValueAtTime(0.30, t0);
        }

        oscMain.connect(filter);
        oscSub.connect(subGain);
        subGain.connect(filter);
        filter.connect(vGain);
        vGain.connect(master);
        if (wet) vGain.connect(wet);

        oscMain.start(t0);
        oscSub.start(t0);
        oscMain.stop(tEnd + 0.05);
        oscSub.stop(tEnd + 0.05);
      });
    }

    function playSpatialSound(kind, forceTest = false) {
      try {
        const nowMs = Date.now();
        if (!forceTest && nowMs - _lastNotifSoundAt < 400) return;
        const ctx = getAudioContext();
        if (!ctx) return;
        _lastNotifSoundAt = nowMs;

        const ev = normalizeSoundEventKind(kind);
        const pack = notifSoundPack || "orchid";

        // Contornos distintos por evento para evitar redundância entre notificações
        const patterns = {
          reply:  { notes: [349.23, 523.25, 659.25, 783.99], strumMs: 38, attack: 0.020, hold: 0.20, release: 0.58, cutoffPeak: 2600, cutoffEnd: 580, gain: 0.13, wet: 0.25 },
          like:   { notes: [440.00, 523.25],                 strumMs: 12, attack: 0.014, hold: 0.06, release: 0.24, cutoffPeak: 1550, cutoffEnd: 400, gain: 0.11, wet: 0.14 },
          boost:  { notes: [261.63, 392.00, 523.25, 783.99], strumMs: 22, attack: 0.022, hold: 0.18, release: 0.54, cutoffPeak: 2200, cutoffEnd: 500, gain: 0.12, wet: 0.28 },
          quote:  { notes: [466.16, 392.00, 587.33, 698.46], strumMs: 44, attack: 0.018, hold: 0.16, release: 0.48, cutoffPeak: 2150, cutoffEnd: 480, gain: 0.12, wet: 0.24 },
          follow: { notes: [220.00, 329.63, 440.00, 554.37], strumMs: 55, attack: 0.026, hold: 0.22, release: 0.68, cutoffPeak: 1900, cutoffEnd: 450, gain: 0.12, wet: 0.26 },
          dm:     { notes: [329.63, 493.88, 739.99],         strumMs: 65, attack: 0.020, hold: 0.20, release: 0.60, cutoffPeak: 1750, cutoffEnd: 460, gain: 0.12, wet: 0.34 }
        };
        const base = patterns[ev] || patterns.dm;
        let opts = { ...base, pack };

        if (pack === "crystal") {
          opts.notes = base.notes.map(f => f * 1.5);
          opts.attack = 0.006;
          opts.hold = Math.max(0.03, base.hold * 0.35);
          opts.release = Math.min(0.85, base.release * 1.25);
          opts.cutoffPeak = 4200;
          opts.cutoffEnd = 900;
          opts.wet = Math.min(0.36, base.wet + 0.08);
          opts.gain = base.gain * 0.9;
        } else if (pack === "marimba") {
          opts.attack = 0.004;
          opts.hold = 0.02;
          opts.release = Math.max(0.14, base.release * 0.42);
          opts.strumMs = Math.max(18, base.strumMs * 1.15);
          opts.cutoffPeak = 2400;
          opts.cutoffEnd = 520;
          opts.wet = 0.08;
          opts.gain = base.gain * 1.1;
        } else if (pack === "rhodes") {
          opts.attack = 0.012;
          opts.hold = base.hold * 0.9;
          opts.release = base.release * 1.05;
          opts.cutoffPeak = 1450;
          opts.cutoffEnd = 380;
          opts.wet = Math.max(0.14, base.wet * 0.85);
        } else if (pack === "minimal") {
          opts.notes = ev === "like" ? [base.notes[1]] : [base.notes[0], base.notes[base.notes.length - 1]];
          opts.strumMs = ev === "dm" ? 75 : 45;
          opts.attack = 0.004;
          opts.hold = 0.01;
          opts.release = ev === "like" ? 0.09 : 0.14;
          opts.cutoffPeak = 3000;
          opts.cutoffEnd = 800;
          opts.wet = 0;
          opts.gain = 0.10;
        }

        playOrchidChord(ctx, opts.notes, opts);
      } catch (err) {
        console.warn("Spatial audio error:", err);
      }
    }

    function testSpatialSound(kind) {
      const ctx = getAudioContext();
      if (ctx && ctx.state === "suspended") {
        ctx.resume().then(() => playSpatialSound(kind, true)).catch(() => playSpatialSound(kind, true));
      } else {
        playSpatialSound(kind, true);
      }
    }

    function updateDesktopNotifUI() {
      const permBox = $("cfgDesktopNotifPermBox");
      const statusEl = $("cfgDesktopNotifStatus");
      if (!("Notification" in window)) {
        if (statusEl) {
          statusEl.textContent = t("notifs.desktop_unsupported");
          statusEl.style.color = "var(--muted)";
        }
        if (permBox) permBox.hidden = true;
        if ($("cfgNotifDesktop")) $("cfgNotifDesktop").disabled = true;
        return;
      }
      const perm = Notification.permission;
      if (perm === "granted") {
        if (statusEl) {
          statusEl.textContent = t("notifs.desktop_allowed");
          statusEl.style.color = "#10b981";
        }
        if (statusEl) {
          statusEl.textContent = t("notifs.desktop_denied");
          statusEl.style.color = "#ef4444";
        }
        if (permBox) permBox.hidden = true;
        if ($("cfgNotifDesktop")) {
          $("cfgNotifDesktop").checked = false;
          $("cfgNotifDesktop").disabled = true;
        }
      } else {
        if (statusEl) statusEl.textContent = "";
        if (permBox) permBox.hidden = false;
        if ($("cfgNotifDesktop")) $("cfgNotifDesktop").disabled = false;
      }
    }

    function requestDesktopNotificationPermission() {
      if (!("Notification" in window)) return;
      Notification.requestPermission().then(perm => {
        if (perm === "granted") {
          notifDesktopEnabled = true;
          localStorage.setItem("mastosky_notif_desktop", "true");
          if ($("cfgNotifDesktop")) $("cfgNotifDesktop").checked = true;
          try {
            new Notification("MastoSky", {
              body: t("notifs.desktop_test_body")
            });
          } catch (_) { }
        } else {
          notifDesktopEnabled = false;
          localStorage.setItem("mastosky_notif_desktop", "false");
          if ($("cfgNotifDesktop")) $("cfgNotifDesktop").checked = false;
        }
        updateDesktopNotifUI();
      });
    }

    function dispatchIncomingAlerts(arrivals) {
      if (!arrivals || !arrivals.length) return;

      // 1. Audio alert (highest priority event)
      if (notifSoundEnabled) {
        const priority = ["reply", "mention", "quote", "follow", "follow_request", "boost", "boost_repost", "reblog", "like", "like_repost", "favourite"];
        let bestItem = null;
        let bestRank = 999;
        for (const item of arrivals) {
          const kind = item.kind || "other";
          let cat = "other";
          if (kind === "reply" || kind === "mention") cat = "replies";
          else if (kind === "like" || kind === "like_repost" || kind === "favourite") cat = "likes";
          else if (kind === "boost" || kind === "boost_repost" || kind === "reblog" || kind === "quote") cat = "boosts";
          else if (kind === "follow" || kind === "follow_request") cat = "follows";

          if (notifTypesEnabled[cat] !== false) {
            let rank = priority.indexOf(kind);
            if (rank === -1) rank = 100;
            if (rank < bestRank) {
              bestRank = rank;
              bestItem = item;
            }
          }
        }
        if (bestItem) {
          playSpatialSound(bestItem.kind);
        }
      }

      // 2. Desktop notification
      if (notifDesktopEnabled && ("Notification" in window) && Notification.permission === "granted") {
        const allowed = arrivals.filter(item => {
          const kind = item.kind || "other";
          let cat = "other";
          if (kind === "reply" || kind === "mention") cat = "replies";
          else if (kind === "like" || kind === "like_repost" || kind === "favourite") cat = "likes";
          else if (kind === "boost" || kind === "boost_repost" || kind === "reblog" || kind === "quote") cat = "boosts";
          else if (kind === "follow" || kind === "follow_request") cat = "follows";
          return notifTypesEnabled[cat] !== false;
        });

        if (allowed.length === 1) {
          const n = allowed[0];
          const name = n.name || n.handle || "Alguém";
          let title = "MastoSky • " + (t("notifs." + (n.kind || "other")) || t("tabs.notifs"));
          if (n.kind === "reply") title = t("notifs.new_reply_title", { name });
          else if (n.kind === "mention") title = t("notifs.new_mention_title", { name });
          else if (n.kind === "like" || n.kind === "like_repost" || n.kind === "favourite") title = t("notifs.new_like_title", { name });
          else if (n.kind === "boost" || n.kind === "boost_repost" || n.kind === "reblog") title = t("notifs.new_boost_title", { name });
          else if (n.kind === "follow" || n.kind === "follow_request") title = t("notifs.new_follow_title", { name });

          const body = n.text ? (n.text.slice(0, 120) + (n.text.length > 120 ? "…" : "")) : ("@" + (n.handle || ""));
          try {
            const notif = new Notification(title, { body, tag: "mastosky-" + getNotifKey(n) });
            notif.onclick = () => {
              window.focus();
              if (viewMode === "single") setTab("notifs");
              else {
                const col = $("colNotifs");
                if (col) { col.hidden = false; col.scrollIntoView({ behavior: "smooth", inline: "start" }); }
              }
              notif.close();
            };
          } catch (_) { }
        } else if (allowed.length > 1) {
          const title = t("notifs.new_notifs_title", { count: allowed.length });
          const top = allowed[0];
          const body = (top.name || top.handle || "Novo evento") + ": " + (t("notifs." + (top.kind || "other")) || "notificação");
          try {
            const notif = new Notification(title, { body, tag: "mastosky-bulk-" + Date.now() });
            notif.onclick = () => {
              window.focus();
              if (viewMode === "single") setTab("notifs");
              else {
                const col = $("colNotifs");
                if (col) { col.hidden = false; col.scrollIntoView({ behavior: "smooth", inline: "start" }); }
              }
              notif.close();
            };
          } catch (_) { }
        }
      }
    }
    let readNotifKeys = (() => {
      try {
        const raw = JSON.parse(localStorage.getItem("mastosky_read_notif_keys") || "[]");
        return new Set(raw);
      } catch (_) {
        return new Set();
      }
    })();

    function getNotifKey(n) {
      return n.id || (n.network + "_" + (n.author_id || n.author_handle || n.handle || "") + "_" + (n.time || ""));
    }

    function isNotifRead(n) {
      const k = getNotifKey(n);
      if (readNotifKeys.has(k)) return true;
      if (seenBefore && n.time && n.time <= seenBefore) return true;
      return false;
    }

    function persistReadNotifs() {
      try {
        const arr = Array.from(readNotifKeys).slice(-1000);
        localStorage.setItem("mastosky_read_notif_keys", JSON.stringify(arr));
      } catch (_) { }
    }

    let notifObserver = null;
    function initNotifObserver() {
      if (notifObserver) notifObserver.disconnect();
      notifObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          const target = entry.target;
          const key = target.dataset.notifKey;
          if (!key || !target.classList.contains("fresh")) return;
          if (entry.isIntersecting) {
            target._wasVisible = true;
          } else if (target._wasVisible) {
            const rootTop = entry.rootBounds ? entry.rootBounds.top : 80;
            if (entry.boundingClientRect.top < rootTop) {
              target.classList.remove("fresh");
              const dot = target.querySelector(".notif-unread-dot");
              if (dot) dot.remove();
              readNotifKeys.add(key);
              persistReadNotifs();
              updateBadge();
              if (notifObserver) notifObserver.unobserve(target);
            }
          }
        });
      }, {
        threshold: 0.5
      });
    }

    function markSingleNotifRead(n, cardEl) {
      const k = getNotifKey(n);
      if (cardEl && cardEl.classList.contains("fresh")) {
        cardEl.classList.remove("fresh");
        const dot = cardEl.querySelector(".notif-unread-dot");
        if (dot) dot.remove();
        if (cardEl._readTimer) clearTimeout(cardEl._readTimer);
        if (cardEl._hoverTimer) clearTimeout(cardEl._hoverTimer);
      }
      if (!readNotifKeys.has(k)) {
        readNotifKeys.add(k);
        persistReadNotifs();
        updateBadge();
      }
    }

    function markAllNotifsAsRead() {
      seenBefore = new Date().toISOString();
      localStorage.setItem("notifSeen", seenBefore);
      if (notifs) {
        notifs.forEach(n => readNotifKeys.add(getNotifKey(n)));
      }
      persistReadNotifs();
      document.querySelectorAll(".post.notif.fresh").forEach(p => {
        p.classList.remove("fresh");
        const dot = p.querySelector(".notif-unread-dot");
        if (dot) dot.remove();
        if (p._readTimer) clearTimeout(p._readTimer);
        if (p._hoverTimer) clearTimeout(p._hoverTimer);
      });
      updateBadge();
    }

    function setNotifFilter(filter) {
      currentNotifFilter = filter;
      localStorage.setItem("mastosky_notif_filter", filter);
      document.querySelectorAll("#notifFilterPills .filter-pill").forEach(p => {
        p.classList.toggle("active", p.dataset.notifFilter === filter);
      });
      renderNotifs();
    }

    function setNotifNet(net) {
      currentNotifNet = net || "all";
      localStorage.setItem("mastosky_notif_net", currentNotifNet);
      document.querySelectorAll("[data-notif-net]").forEach(p => {
        p.classList.toggle("active", p.dataset.notifNet === currentNotifNet);
      });
      renderNotifs();
      updateBadge();
    }

    async function loadMoreNotifs() {
      const q = new URLSearchParams();
      if (notifsCursors.bluesky) q.set("cursor_bluesky", notifsCursors.bluesky);
      if (notifsCursors.mastodon) q.set("cursor_mastodon", notifsCursors.mastodon);
      const d = await api("/api/notifications?" + q.toString());
      notifsCursors = d.cursors || {};
      const olderItems = d.items || [];
      olderItems.forEach(n => knownNotifKeys.add(getNotifKey(n)));
      notifs = dedupSort(notifs, olderItems);
      renderNotifs();
    }

    let lastNotifPollAt = 0;
    let _notifsLoading = false;

    async function loadNotifs() {
      if (_notifsLoading) return;
      _notifsLoading = true;
      lastNotifPollAt = Date.now();
      try {
        const d = await api("/api/notifications");
        if (!d || d.error) throw new Error(d?.error || t("feed.error_server"));
        const items = d.items || [];
        const prevKeys = new Set(knownNotifKeys);
        const newArrivals = [];

        for (const n of items) {
          const k = getNotifKey(n);
          if (!isInitialNotifsLoad && !prevKeys.has(k) && !isNotifRead(n)) {
            newArrivals.push(n);
          }
          knownNotifKeys.add(k);
        }

        if (isInitialNotifsLoad) {
          isInitialNotifsLoad = false;
        } else if (newArrivals.length > 0) {
          dispatchIncomingAlerts(newArrivals);
        }

        const nfeedEl = $("nfeed");
        const anchor = captureScrollAnchor("notifs", nfeedEl);
        const oldTopKey = (notifs && notifs.length) ? getNotifKey(notifs[0]) : null;

        notifs = dedupSort(notifs || [], items);
        notifsCursors = d.cursors || {};
        const errList = Object.entries(d.errors || {}).map(([n, e]) => el("div", "banner", (LABEL[n] || n) + ": " + e));
        $("nerrors").replaceChildren(...errList);
        renderNotifs();

        restoreScrollAnchor("notifs", nfeedEl, anchor);

        let newlyArrivedCount = newArrivals.length;
        if (newlyArrivedCount === 0 && oldTopKey && items.length) {
          const idx = items.findIndex(n => getNotifKey(n) === oldTopKey);
          if (idx > 0) newlyArrivedCount = idx;
          else if (idx === -1) newlyArrivedCount = items.length;
        }

        const pill = $("notifsNewPostsPill");
        if (pill) {
          if (newlyArrivedCount > 0 && anchor && !anchor.atTop) {
            pill.hidden = false;
            pill.textContent = newlyArrivedCount === 1 ? t("feed.new_notifs_pill_one") : t("feed.new_notifs_pill_many", { n: newlyArrivedCount });
            pill.onclick = () => scrollColToTop("notifs");
          } else if (anchor && anchor.atTop) {
            pill.hidden = true;
          }
        }
      } catch (e) {
        console.error("loadNotifs() error:", e);
        const msg = (e && e.message && e.message !== "Failed to fetch") ? e.message : t("feed.error_server");
        $("nerrors").replaceChildren(renderFeedErrorBanner(msg, loadNotifs));
      } finally {
        _notifsLoading = false;
      }
      updateBadge();
    }

    function renderNotifs() {
      const box = $("nfeed");
      if (notifs === null) return;

      document.querySelectorAll("#notifFilterPills .filter-pill").forEach(p => {
        p.classList.toggle("active", p.dataset.notifFilter === currentNotifFilter);
      });
      document.querySelectorAll("[data-notif-net]").forEach(p => {
        p.classList.toggle("active", p.dataset.notifNet === currentNotifNet);
      });

      const filtered = (notifs || []).filter(n => {
        if (currentNotifNet !== "all" && n.network !== currentNotifNet) return false;
        if (muteMode === "hide" && getMutedMatch(n)) return false;
        if (currentNotifFilter === "replies") return n.kind === "reply" || n.kind === "mention";
        if (currentNotifFilter === "likes") return n.kind === "like" || n.kind === "like_repost";
        if (currentNotifFilter === "boosts") return n.kind === "boost" || n.kind === "boost_repost" || n.kind === "reblog" || n.kind === "quote";
        if (currentNotifFilter === "follows") return n.kind === "follow" || n.kind === "follow_request";
        return true;
      });

      if (!filtered.length) {
        let emptyMsg = t("feed.empty_notifs");
        if (currentNotifFilter === "replies") emptyMsg = t("notifs.empty_replies");
        else if (currentNotifFilter === "likes") emptyMsg = t("notifs.empty_likes");
        else if (currentNotifFilter === "boosts") emptyMsg = t("notifs.empty_boosts");
        else if (currentNotifFilter === "follows") emptyMsg = t("notifs.empty_follows");
        cleanupFeedMedia(box);
        box.replaceChildren(el("div", "empty", emptyMsg));
        updateBadge();
        return;
      }

      cleanupFeedMedia(box);
      initNotifObserver();
      const frag = document.createDocumentFragment();

      for (const n of filtered) {
        const isFresh = !isNotifRead(n);
        const key = getNotifKey(n);
        const isRepostNotif = (n.kind === "boost" || n.kind === "boost_repost" || n.kind === "like_repost") && n.target_post;

        const targetPost = (n.target_post && (n.target_post.uri || n.target_post.id || n.target_post.url)) ? {
          network: n.network,
          id: n.target_post.uri || (n.target_post.id ? String(n.target_post.id) : null) || n.target_post.url,
          ref: n.ref || (n.target_post.uri ? { uri: n.target_post.uri, cid: n.target_post.cid } : (n.target_post.id ? { id: String(n.target_post.id) } : null)),
          url: n.target_post.url || n.url,
          author_id: n.target_post.author_id,
          handle: n.target_post.author_handle || n.handle,
          name: n.target_post.author_name || n.name,
          avatar: n.target_post.author_avatar || n.avatar,
          text: n.target_post.text || n.text || "",
          html: n.html || "",
          media: n.media || [],
          quote: n.quote || null,
          liked: Boolean(n.target_post.liked ?? n.liked),
          likes: n.target_post.likes ?? n.likes ?? 0,
          boosted: Boolean(n.target_post.boosted ?? n.boosted),
          boosts: n.target_post.boosts ?? n.boosts ?? 0,
          replies: n.target_post.replies ?? n.replies ?? 0,
          time: n.target_post.time || n.time,
          cid: n.target_post.cid || null,
          uri: n.target_post.uri || null
        } : (n.ref || (n.url && (n.url.includes("/post/") || /\/\d+/.test(n.url))) ? {
          network: n.network,
          id: (n.ref && typeof n.ref === "object" && (n.ref.uri || n.ref.id)) ? (n.ref.uri || String(n.ref.id)) : n.id,
          ref: n.ref,
          url: n.url,
          author_id: n.author_id,
          handle: n.handle,
          name: n.name,
          avatar: n.avatar,
          text: n.text || "",
          html: n.html || "",
          media: n.media || [],
          quote: n.quote || null,
          liked: Boolean(n.liked),
          likes: n.likes || 0,
          boosted: Boolean(n.boosted),
          boosts: n.boosts || 0,
          replies: n.replies || 0
        } : null);

        const postKey = targetPost ? getPostKey(targetPost) : key;
        const isReplyTarget = Boolean(reply && targetPost && getPostKey(reply) === postKey);
        const isThreadTarget = Boolean(threadIt && targetPost && getPostKey(threadIt) === postKey);
        const isPassiveNotif = n.kind === "like" || n.kind === "like_repost" || n.kind === "boost" || n.kind === "boost_repost" || n.kind === "follow" || n.kind === "follow_request";

        const p = el("article", "post notif " + n.network + (isPassiveNotif ? " notif-passive" : "") + (isFresh ? " fresh" : "") + (isReplyTarget ? " is-reply-target" : "") + (isThreadTarget ? " is-thread-active" : ""));
        p.dataset.notifKey = key;
        if (postKey) p.dataset.postKey = postKey;

        p.onmouseenter = () => {
          if (p.classList.contains("fresh")) {
            p._hoverTimer = setTimeout(() => {
              markSingleNotifRead(n, p);
            }, 350);
          }
        };
        p.onmouseleave = () => {
          if (p._hoverTimer) clearTimeout(p._hoverTimer);
        };

        if (isFresh && notifObserver) {
          notifObserver.observe(p);
        }

        const onNotifProfile = (e) => {
          e.stopPropagation();
          markSingleNotifRead(n, p);
          openUserProfile(n.network, n.author_id || n.author_handle || n.handle);
        };

        const tp = isRepostNotif ? n.target_post : null;
        const head = el("div", "head");
        const g = el("span", "glyph notif-glyph kind-" + (n.kind || "other"));
        g.innerHTML = NOTIF_ICONS[n.kind] || NOTIF_ICONS.other;
        g.title = t("notifs." + (n.kind || "other"));
        g.setAttribute("aria-hidden", "true");
        head.append(g);
        if (n.avatar) {
          const i = el("img", "author-link");
          i.src = su(n.avatar) || "";
          i.alt = "";
          i.loading = "lazy";
          i.decoding = "async";
          i.title = t("post.view_profile", { name: n.name || n.handle });
          i.onclick = onNotifProfile;
          head.append(i);
        } else {
          head.append(el("div", "ph"));
        }
        const who = el("div", "who");
        const bNName = el("b", "notif-author-line");
        const sNameWrap = el("span", "author-link notif-author");
        sNameWrap.title = t("post.view_profile", { name: n.name || n.handle });
        sNameWrap.onclick = onNotifProfile;
        if (n.name_html) {
          sNameWrap.innerHTML = n.name_html;
        } else {
          sNameWrap.textContent = n.name || n.handle || "";
        }
        bNName.append(sNameWrap);
        const sVerb = el("span", "notif-action", t("notifs." + (n.kind || "other")));
        const sMeta = el("span", "notif-meta", n.handle || "");
        who.append(bNName, sVerb, sMeta);
        const when = el("a", "when", ago(n.time));
        when.href = su(n.url || (tp && tp.url)) || "#"; when.target = "_blank"; when.rel = "opener";
        when.title = fullDateStr(n.time);
        when.onclick = () => markSingleNotifRead(n, p);
        head.append(who, netBadge(n.network), when);
        p.append(head);

        if (tp && !tp.is_own && (tp.author_name || tp.author_handle) && tp.author_handle !== n.handle) {
          const onOrigProfile = (e) => {
            e.stopPropagation();
            markSingleNotifRead(n, p);
            openUserProfile(n.network, tp.author_id || tp.author_handle);
          };
          const origHead = el("div", "notif-orig-head");
          if (tp.author_avatar) {
            const origImg = el("img", "author-link");
            origImg.src = su(tp.author_avatar) || "";
            origImg.alt = "";
            origImg.loading = "lazy";
            origImg.decoding = "async";
            origImg.title = t("post.view_profile", { name: tp.author_name || tp.author_handle });
            origImg.onclick = onOrigProfile;
            origHead.append(origImg);
          }
          const origName = el("b", "author-link notif-orig-name");
          if (tp.author_name_html) origName.innerHTML = tp.author_name_html;
          else origName.textContent = tp.author_name || tp.author_handle;
          origName.title = t("post.view_profile", { name: tp.author_name || tp.author_handle });
          origName.onclick = onOrigProfile;
          origHead.append(origName);
          if (tp.author_handle) {
            origHead.append(el("span", "notif-orig-handle", tp.author_handle));
          }
          p.append(origHead);
        }
        const notifMutedMatch = muteMode !== "hide" ? getMutedMatch(n) : null;
        const notifBodyTarget = createMutedContentWrapper(p, notifMutedMatch);
        const hasMedia = n.media && n.media.length;
        if (isPassiveNotif) {
          const thumbItem = hasMedia ? n.media[0] : null;
          const thumbSrc = thumbItem ? su(thumbItem.thumb || (thumbItem.type !== "video" && thumbItem.type !== "external" ? thumbItem.url : "")) : "";
          const hasRichHtml = Boolean(n.html && (!hasMedia || !n.html.includes("📷 [Imagem]")));
          const fallbackTxt = (thumbItem && (thumbItem.title || thumbItem.alt)) || (n.quote && n.quote.text) || "";
          if (hasRichHtml || fallbackTxt || thumbSrc) {
            const pv = el("div", "notif-passive-preview");
            if (hasRichHtml) {
              const b = el("div", "body");
              b.innerHTML = n.html;
              b.addEventListener("click", (e) => handlePostHtmlClicks(e, n.network));
              pv.append(b);
            } else if (fallbackTxt) {
              pv.append(el("div", "body", fallbackTxt));
            } else {
              pv.append(el("div", "body", ""));
            }
            if (thumbSrc) {
              const th = el("img", "notif-passive-thumb");
              th.src = thumbSrc;
              th.alt = "";
              th.loading = "lazy";
              th.decoding = "async";
              pv.append(th);
            }
            notifBodyTarget.append(pv);
          }
        } else {
          if (n.html && (!hasMedia || !n.html.includes("📷 [Imagem]"))) {
            const b = el("div", "body");
            b.innerHTML = n.html;
            b.addEventListener("click", (e) => handlePostHtmlClicks(e, n.network));
            notifBodyTarget.append(b);
          }
          const m = renderMedia(n.media);
          if (m) notifBodyTarget.append(m);
          if (n.quote) notifBodyTarget.append(renderQuote(n.quote));
        }
        if (n.ref || targetPost) {
          const acts = el("div", "acts");
          const postTarget = targetPost || n;
          const bR = el("button", "act-btn act-reply" + (isReplyTarget ? " active" : ""));
          if (postKey) bR.dataset.replyKey = postKey;
          bR.title = t("actions.reply");
          bR.setAttribute("aria-label", t("actions.reply"));
          bR.innerHTML = ICONS.reply + (postTarget.replies ? '<span>' + Number(postTarget.replies) + '</span>' : '');
          bR.onclick = (e) => {
            e.stopPropagation();
            markSingleNotifRead(n, p);
            startReply(isRepostNotif && n.target_post ? { network: n.network, ref: n.ref, name: n.target_post.author_name } : postTarget);
          };

          const bB = el("button", "act-btn act-boost" + (postTarget.boosted ? " on" : ""));
          bB.title = t("actions.share");
          bB.setAttribute("aria-label", bB.title);
          bB.innerHTML = ICONS.boost + (postTarget.boosts ? '<span>' + Number(postTarget.boosts) + '</span>' : '');
          bB.onclick = (e) => {
            e.stopPropagation();
            markSingleNotifRead(n, p);
            openBoostMenu(postTarget, bB);
          };

          const bL = el("button", "act-btn act-like" + (postTarget.liked ? " on" : ""));
          bL.title = postTarget.liked ? t("actions.liked") : t("actions.like");
          bL.setAttribute("aria-label", bL.title);
          bL.innerHTML = ICONS.like + (postTarget.likes ? '<span>' + Number(postTarget.likes) + '</span>' : '');
          bL.onclick = (e) => {
            e.stopPropagation();
            markSingleNotifRead(n, p);
            act(postTarget, "like", bL);
          };

          const isSaved = isPostSaved(postTarget);
          const bS = el("button", "act-btn act-save" + (isSaved ? " on" : ""));
          bS.dataset.postKey = postKey;
          bS.title = isSaved ? t("actions.saved_rm") : t("actions.save");
          bS.setAttribute("aria-label", bS.title);
          renderSaveButtonContent(bS, postKey, isSaved);
          bS.onclick = (e) => {
            e.stopPropagation();
            markSingleNotifRead(n, p);
            toggleSavePost(postTarget, bS);
          };

          acts.append(bR, bB, bL, bS);

          const notifTrText = ((postTarget && postTarget.text) || n.text || "").trim();
          const bMore = buildPostMoreButton(postTarget, p, p.querySelector(".body"), acts, {
            translateText: notifTrText,
            onAction: () => markSingleNotifRead(n, p)
          });
          if (bMore) acts.append(bMore);

          p.append(acts);
        }

        if (targetPost || n.kind === "follow" || n.kind === "follow_request") {
          p.classList.add("clickable-post");
          p.onclick = (e) => {
            if (e.target.closest("a, button, input, textarea, select, video, .media, .author-link, .quote-box")) return;
            if (shouldSuppressPostCardClick(p)) return;
            const sel = window.getSelection ? window.getSelection().toString() : "";
            if (sel && sel.trim().length > 0) return;
            markSingleNotifRead(n, p);
            if (targetPost) {
              openThread(targetPost, false, p);
            } else {
              openUserProfile(n.network, n.author_id || n.author_handle || n.handle);
            }
          };
        }
        frag.append(p);
      }
      box.replaceChildren(frag);
      renderLoadMore(box, notifsCursors, loadMoreNotifs);
    }

    function updateBadge() {
      const allNotifs = notifs || [];
      const unreadCount = allNotifs.filter(n => !isNotifRead(n)).length;
      $("badge").hidden = !unreadCount;
      if ($("badgeCount")) $("badgeCount").textContent = unreadCount > 99 ? "99+" : unreadCount;
      if ($("sideBadge")) $("sideBadge").hidden = !unreadCount;
      if ($("sideBadgeCount")) $("sideBadgeCount").textContent = unreadCount > 99 ? "99+" : unreadCount;
      if ($("deckNotifsBadge")) $("deckNotifsBadge").hidden = !unreadCount;
      if ($("deckBadgeCount")) $("deckBadgeCount").textContent = unreadCount > 99 ? "99+" : unreadCount;

      // Contagens por categoria (respeitando filtro de rede das notificações)
      const netNotifs = currentNotifNet === "all" ? allNotifs : allNotifs.filter(n => n.network === currentNotifNet);
      const unreadNetAll = netNotifs.filter(n => !isNotifRead(n)).length;
      const unreadReplies = netNotifs.filter(n => !isNotifRead(n) && (n.kind === "reply" || n.kind === "mention")).length;
      const unreadLikes = netNotifs.filter(n => !isNotifRead(n) && (n.kind === "like" || n.kind === "like_repost")).length;
      const unreadBoosts = netNotifs.filter(n => !isNotifRead(n) && (n.kind === "boost" || n.kind === "boost_repost" || n.kind === "reblog" || n.kind === "quote")).length;
      const unreadFollows = netNotifs.filter(n => !isNotifRead(n) && (n.kind === "follow" || n.kind === "follow_request")).length;

      const updatePillBadge = (elId, count) => {
        const el = $(elId);
        if (!el) return;
        el.hidden = !count;
        el.textContent = count > 99 ? "99+" : String(count);
      };

      updatePillBadge("notifBadgeAll", unreadNetAll);
      updatePillBadge("notifBadgeReplies", unreadReplies);
      updatePillBadge("notifBadgeLikes", unreadLikes);
      updatePillBadge("notifBadgeBoosts", unreadBoosts);
      updatePillBadge("notifBadgeFollows", unreadFollows);

      // Banner de resumo no feed de notificações
      const banner = $("notifSummaryBanner");
      const bannerText = $("notifSummaryText");
      if (banner && bannerText) {
        if (unreadCount > 0) {
          banner.hidden = false;
          bannerText.textContent = unreadCount === 1 ? t("notifs.unread_count_one") : t("notifs.unread_count_many", { n: unreadCount });
        } else {
          banner.hidden = true;
        }
      }
    }

    let activeProfileMode = "hub";
    let activeProfileNet = null;
    let activeProfileActor = null;
    let previousTab = null;
    let userProfileCursor = null;
    let userProfileItems = [];

    let profileHubFilter = "all";
    let profileHubItems = [];
    let profileHubCursors = {};

    function setProfileHubFilter(net) {
      profileHubFilter = net || "all";
      const pills = document.querySelectorAll("#profileHubFilterPills .tl-pill");
      pills.forEach(p => {
        p.classList.toggle("active", p.getAttribute("data-hub-net") === profileHubFilter);
      });
      renderProfileHubFeed();
    }

    function renderProfileHubFeed() {
      const feedWrap = $("profileHubFeed");
      if (!feedWrap) return;
      const filtered = profileHubFilter === "all"
        ? profileHubItems
        : profileHubItems.filter(it => it.network === profileHubFilter);
      feedWrap.replaceChildren();
      if (!filtered.length) {
        feedWrap.append(el("div", "empty", t("feed.empty_profile")));
      } else {
        for (const it of filtered) feedWrap.append(postCard(it));
      }
      renderLoadMore(feedWrap, profileHubCursors, () => loadProfileHubFeed(true));
    }

    async function loadProfileHubFeed(isMore = false) {
      const feedWrap = $("profileHubFeed");
      const sec = $("profileHubFeedSection");
      if (!feedWrap) return;
      const nets = Object.keys(profileData || {});
      if (sec) sec.hidden = !nets.length;
      if (!nets.length) return;
      if (!isMore) {
        profileHubCursors = {};
        if (!profileHubItems.length) {
          feedWrap.replaceChildren(el("div", "empty", t("feed.loading_posts")));
        }
      }
      const q = new URLSearchParams();
      if (isMore) {
        if (profileHubCursors.bluesky) q.set("cursor_bluesky", profileHubCursors.bluesky);
        if (profileHubCursors.mastodon) q.set("cursor_mastodon", profileHubCursors.mastodon);
      }
      try {
        const d = await api("/api/profile/feed" + (q.toString() ? "?" + q.toString() : ""));
        profileHubCursors = d.cursors || {};
        const incoming = d.items || [];
        if (isMore) {
          const seen = new Set(profileHubItems.map(x => `${x.network}:${x.ref || x.id || x.url}`));
          for (const it of incoming) {
            const k = `${it.network}:${it.ref || it.id || it.url}`;
            if (!seen.has(k)) {
              seen.add(k);
              profileHubItems.push(it);
            }
          }
        } else {
          profileHubItems = incoming;
        }
        profileHubItems.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
        renderProfileHubFeed();
      } catch (e) {
        if (!isMore) feedWrap.replaceChildren(el("div", "banner", "Erro ao carregar publicações: " + e.message));
      }
    }

    async function loadProfile(keep = false) {
      profileLoaded = true;
      $("perrors").replaceChildren();
      if (!keep) {
        if ($("profileAccountsList")) $("profileAccountsList").replaceChildren(el("div", "empty", t("feed.loading_profile")));
      }
      try {
        const d = await api("/api/profile");
        profileData = d.profiles || {};
        renderProfileAccountsList(profileData, d.errors || {});
        if (activeProfileMode === "hub") {
          loadProfileHubFeed(false);
        }
      } catch (e) {
        $("perrors").replaceChildren(el("div", "banner", "Erro ao carregar perfil: " + e.message));
      }
    }

    function renderProfileAccountsList(profiles, errors) {
      const container = $("profileAccountsList");
      if (!container) return;
      container.replaceChildren();
      if (errors) {
        for (const [net, err] of Object.entries(errors)) {
          if (err) $("perrors").append(el("div", "banner", LABEL[net] + ": " + err));
        }
      }
      const nets = Object.keys(profiles || {});
      if (!nets.length) {
        container.append(el("div", "empty", t("feed.empty_profile")));
        return;
      }

      for (const net of ["bluesky", "mastodon"]) {
        const p = profiles[net];
        if (!p) continue;
        const item = el("div", "profile-account-item");
        item.onclick = () => viewOwnAccount(net);

        const av = p.avatar ? el("img", "profile-acc-avatar") : el("div", "profile-acc-avatar ph");
        if (p.avatar) {
          av.src = su(p.avatar) || "";
          av.alt = p.name || "";
          av.loading = "lazy";
          av.decoding = "async";
        }

        const info = el("div", "profile-acc-info");
        const nameRow = el("div", "profile-acc-name-row");
        const name = el("span", "profile-acc-name", p.name || p.handle);
        const star = el("span", "star-badge");
        star.title = t("profile.your_account");
        nameRow.append(name, star, netBadge(net));

        let displayHandle = p.handle || "";
        if (net === "mastodon" && displayHandle && displayHandle.indexOf("@", 1) === -1 && p.url) {
          try {
            const host = new URL(p.url).hostname;
            if (host) displayHandle = `${displayHandle}@${host}`;
          } catch (_) {}
        }
        const handle = el("div", "profile-acc-handle", displayHandle);
        const stats = el("div", "profile-acc-stats");
        stats.textContent = `${p.followers != null ? p.followers : 0} ${t("profile.followers_stat")} · ${p.following != null ? p.following : 0} ${t("profile.following_stat")}`;

        info.append(nameRow, handle, stats);
        const arrow = el("div", "profile-acc-arrow", "›");
        item.append(av, info, arrow);
        container.append(item);
      }
    }

    function updateProfileTitle(title) {
      if ($("deckProfileTitle")) $("deckProfileTitle").textContent = title || t("tabs.profile");
    }

    async function viewOwnAccount(net) {
      if (!profileData || !profileData[net]) return;
      activeProfileMode = "account";
      activeProfileNet = net;
      activeProfileActor = null;

      if ($("panelHubView")) $("panelHubView").hidden = true;
      $("profileDetailView").hidden = false;
      $("profileBackBtn").textContent = t("profile.back_to_accounts");
      updateProfileTitle(profileData[net].name || LABEL[net]);

      const card = renderSingleProfileCard(profileData[net], true);
      $("profileActiveCard").replaceChildren(card);

      const feedWrap = $("profileActiveFeed");
      feedWrap.replaceChildren(el("div", "empty", t("feed.loading_posts")));

      profileFilter = net;
      profileCursors = {};
      profileItems = [];
      await loadOwnAccountFeed(net);
    }

    async function loadOwnAccountFeed(net, isMore = false) {
      const feedWrap = $("profileActiveFeed");
      const q = new URLSearchParams();
      if (profileCursors[net]) q.set("cursor_" + net, profileCursors[net]);
      try {
        const d = await api("/api/profile/feed?" + q.toString());
        profileCursors = d.cursors || {};
        const newItems = (d.items || []).filter(it => it.network === net);
        if (!isMore) feedWrap.replaceChildren();
        if (!newItems.length && !isMore) {
          feedWrap.replaceChildren(el("div", "empty", t("feed.empty_profile")));
        } else {
          for (const it of newItems) feedWrap.append(postCard(it));
        }
        renderLoadMore(feedWrap, profileCursors, () => loadOwnAccountFeed(net, true));
      } catch (e) {
        feedWrap.append(el("div", "banner", "Erro ao carregar publicações: " + e.message));
      }
    }

    function renderSingleProfileCard(p, isOwn = false) {
      const card = el("div", "profile-card single");
      card.dataset.net = p.network;

      const banner = el("div", "profile-banner");
      if (p.banner) {
        banner.style.backgroundImage = `url("${p.banner}")`;
      }
      card.append(banner);

      const body = el("div", "profile-card-body");
      const top = el("div", "profile-card-top");
      const av = p.avatar ? el("img", "profile-avatar") : el("div", "profile-avatar ph");
      if (p.avatar) {
        av.src = su(p.avatar) || "";
        av.alt = p.name || "";
        av.loading = "lazy";
        av.decoding = "async";
      }
      const badgeWrap = el("div", "profile-card-net");
      badgeWrap.append(netBadge(p.network));
      top.append(av, badgeWrap);
      body.append(top);

      const info = el("div", "profile-info");
      const nameRow = el("div", "profile-name-row");
      const bName = el("b", "profile-name");
      if (p.name_html) bName.innerHTML = p.name_html;
      else bName.textContent = p.name;
      nameRow.append(bName);

      const isSelf = isOwn || Boolean(p.is_self);
      let actionsRight = null;
      if (isSelf) {
        const star = el("span", "star-badge");
        star.title = t("profile.your_account");
        nameRow.append(star);
      } else {
        actionsRight = el("div", "profile-actions-right");

        const followBtn = el("button", p.is_following ? "btn-following" : "btn-follow");
        followBtn.type = "button";
        followBtn.dataset.net = p.network || "";
        followBtn.textContent = p.is_following ? t("profile.following") : t("profile.follow");
        followBtn.onmouseenter = () => {
          if (p.is_following) {
            followBtn.textContent = t("profile.unfollow");
            followBtn.classList.add("danger-hover");
          }
        };
        followBtn.onmouseleave = () => {
          if (p.is_following) {
            followBtn.textContent = t("profile.following");
            followBtn.classList.remove("danger-hover");
          }
        };
        followBtn.onclick = async (e) => {
          e.stopPropagation();
          await toggleFollow(p, followBtn, card);
        };
        actionsRight.append(followBtn);

        if (p.url) {
          const linkExt = el("a", "btn-profile-ext", t("profile.view_on_web"));
          linkExt.href = su(p.url) || "#";
          linkExt.target = "_blank";
          linkExt.rel = "opener";
          actionsRight.append(linkExt);
        }

        const msgBtn = el("button", "btn-profile-ext");
        msgBtn.type = "button";
        msgBtn.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-message" /></svg>`;
        msgBtn.append(el("span", "", t("messages.title") || "Mensagem"));
        msgBtn.onclick = (e) => {
          e.stopPropagation();
          closeUserProfileModal();
          openNewConvoModal(p.handle || p.raw_handle || p.id || p.did, p.network);
        };
        actionsRight.append(msgBtn);

        const targetMuteHandle = p.handle || p.raw_handle;
        if (targetMuteHandle) {
          const updateMuteLabel = (btn) => {
            const muted = isUserMuted(targetMuteHandle);
            const label = muted
              ? (currentLang === "en" ? "Muted" : "Silenciado")
              : (currentLang === "en" ? "Mute" : "Silenciar");
            btn.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-volume-off" /></svg>`;
            btn.append(el("span", "", label));
          };
          const muteBtn = el("button", "btn-profile-ext");
          muteBtn.type = "button";
          updateMuteLabel(muteBtn);
          muteBtn.onclick = (e) => {
            e.stopPropagation();
            toggleMuteUser(targetMuteHandle);
            updateMuteLabel(muteBtn);
          };
          actionsRight.append(muteBtn);
        }
      }

      const handle = el("div", "profile-handle", p.handle);
      info.append(nameRow, handle);
      if (actionsRight) info.append(actionsRight);

      if (p.bio) {
        const bio = el("div", "profile-bio");
        bio.innerHTML = p.bio;
        info.append(bio);
      }

      const stats = el("div", "profile-stats");
      const sPosts = el("span");
      sPosts.innerHTML = `<b>${p.posts_count != null ? p.posts_count : 0}</b> ` + t("profile.posts_stat");
      const sFollowing = el("span");
      sFollowing.innerHTML = `<b>${p.following != null ? p.following : 0}</b> ` + t("profile.following_stat");
      const sFollowers = el("span");
      sFollowers.innerHTML = `<b class="profile-followers-count">${p.followers != null ? p.followers : 0}</b> ` + t("profile.followers_stat");
      stats.append(sPosts, sFollowing, sFollowers);
      info.append(stats);

      body.append(info);
      card.append(body);
      return card;
    }

    async function toggleFollow(p, btn, card) {
      const nextAction = p.is_following ? "unfollow" : "follow";
      btn.disabled = true;
      const prevText = btn.textContent;
      btn.textContent = t("profile.following_action");

      try {
        const res = await api("/api/follow", {
          network: p.network,
          action: nextAction,
          actor: p.network === "bluesky" ? (p.did || p.handle) : (p.id || p.handle),
          follow_uri: p.follow_uri
        });
        if (!res || res.error || !res.ok) {
          showAppAlert(t("profile.follow_err", { err: (res && res.error) || "Erro de comunicação." }));
          btn.disabled = false;
          btn.textContent = prevText;
          return;
        }
        p.is_following = Boolean(res.following);
        if (res.follow_uri) p.follow_uri = res.follow_uri;
        else if (!p.is_following) p.follow_uri = null;

        if (p.followers != null) {
          p.followers = Math.max(0, p.followers + (p.is_following ? 1 : -1));
          const followersEl = card ? card.querySelector(".profile-followers-count") : null;
          if (followersEl) followersEl.textContent = p.followers;
        }

        btn.className = p.is_following ? "btn-following" : "btn-follow";
        btn.dataset.net = p.network || "";
        btn.textContent = p.is_following ? t("profile.following") : t("profile.follow");
        btn.classList.remove("danger-hover");
        btn.disabled = false;
      } catch (err) {
        showAppAlert(t("profile.follow_err", { err: err.message }));
        btn.disabled = false;
        btn.textContent = prevText;
      }
    }

    let userProfileModalCursor = null;
    let userProfileModalItems = [];
    let userProfileModalTab = "posts";
    let activeModalActor = null;
    let activeModalNet = null;

    function setUserProfileModalTab(tabName) {
      userProfileModalTab = tabName || "posts";
      document.querySelectorAll("#userProfileModalTabs .filter-pill").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.profTab === userProfileModalTab);
      });
      const feedWrap = $("userProfileModalFeed");
      if (feedWrap && (userProfileModalItems.length || userProfileModalCursor !== null)) {
        renderUserProfileModalFeed(feedWrap);
      }
    }

    function renderUserProfileModalFeed(feedWrap) {
      if (!feedWrap) return;
      cleanupFeedMedia(feedWrap);
      feedWrap.replaceChildren();
      const filtered = userProfileModalItems.filter(it => {
        if (userProfileModalTab === "replies") return Boolean(it.reply_to);
        if (userProfileModalTab === "media") {
          return Array.isArray(it.media) && it.media.some(m => m && (m.type === "image" || m.type === "video" || m.type === "gifv"));
        }
        return !it.reply_to;
      });
      if (!filtered.length) {
        feedWrap.append(el("div", "empty", t("feed.empty_user_profile")));
      } else {
        for (const it of filtered) feedWrap.append(postCard(it));
      }
      if (userProfileModalCursor) {
        const wrap = el("div", "more-wrap");
        wrap.style.textAlign = "center";
        wrap.style.padding = "20px 0";
        const btn = el("button", "ghost", t("profile.load_more_posts"));
        btn.onclick = async () => {
          btn.disabled = true;
          btn.textContent = t("actions.loading");
          await loadModalAuthorFeed(feedWrap, true);
        };
        wrap.append(btn);
        feedWrap.append(wrap);
      }
    }

    async function openUserProfile(network, actor) {
      if (!network || !actor) return;
      try { actor = decodeURIComponent(actor); } catch (_) { }
      activeModalNet = network;
      activeModalActor = actor;
      userProfileModalCursor = null;
      userProfileModalItems = [];
      userProfileModalTab = "posts";
      document.querySelectorAll("#userProfileModalTabs .filter-pill").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.profTab === "posts");
      });

      const overlay = $("userProfileOverlay");
      const titleEl = $("userProfileModalTitle");
      const cardWrap = $("userProfileModalCard");
      const feedWrap = $("userProfileModalFeed");
      const modalBody = $("userProfileModalBody");

      if (!overlay) return;
      rememberModalFocus();
      overlay.hidden = false;
      document.body.style.overflow = "hidden";

      if (modalBody) modalBody.scrollTo({ top: 0, behavior: "instant" });
      if (titleEl) titleEl.textContent = actor.startsWith("did:") ? "Perfil" : actor;
      if (cardWrap) cardWrap.replaceChildren(el("div", "empty", t("feed.loading_profile")));
      if (feedWrap) feedWrap.replaceChildren();

      try {
        const profRes = await api("/api/user_profile?network=" + encodeURIComponent(network) + "&actor=" + encodeURIComponent(actor));
        if (activeModalActor !== actor) return;
        if (profRes.error) {
          if (cardWrap) cardWrap.replaceChildren(el("div", "banner", LABEL[network] + ": " + profRes.error));
          return;
        }
        const prof = profRes.profile;
        if (prof && (prof.name || prof.handle)) {
          if (titleEl) titleEl.textContent = prof.name || prof.handle;
        }
        if (cardWrap) cardWrap.replaceChildren(renderSingleProfileCard(prof, false));

        if (feedWrap) {
          feedWrap.replaceChildren(el("div", "empty", t("feed.loading_posts")));
          await loadModalAuthorFeed(feedWrap);
        }
      } catch (err) {
        if (activeModalActor === actor && cardWrap) {
          cardWrap.replaceChildren(el("div", "banner", t("feed.error_loading_profile", { err: err.message })));
        }
      }
    }

    async function loadModalAuthorFeed(feedWrap, isMore = false) {
      const q = new URLSearchParams({
        network: activeModalNet,
        actor: activeModalActor
      });
      if (userProfileModalCursor) q.set("cursor", userProfileModalCursor);

      try {
        const d = await api("/api/user_feed?" + q.toString());
        if (activeModalActor !== q.get("actor")) return;
        userProfileModalCursor = d.cursor || null;
        const items = d.items || [];
        if (!isMore) {
          userProfileModalItems = [];
        }
        for (const it of items) userProfileModalItems.push(it);
        renderUserProfileModalFeed(feedWrap);
      } catch (err) {
        feedWrap.append(el("div", "banner", t("feed.error_loading_posts", { err: err.message })));
      }
    }

    function closeUserProfileModal() {
      const overlay = $("userProfileOverlay");
      if (overlay) {
        pauseVideosIn(overlay);
        overlay.hidden = true;
      }
      restoreModalFocus();
      activeModalActor = null;
      activeModalNet = null;
      userProfileModalCursor = null;
    }

    function returnFromProfileDetail() {
      activeProfileActor = null;
      activeProfileNet = null;
      activeProfileMode = "hub";
      $("profileDetailView").hidden = true;
      $("panelHubView").hidden = false;
      updateProfileTitle(t("tabs.profile"));
    }

    function closeUserProfile() {
      returnFromProfileDetail();
    }

    function refreshAllFeeds() {
      load();
      loadNotifs();
      loadExplore();
      refreshProfileView();
    }

    function refreshProfileView() {
      if (activeProfileMode === "account") {
        loadProfile(true).then(() => {
          if (profileData && profileData[activeProfileNet]) viewOwnAccount(activeProfileNet);
        });
      } else {
        loadProfile(true);
      }
    }

    let conversations = [];
    let activeConvo = null;
    let convoFilterNet = "all";
    let startConvoNet = "bluesky";

    function updateMessagesBadge(count) {
      const unreadCount = Number(count) || 0;
      if ($("messagesBadge")) $("messagesBadge").hidden = !unreadCount;
      if ($("messagesBadgeCount")) $("messagesBadgeCount").textContent = unreadCount > 99 ? "99+" : unreadCount;
      if ($("sideMessagesBadge")) $("sideMessagesBadge").hidden = !unreadCount;
      if ($("sideMessagesBadgeCount")) $("sideMessagesBadgeCount").textContent = unreadCount > 99 ? "99+" : unreadCount;
      if ($("deckMessagesBadge")) $("deckMessagesBadge").hidden = !unreadCount;
      if ($("deckMessagesBadgeCount")) $("deckMessagesBadgeCount").textContent = unreadCount > 99 ? "99+" : unreadCount;
    }

    let _prevDmUnread = null;

    let _convosLoading = false;
    async function loadConversations(silent = false) {
      if (_convosLoading) return;
      _convosLoading = true;
      try {
        const res = await api("/api/conversations");
        if (!res) return;
        if (res.error) {
          if (!silent) {
            const errBox = $("convoErrors");
            if (errBox) {
              errBox.replaceChildren();
              errBox.append(el("div", "banner", res.error === "not found" ? "O servidor local MastoSky precisa de ser reiniciado para carregar as conversas (Ctrl+C e python3 app.py)." : res.error));
            }
          }
          return;
        }
        conversations = res.conversations || [];
        const newUnread = res.total_unread || 0;
        if (silent && typeof _prevDmUnread === "number" && newUnread > _prevDmUnread && notifSoundEnabled) {
          playSpatialSound("dm");
        }
        _prevDmUnread = newUnread;
        updateMessagesBadge(newUnread);

        const errBox = $("convoErrors");
        if (errBox) {
          errBox.replaceChildren();
          if (res.errors && Object.keys(res.errors).length) {
            for (const [net, errText] of Object.entries(res.errors)) {
              errBox.append(el("div", "banner", `${LABEL[net] || net}: ${errText}`));
            }
          }
        }
        if (!activeConvo) {
          renderConversationList();
        }
      } catch (err) {
        if (!silent) {
          const errBox = $("convoErrors");
          if (errBox) {
            errBox.replaceChildren();
            errBox.append(el("div", "banner", t("messages.err_load") + " " + err.message));
          }
        }
      } finally {
        _convosLoading = false;
      }
    }

    function renderConversationList() {
      const listEl = $("convoList");
      if (!listEl) return;
      listEl.replaceChildren();

      const filtered = convoFilterNet === "all"
        ? conversations
        : conversations.filter(c => c.network === convoFilterNet);

      if (!filtered.length) {
        const emptyWrap = el("div", "empty");
        emptyWrap.style.padding = "40px 16px";
        emptyWrap.style.textAlign = "center";
        emptyWrap.innerHTML = `
      <div style="margin-bottom:10px">
        <svg class="ico" style="width:38px;height:38px;color:var(--muted)"><use href="#i-message"/></svg>
      </div>
      <div style="font-weight:600;font-size:14px;color:var(--ink);margin-bottom:6px">${t("messages.no_convos")}</div>
      <div style="font-size:12.5px;color:var(--muted);max-width:280px;margin:0 auto;line-height:1.4">${t("messages.no_convos_sub")}</div>
    `;
        listEl.append(emptyWrap);
        return;
      }

      filtered.forEach(c => {
        const card = el("div", "convo-card" + (c.unread ? " is-unread" : ""));
        card.onclick = () => openConvo(c);

        const avWrap = el("div", "convo-avatar-wrap");
        if (c.peer && c.peer.avatar) {
          const img = el("img", "convo-avatar");
          img.src = su(c.peer.avatar) || "";
          img.alt = "";
          img.loading = "lazy";
          img.decoding = "async";
          avWrap.append(img);
        } else {
          const ph = el("div", "convo-avatar ph");
          ph.style.display = "grid";
          ph.style.placeItems = "center";
          ph.style.background = "var(--surface-2)";
          ph.innerHTML = `<svg class="ico" style="width:20px;height:20px;color:var(--muted)"><use href="#i-user"/></svg>`;
          avWrap.append(ph);
        }

        const body = el("div", "convo-body");
        const top = el("div", "convo-top");
        const peerName = el("div", "convo-peer-name", (c.peer && c.peer.name) || (c.peer && c.peer.handle) || "Utilizador");
        const net = c.network === "bluesky" || c.network === "mastodon" ? netBadge(c.network) : null;
        if (net) net.classList.add("convo-net-badge");
        const timeEl = el("div", "convo-time", c.last_time ? ago(c.last_time) : "");
        if (net) top.append(peerName, net, timeEl);
        else top.append(peerName, timeEl);

        const btm = el("div", "convo-bottom");
        const snip = el("div", "convo-snippet", c.last_text || "...");
        btm.append(snip);

        if (c.unread) {
          const dot = el("span", "convo-unread-dot");
          dot.title = "Nova mensagem";
          btm.append(dot);
        }

        body.append(top, btm);
        card.append(avWrap, body);
        listEl.append(card);
      });
    }

    async function openConvo(c) {
      activeConvo = c;
      if ($("convoListView")) $("convoListView").hidden = true;
      if ($("convoThreadView")) $("convoThreadView").hidden = false;

      const nameEl = $("convoPeerName");
      const handleEl = $("convoPeerHandle");
      const avEl = $("convoPeerAvatar");
      const badgeEl = $("convoPeerNetBadge");

      if (nameEl) nameEl.textContent = (c.peer && c.peer.name) || (c.peer && c.peer.handle) || "";
      if (handleEl) handleEl.textContent = (c.peer && c.peer.handle) || "";
      if (avEl) {
        avEl.src = (c.peer && su(c.peer.avatar)) || "";
        avEl.style.display = (c.peer && c.peer.avatar) ? "block" : "none";
      }
      if (badgeEl) {
        badgeEl.style.setProperty("--c", c.network === "bluesky" ? "#0085FF" : "#6364FF");
        badgeEl.innerHTML = `<svg><use href="${c.network === 'bluesky' ? '#i-brand-bsky' : '#i-brand-masto'}"/></svg>`;
      }

      const peerInfoEl = $("convoPeerInfo");
      if (peerInfoEl) {
        const peerActor = c.peer && (c.peer.did || c.peer.id || c.peer.handle);
        const peerLabel = (c.peer && (c.peer.name || c.peer.handle)) || "";
        peerInfoEl.title = peerLabel ? t("post.view_profile", { name: peerLabel }) : "";
        peerInfoEl.setAttribute("role", "button");
        peerInfoEl.tabIndex = 0;
        const openPeer = (e) => {
          e.stopPropagation();
          if (peerActor) openUserProfile(c.network, peerActor);
        };
        peerInfoEl.onclick = openPeer;
        peerInfoEl.onkeydown = (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openPeer(e);
          }
        };
      }

      const feed = $("convoMessagesFeed");
      if (feed) {
        feed.replaceChildren();
        feed.append(el("div", "empty", t("messages.loading")));
      }

      if (c.unread) {
        c.unread = false;
        c.unread_count = 0;
        const totalUnread = conversations.filter(x => x.unread).length;
        updateMessagesBadge(totalUnread);
        api("/api/conversation/read", { network: c.network, convo_id: c.id }).catch(() => { });
      }

      try {
        const res = await api(`/api/conversation?network=${encodeURIComponent(c.network)}&id=${encodeURIComponent(c.id)}`);
        if (!res || !feed) return;
        feed.replaceChildren();
        const msgs = res.messages || [];
        if (!msgs.length) {
          feed.append(el("div", "empty", t("messages.empty_thread")));
        } else {
          msgs.forEach(m => {
            const wrap = el("div", "msg-bubble-wrap " + (m.is_own ? "is-own" : "is-peer"));
            const bubble = el("div", "msg-bubble");
            if (m.html) bubble.innerHTML = m.html;
            else bubble.textContent = m.text;
            const timeEl = el("div", "msg-time", m.time ? ago(m.time) : "");
            if (m.time) timeEl.title = fullDateStr(m.time);
            wrap.append(bubble, timeEl);
            feed.append(wrap);
          });
          feed.scrollTop = feed.scrollHeight;
        }
      } catch (err) {
        if (feed) {
          feed.replaceChildren();
          feed.append(el("div", "banner", t("messages.err_load") + " " + err.message));
        }
      }

      setTimeout(() => {
        const inp = $("convoMessageInput");
        if (inp) inp.focus();
      }, 100);
    }

    function closeConvoThread() {
      activeConvo = null;
      if ($("convoThreadView")) $("convoThreadView").hidden = true;
      if ($("convoListView")) $("convoListView").hidden = false;
      renderConversationList();
    }

    async function sendCurrentConvoMessage() {
      if (!activeConvo) return;
      const inp = $("convoMessageInput");
      const sendBtn = $("convoSendBtn");
      const text = (inp ? inp.value : "").trim();
      if (!text) return;

      if (inp) inp.disabled = true;
      if (sendBtn) sendBtn.disabled = true;

      try {
        const payload = {
          network: activeConvo.network,
          convo_id: activeConvo.id,
          text: text,
          recipient: activeConvo.peer ? (activeConvo.peer.handle || activeConvo.peer.id) : null,
          last_msg_id: activeConvo.last_status_id
        };
        const res = await api("/api/conversation/send", payload);
        if (!res || !res.ok) {
          throw new Error((res && res.error) || "Falha no envio.");
        }

        const feed = $("convoMessagesFeed");
        if (feed) {
          const emptyEl = feed.querySelector(".empty");
          if (emptyEl) emptyEl.remove();
          const wrap = el("div", "msg-bubble-wrap is-own");
          const bubble = el("div", "msg-bubble");
          bubble.textContent = text;
          const timeEl = el("div", "msg-time", t("time.now"));
          timeEl.title = fullDateStr(new Date().toISOString());
          wrap.append(bubble, timeEl);
          feed.append(wrap);
          feed.scrollTop = feed.scrollHeight;
        }

        activeConvo.last_text = text;
        activeConvo.last_time = new Date().toISOString();
        if (inp) {
          inp.value = "";
          inp.disabled = false;
          inp.focus();
        }
        if (sendBtn) sendBtn.disabled = false;
      } catch (err) {
        showAppAlert(t("messages.err_send", { err: err.message }));
        if (inp) {
          inp.disabled = false;
          inp.focus();
        }
        if (sendBtn) sendBtn.disabled = false;
      }
    }

    function openNewConvoModal(prefillRecipient = "", prefillNet = "bluesky") {
      const overlay = $("newConvoModalOverlay");
      if (!overlay) return;
      setStartConvoNet(prefillNet);
      if ($("newConvoRecipientInput")) $("newConvoRecipientInput").value = prefillRecipient || "";
      if ($("newConvoTextInput")) $("newConvoTextInput").value = "";
      if ($("newConvoMsg")) $("newConvoMsg").textContent = "";
      overlay.hidden = false;
      setTimeout(() => {
        if (prefillRecipient && $("newConvoTextInput")) $("newConvoTextInput").focus();
        else if ($("newConvoRecipientInput")) $("newConvoRecipientInput").focus();
      }, 100);
    }

    function closeNewConvoModal() {
      const overlay = $("newConvoModalOverlay");
      if (overlay) overlay.hidden = true;
    }

    function setStartConvoNet(net) {
      startConvoNet = net;
      const btnB = $("btnStartNetBsky");
      const btnM = $("btnStartNetMasto");
      if (btnB) btnB.classList.toggle("active", net === "bluesky");
      if (btnM) btnM.classList.toggle("active", net === "mastodon");
    }

    async function submitStartConvo() {
      const recInp = $("newConvoRecipientInput");
      const txtInp = $("newConvoTextInput");
      const submitBtn = $("newConvoSubmitBtn");
      const msgEl = $("newConvoMsg");

      const recipient = (recInp ? recInp.value : "").trim();
      const text = (txtInp ? txtInp.value : "").trim();
      if (!recipient || !text) return;

      if (submitBtn) submitBtn.disabled = true;
      if (msgEl) {
        msgEl.className = "msg";
        msgEl.textContent = t("messages.sending");
      }

      try {
        const res = await api("/api/conversation/start", {
          network: startConvoNet,
          recipient: recipient,
          text: text
        });
        if (!res || !res.ok) {
          throw new Error((res && res.error) || "Falha ao iniciar conversa.");
        }
        closeNewConvoModal();
        setTab("messages");
        await loadConversations();
        if (res.convo_id) {
          const match = conversations.find(c => c.id === res.convo_id);
          if (match) openConvo(match);
        }
      } catch (err) {
        if (msgEl) {
          msgEl.className = "msg err";
          msgEl.textContent = err.message;
        }
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    }

    function initConvoEvents() {
      document.querySelectorAll("#msgNetFilters .filter-pill").forEach(btn => {
        btn.onclick = () => {
          document.querySelectorAll("#msgNetFilters .filter-pill").forEach(b => b.classList.toggle("active", b === btn));
          convoFilterNet = btn.dataset.msgNet || "all";
          renderConversationList();
        };
      });
    }

    function getSingleTabPanel(tabName) {
      const map = {
        timeline: "pTimeline",
        explore: "pExplore",
        search: "pSearch",
        saved: "pSaved",
        notifs: "pNotifs",
        messages: "pMessages",
        lists: "pLists",
        profile: "pProfile"
      };
      return map[tabName] ? $(map[tabName]) : null;
    }

    function selectTabOrScrollTop(targetTab) {
      if (viewMode === "single" && tab === targetTab) {
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      setTab(targetTab);
    }

    function setTab(newTab, isInit = false) {
      if (!isInit && viewMode === "single" && typeof tab !== "undefined" && tab) {
        const prevPanel = getSingleTabPanel(tab);
        if (prevPanel && !prevPanel.hidden && tab !== newTab) {
          pauseVideosIn(prevPanel);
        }
        if (!prevPanel || !prevPanel.hidden) {
          tabScrolls[tab] = {
            scrollY: window.scrollY,
            anchor: prevPanel ? captureScrollAnchor(tab, prevPanel) : null
          };
        }
      }
      tab = newTab;
      if (viewMode === "deck") {
        if (!isInit && !deckColumns.includes(newTab) && ALL_DECK_COLS.includes(newTab)) {
          addDeckColumn(newTab);
        }
        const colMap = {
          timeline: "colTimeline",
          explore: "colExplore",
          search: "colSearch",
          saved: "colSaved",
          notifs: "colNotifs",
          messages: "colMessages",
          lists: "colLists",
          profile: "colProfile"
        };
        const colId = colMap[newTab];
        if (colId && $(colId) && deckColumns.includes(newTab)) {
          $(colId).hidden = false;
          if (!isInit) {
            $(colId).scrollIntoView({ behavior: "smooth", inline: "start" });
          }
        }
        activeDeckCol = deckColumns.includes(newTab) ? newTab : (deckColumns[0] || newTab);
        updateActiveDeckColUI();
        if (newTab === "saved" && deckColumns.includes("saved")) renderSavedFeed();
        if (newTab === "lists" && deckColumns.includes("lists")) {
          if (!availableLists.length) loadAvailableLists().then(() => loadSelectedListFeed());
          else if (!listsItems.length) loadSelectedListFeed();
        }
        if (newTab === "messages" && deckColumns.includes("messages")) {
          if (!conversations.length) loadConversations();
          else renderConversationList();
        }
      } else {
        $("pTimeline").hidden = newTab !== "timeline";
        $("pExplore").hidden = newTab !== "explore";
        $("pSearch").hidden = newTab !== "search";
        if ($("pSaved")) $("pSaved").hidden = newTab !== "saved";
        $("pNotifs").hidden = newTab !== "notifs";
        if ($("pMessages")) $("pMessages").hidden = newTab !== "messages";
        if ($("pLists")) $("pLists").hidden = newTab !== "lists";
        $("pProfile").hidden = newTab !== "profile";
        ["Timeline", "Explore", "Search", "Saved", "Notifs", "Lists", "Profile"].forEach(c => {
          const th = $("thread" + c);
          if (th) { th.hidden = true; th.replaceChildren(); }
          if (typeof threadHistory !== "undefined") threadHistory[c.toLowerCase()] = [];
        });
        if (newTab === "saved") renderSavedFeed();
        if (newTab === "lists") {
          if (!availableLists.length) loadAvailableLists().then(() => loadSelectedListFeed());
          else if (!listsItems.length) loadSelectedListFeed();
        }
        if (newTab === "messages") {
          if (!conversations.length) loadConversations();
          else renderConversationList();
        }
      }
      document.querySelectorAll(".tab").forEach(b => b.setAttribute("aria-selected", b.dataset.tab === newTab));
      document.querySelectorAll(".side-nav-btn[data-tab]").forEach(b => {
        b.classList.toggle(
          "active",
          b.dataset.tab === newTab || (isCompactMobileViewport() && newTab === "explore" && b.dataset.tab === "search")
        );
      });
      if ($("mobileHeaderSavedBtn")) $("mobileHeaderSavedBtn").classList.toggle("active", newTab === "saved");
      if ($("topNavWrap")) $("topNavWrap").classList.remove("header-hidden");
      seenBefore = localStorage.getItem("notifSeen") || seenBefore;
      if (newTab === "explore" && !exploreItems.length) loadExplore();
      if (newTab === "profile" && !profileLoaded) loadProfile();
      if (newTab === "notifs" && (!notifs || Date.now() - lastNotifPollAt >= 15000)) {
        loadNotifs();
      }
      if (newTab === "search" && (viewMode !== "deck" || deckColumns.includes("search"))) {
        setTimeout(() => {
          const inp = $("searchInput");
          if (inp) {
            try { inp.focus({ preventScroll: true }); } catch (_) { inp.focus(); }
          }
        }, 50);
      }
      renderNotifs(); updateBadge();
      history.replaceState(null, "", "#" + newTab);
      if (!isInit && viewMode === "single") {
        const saved = tabScrolls[newTab];
        const targetPanel = getSingleTabPanel(newTab);
        if (saved && typeof saved === "object") {
          if (saved.anchor && targetPanel && !saved.anchor.atTop && saved.anchor.key) {
            restoreScrollAnchor(newTab, targetPanel, saved.anchor);
          } else {
            window.scrollTo(0, Math.max(0, saved.scrollY || 0));
          }
        } else if (typeof saved === "number") {
          window.scrollTo(0, Math.max(0, saved));
        } else {
          window.scrollTo(0, 0);
        }
      }
    }
    document.querySelectorAll(".tab").forEach(b => b.onclick = () => selectTabOrScrollTop(b.dataset.tab));
    document.querySelectorAll("#notifFilterPills .filter-pill").forEach(p => {
      p.onclick = () => setNotifFilter(p.dataset.notifFilter);
    });

    let threadIt = null;
    let activeThreadColId = "timeline";
    let colScrolls = {};
    let threadHistory = {};
    let deckThreadHistory = [];

    function getActiveColId(it) {
      if (viewMode === "single") return tab || "timeline";
      const el = window.event?.target;
      if (el) {
        const col = el.closest(".deck-col");
        if (col && col.dataset.col) return col.dataset.col;
      }
      return tab || "timeline";
    }

    function closeModalsForNavigation() {
      if ($("catchUpOverlay") && !$("catchUpOverlay").hidden) closeCatchUpModal();
      if ($("userProfileOverlay") && !$("userProfileOverlay").hidden) closeUserProfileModal();
      if ($("readerOverlay") && !$("readerOverlay").hidden) closeReaderModal();
    }

    function renderThreadErrorBanner(it, errText, originEl) {
      let cleanErr = String(errText || "").trim();
      if (/<[a-z][\s\S]*>/i.test(cleanErr)) {
        cleanErr = cleanErr.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
      }
      const box = el("div", "banner");
      box.style.display = "flex";
      box.style.flexDirection = "column";
      box.style.gap = "10px";
      box.style.alignItems = "flex-start";
      const netLabel = (it && it.network && LABEL[it.network]) ? LABEL[it.network] + ": " : "";
      box.append(el("span", "", netLabel + (cleanErr || t("feed.error_server"))));
      const retryBtn = el("button", "ghost-sm", t("cross_post.retry"));
      retryBtn.type = "button";
      retryBtn.onclick = () => openThread(it, false, originEl);
      box.append(retryBtn);
      return box;
    }

    async function openThread(it, keep, originEl) {
      closeModalsForNavigation();

      const postKey = getPostKey(it);

      // MODO DECK: Abre coluna dedicada lateral de conversa ao lado do feed de origem
      if (viewMode === "deck") {
        const colThread = $("colThread");
        const threadBody = $("colThreadBody");
        const threadContent = $("deckThreadContent");
        const backBtn = $("deckThreadBackBtn");
        if (!colThread || !threadContent) return;

        // Remove destaque anterior e aplica na publicação atual em foco
        document.querySelectorAll(".post.is-thread-active").forEach(el => el.classList.remove("is-thread-active"));
        let clickedPost = originEl?.closest?.(".post") || window.event?.target?.closest?.(".post");
        if (!clickedPost && postKey) {
          try {
            clickedPost = document.querySelector(`.deck-col:not(#colThread) .post[data-post-key="${CSS.escape(postKey)}"]`);
          } catch (_) { }
        }
        if (clickedPost && !clickedPost.closest("#colThread")) {
          clickedPost.classList.add("is-thread-active");
        }

        // Identifica a coluna de origem e posiciona a coluna de conversa imediatamente ao lado dela
        let sourceCol = clickedPost?.closest?.(".deck-col:not(#colThread)") || originEl?.closest?.(".deck-col:not(#colThread)") || window.event?.target?.closest?.(".deck-col:not(#colThread)");
        if (!sourceCol) {
          const colId = getActiveColId(it);
          const capCol = colId === "compose" ? "Compose" : (colId.charAt(0).toUpperCase() + colId.slice(1));
          sourceCol = $("col" + capCol) || $("colTimeline");
        }
        if (sourceCol && sourceCol.parentElement && sourceCol.nextElementSibling !== colThread) {
          const savedScrollMap = new Map();
          $("deckContainer")?.querySelectorAll(".deck-col-body").forEach(b => savedScrollMap.set(b, b.scrollTop));
          sourceCol.after(colThread);
          savedScrollMap.forEach((st, b) => { b.scrollTop = st; });
        }
        colThread.style.order = "";

        // Histórico de navegação dentro da coluna de conversa
        if (!keep) {
          if (!colThread.hidden && threadIt && threadIt !== it) {
            deckThreadHistory.push(threadIt);
          } else {
            deckThreadHistory = [];
          }
        }
        if (backBtn) {
          backBtn.style.display = deckThreadHistory.length > 0 ? "inline-flex" : "none";
        }

        threadIt = it;
        colThread.hidden = false;
        activeDeckCol = "thread";
        updateActiveDeckColUI();
        flushDeckHitTestLayers();

        if (!keep) {
          threadContent.replaceChildren();
          if (it && (it.html || it.text || it.name)) {
            threadContent.append(postCard(it, { focus: true }));
          }
          threadContent.append(el("div", "empty", t("feed.loading_thread")));
          if (threadBody) threadBody.scrollTop = 0;
          colThread.scrollIntoView({ behavior: "smooth", inline: "nearest" });
        }

        let d;
        try {
          const net = it.network || (it.url && it.url.includes("bsky.app") ? "bluesky" : "mastodon");
          const ref = it.ref || (it.url ? { url: it.url } : {});
          d = await api("/api/thread", { network: net, ref: ref });
        } catch (e) {
          d = { error: t("feed.error_server") };
        }

        if (threadIt !== it) return;

        threadContent.replaceChildren();
        if (d.error) {
          threadContent.append(renderThreadErrorBanner(it, d.error, originEl));
          return;
        }
        if (d.ancestors && d.ancestors.length) {
          const chain = el("div", "chain");
          d.ancestors.forEach(a => chain.append(postCard(a)));
          threadContent.append(chain);
        }
        const focus = postCard(d.focus, { focus: true });
        threadContent.append(focus);
        const kids = (list, depth) => {
          const w = el("div", depth < 4 ? "kids" : "kids flat");
          list.forEach(r => {
            w.append(postCard(r));
            if (r.children && r.children.length) w.append(kids(r.children, depth + 1));
          });
          return w;
        };
        threadContent.append(d.replies && d.replies.length ? kids(d.replies, 0) : el("div", "empty", t("feed.empty_replies")));

        if (!keep && d.ancestors && d.ancestors.length) {
          focus.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
        return;
      }

      // MODO COLUNA ÚNICA: substitui a visualização no próprio feed com botão Voltar e restauração de scroll
      const colId = keep ? (activeThreadColId || "timeline") : (originEl?.closest?.(".deck-col")?.dataset?.col || getActiveColId(it));
      activeThreadColId = colId;
      const capCol = colId === "compose" ? "Profile" : (colId.charAt(0).toUpperCase() + colId.slice(1));
      const mainEl = $("p" + capCol);
      const threadEl = $("thread" + capCol);
      const bodyEl = $("col" + (colId === "compose" ? "Compose" : capCol) + "Body");

      if (!threadEl) return;

      if (!keep) {
        if (threadEl && !threadEl.hidden && threadIt && threadIt !== it) {
          if (!threadHistory[colId]) threadHistory[colId] = [];
          threadHistory[colId].push(threadIt);
        } else {
          threadHistory[colId] = [];
          colScrolls[colId] = (viewMode === "single" ? window.scrollY : (bodyEl ? bodyEl.scrollTop : 0));
        }
        if (viewMode === "single") {
          window.scrollTo(0, 0);
        } else if (bodyEl) {
          bodyEl.scrollTo({ top: 0, behavior: "smooth" });
        }
      }

      threadIt = it;

      if (colId === "compose") {
        if ($("deckComposeWrap")) $("deckComposeWrap").hidden = true;
      }
      if (mainEl) {
        pauseVideosIn(mainEl);
        mainEl.hidden = true;
      }
      threadEl.hidden = false;

      const back = el("button", "ghost back", t("actions.back"));
      back.onclick = () => closeColumnThread(colId);

      if (!keep) {
        $("topNavWrap")?.classList.remove("header-hidden");
        pauseVideosIn(threadEl);
        cleanupFeedMedia(threadEl);
        threadEl.replaceChildren(back);
        if (it && (it.html || it.text || it.name)) {
          threadEl.append(postCard(it, { focus: true }));
        }
        threadEl.append(el("div", "empty", t("feed.loading_thread")));
      }

      let d;
      try {
        const net = it.network || (it.url && it.url.includes("bsky.app") ? "bluesky" : "mastodon");
        const ref = it.ref || (it.url ? { url: it.url } : {});
        d = await api("/api/thread", { network: net, ref: ref });
      } catch (e) {
        d = { error: t("feed.error_server") };
      }

      if (threadIt !== it) return;

      pauseVideosIn(threadEl);
      cleanupFeedMedia(threadEl);
      threadEl.replaceChildren(back);
      if (d.error) {
        threadEl.append(renderThreadErrorBanner(it, d.error, originEl));
        return;
      }
      if (d.ancestors && d.ancestors.length) {
        const chain = el("div", "chain");
        d.ancestors.forEach(a => chain.append(postCard(a)));
        threadEl.append(chain);
      }
      const focus = postCard(d.focus, { focus: true });
      threadEl.append(focus);
      const kids = (list, depth) => {
        const w = el("div", depth < 4 ? "kids" : "kids flat");
        list.forEach(r => {
          w.append(postCard(r));
          if (r.children && r.children.length) w.append(kids(r.children, depth + 1));
        });
        return w;
      };
      threadEl.append(d.replies && d.replies.length ? kids(d.replies, 0) : el("div", "empty", t("feed.empty_replies")));

      if (!keep && d.ancestors && d.ancestors.length) {
        focus.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }

    function deckThreadBack() {
      if (deckThreadHistory.length > 0) {
        const prevIt = deckThreadHistory.pop();
        openThread(prevIt, false);
      } else {
        closeDeckThread();
      }
    }

    function closeDeckThread() {
      const colThread = $("colThread");
      if (colThread) {
        colThread.hidden = true;
        colThread.style.order = "";
        const content = $("deckThreadContent");
        if (content) {
          pauseVideosIn(content);
          cleanupFeedMedia(content);
          content.replaceChildren();
        }
      }
      document.querySelectorAll(".post.is-thread-active").forEach(el => el.classList.remove("is-thread-active"));
      threadIt = null;
      deckThreadHistory = [];
      if (activeDeckCol === "thread") {
        activeDeckCol = (typeof tab !== "undefined" && tab) ? tab : "timeline";
      }
      updateActiveDeckColUI();
      flushDeckHitTestLayers();
    }

    function closeColumnThread(colId) {
      if (threadHistory[colId] && threadHistory[colId].length > 0) {
        const prevIt = threadHistory[colId].pop();
        openThread(prevIt, false);
        return;
      }
      const capCol = colId === "compose" ? "Profile" : (colId.charAt(0).toUpperCase() + colId.slice(1));
      const mainEl = $("p" + capCol);
      const threadEl = $("thread" + capCol);
      const bodyEl = $("col" + (colId === "compose" ? "Compose" : capCol) + "Body");

      if (threadEl) {
        pauseVideosIn(threadEl);
        cleanupFeedMedia(threadEl);
        threadEl.hidden = true;
        threadEl.replaceChildren();
      }
      if (mainEl) mainEl.hidden = false;
      if (colId === "compose") {
        if ($("deckComposeWrap")) $("deckComposeWrap").hidden = false;
      }
      threadIt = null;
      threadHistory[colId] = [];

      const prevY = colScrolls[colId] || 0;
      if (viewMode === "single") {
        window.scrollTo(0, prevY);
      } else if (bodyEl) {
        bodyEl.scrollTo({ top: prevY, behavior: "smooth" });
      }
    }

    function closeThread() {
      if (viewMode === "deck") {
        closeDeckThread();
      } else if (activeThreadColId) {
        closeColumnThread(activeThreadColId);
      }
    }

    function updateNetToggleUI() {
      const btn = $("netToggleBtn");
      const ico = $("netToggleIcon");
      const txt = $("netToggleText");
      const sel = $("targetSelect");
      if (!btn || !ico || !sel) return;
      if (networks.length <= 1 || reply) {
        btn.hidden = true;
        return;
      }
      btn.hidden = false;
      const val = sel.value;
      if (val === "all") {
        ico.querySelector("use").setAttribute("href", "#i-net-both");
        if (txt) {
          txt.textContent = t("composer.net_badge_both");
          txt.style.color = "";
        }
        btn.title = t("composer.target_all");
      } else if (val === "mastodon") {
        ico.querySelector("use").setAttribute("href", "#i-net-masto");
        if (txt) {
          txt.textContent = "Mastodon";
          txt.style.color = "var(--net-mastodon, #6364FF)";
        }
        btn.title = t("composer.target_only_masto");
      } else if (val === "bluesky") {
        ico.querySelector("use").setAttribute("href", "#i-net-bsky");
        if (txt) {
          txt.textContent = "Bluesky";
          txt.style.color = "var(--net-bluesky, #0085FF)";
        }
        btn.title = t("composer.target_only_bsky");
      }
      btn.setAttribute("aria-label", btn.title);
    }

    function updateVisToggleUI() {
      const btn = $("visToggleBtn");
      const ico = $("visToggleIcon");
      const txt = $("visToggleText");
      const sel = $("mastoVisibility");
      if (!btn || !sel) return;
      const targets = selected();
      if (!targets.includes("mastodon") || reply) {
        btn.hidden = true;
        return;
      }
      btn.hidden = false;
      const val = sel.value || "public";
      if (ico && ico.querySelector("use")) {
        ico.querySelector("use").setAttribute("href", "#i-vis-" + val);
      }
      const visName = t("composer.vis_" + val) || val;
      if (txt) txt.textContent = visName;
      btn.title = t("composer.vis_label", { vis: visName });
      btn.setAttribute("aria-label", btn.title);
    }

    function buildTargets() {
      const sel = $("targetSelect");
      if (!sel) return;
      const currentVal = sel.value;
      sel.replaceChildren();
      sel.hidden = true;
      if (networks.length > 1) {
        const optAll = el("option", null, t("composer.target_all"));
        optAll.value = "all";
        sel.append(optAll);
        for (const n of networks) {
          const label = n === "bluesky" ? t("composer.target_only_bsky") : t("composer.target_only_masto");
          const opt = el("option", null, label);
          opt.value = n;
          sel.append(opt);
        }
        if (currentVal && Array.from(sel.options).some(o => o.value === currentVal)) {
          sel.value = currentVal;
        } else {
          sel.value = "all";
        }
      } else if (networks.length === 1) {
        const n = networks[0];
        const opt = el("option", null, LABEL[n]);
        opt.value = n;
        sel.append(opt);
        sel.value = n;
      }
      sel.onchange = update;
      updateNetToggleUI();
      updateVisToggleUI();
    }

    function selected() {
      if (reply) return [reply.network];
      const sel = $("targetSelect");
      if (!sel || !sel.value) return networks;
      if (sel.value === "all") return networks;
      return [sel.value];
    }

    async function processImage(file) {
      // Ler dados do ficheiro via FileReader (compatível com Safari/WebKit e Chromium para blobs de clipboard)
      const dataUrl = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(new Error("Falha ao ler o ficheiro de imagem."));
        r.readAsDataURL(file);
      });

      const isGif = (file.type === "image/gif") || (typeof dataUrl === "string" && dataUrl.startsWith("data:image/gif"));
      if (isGif) {
        if (file.size > 1000000) {
          throw new Error("O GIF " + (file.name ? `"${file.name}" ` : "") + "excede o limite de 1 MB.");
        }
        return { data: dataUrl, mime: "image/gif", alt: "", aspectRatio: null };
      }

      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          let { naturalWidth: w, naturalHeight: h } = img;
          const maxDim = 2000;
          let targetW = w || 800, targetH = h || 600;
          if (w > maxDim || h > maxDim) {
            if (w > h) {
              targetW = maxDim;
              targetH = Math.round((h * maxDim) / w);
            } else {
              targetH = maxDim;
              targetW = Math.round((w * maxDim) / h);
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext("2d");
          // Fundo branco para PNGs transparentes convertidos para JPEG
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          let quality = 0.85;
          let outUrl = canvas.toDataURL("image/jpeg", quality);
          if (outUrl.length > 1300000) {
            outUrl = canvas.toDataURL("image/jpeg", 0.7);
          }
          resolve({
            data: outUrl,
            mime: "image/jpeg",
            alt: "",
            aspectRatio: { width: targetW, height: targetH }
          });
        };
        img.onerror = () => reject(new Error("Não foi possível processar a imagem. Formato não suportado."));
        img.src = dataUrl;
      });
    }

    function formatFileSize(bytes) {
      if (!bytes || bytes <= 0) return "";
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
      return (bytes / (1024 * 1024)).toFixed(1) + " MB";
    }

    function formatDuration(sec) {
      if (!sec || isNaN(sec) || sec <= 0) return "";
      const m = Math.floor(sec / 60);
      const s = Math.floor(sec % 60);
      return m + ":" + (s < 10 ? "0" : "") + s;
    }

    function isVideoFile(file) {
      if (!file) return false;
      if (file.type && file.type.startsWith("video/")) return true;
      const name = (file.name || "").toLowerCase();
      return name.endsWith(".mp4") || name.endsWith(".webm") || name.endsWith(".mov") || name.endsWith(".m4v");
    }

    async function processVideo(file) {
      if (file.size > 50 * 1024 * 1024) {
        throw new Error(t("composer.video_too_large") || "O vídeo excede o tamanho máximo de 50 MB.");
      }

      // Blob URL nativo para reprodução imediata e aceleração de hardware (Safari, Chrome, Firefox)
      const objectUrl = URL.createObjectURL(file);

      const readDataPromise = new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(new Error("Falha ao ler o ficheiro de vídeo."));
        r.readAsDataURL(file);
      });

      const metaPromise = new Promise((resolve) => {
        const vid = document.createElement("video");
        vid.preload = "auto";
        vid.muted = true;
        vid.playsInline = true;

        let done = false;
        const finish = (poster = "") => {
          if (done) return;
          done = true;
          let w = vid.videoWidth || 1280;
          let h = vid.videoHeight || 720;
          let dur = vid.duration || 0;
          resolve({
            duration: dur,
            width: Math.round(w),
            height: Math.round(h),
            poster: poster
          });
        };

        const safetyTimer = setTimeout(() => {
          finish("");
        }, 4000);

        const tryCapture = () => {
          try {
            if (vid.videoWidth && vid.videoHeight) {
              const c = document.createElement("canvas");
              c.width = vid.videoWidth;
              c.height = vid.videoHeight;
              const ctx = c.getContext("2d");
              ctx.drawImage(vid, 0, 0, c.width, c.height);
              const p = c.toDataURL("image/jpeg", 0.8);
              clearTimeout(safetyTimer);
              finish(p);
              return;
            }
          } catch (_) { }
          clearTimeout(safetyTimer);
          finish("");
        };

        vid.onloadeddata = tryCapture;
        vid.onloadedmetadata = () => {
          try {
            if (vid.duration > 0.5) vid.currentTime = 0.1;
          } catch (_) { }
        };
        vid.onseeked = tryCapture;
        vid.onerror = () => {
          clearTimeout(safetyTimer);
          finish("");
        };

        vid.src = objectUrl;
        try { vid.load(); } catch (_) { }
      });

      const [dataUrl, meta] = await Promise.all([readDataPromise, metaPromise]);

      return {
        file: file,
        data: dataUrl,
        objectUrl: objectUrl,
        poster: meta.poster || "",
        mime: file.type || "video/mp4",
        name: file.name || "video.mp4",
        size: file.size,
        duration: meta.duration || 0,
        aspectRatio: { width: meta.width || 16, height: meta.height || 9 },
        alt: ""
      };
    }

    let aiConfig = {
      provider: "none",
      lang: "pt-pt",
      auto: false,
      gemini_key: "",
      gemini_model: "gemini-3.5-flash",
      ollama_url: "http://localhost:11434",
      ollama_model: "llama3.2-vision",
      openai_url: "https://api.openai.com/v1",
      openai_key: "",
      openai_model: "gpt-4o-mini"
    };

    async function syncStatusAndAiConfig() {
      try {
        const s = await api("/api/status");
        if (s && s.ai) {
          aiConfig = Object.assign({}, aiConfig, s.ai);
        }
        return s;
      } catch (_) {
        return null;
      }
    }

    async function prepareImageForAi(dataUrl) {
      if (!dataUrl || typeof dataUrl !== "string") return dataUrl;
      return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 1024;
          let { naturalWidth: w, naturalHeight: h } = img;
          if (!w || !h) return resolve(dataUrl);
          let targetW = w, targetH = h;
          if (w > maxDim || h > maxDim) {
            if (w > h) {
              targetW = maxDim;
              targetH = Math.round((h * maxDim) / w);
            } else {
              targetH = maxDim;
              targetW = Math.round((w * maxDim) / h);
            }
          }
          try {
            const canvas = document.createElement("canvas");
            canvas.width = targetW;
            canvas.height = targetH;
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(0, 0, targetW, targetH);
            ctx.drawImage(img, 0, 0, targetW, targetH);
            resolve(canvas.toDataURL("image/jpeg", 0.8));
          } catch (_) {
            resolve(dataUrl);
          }
        };
        img.onerror = () => resolve(dataUrl);
        img.src = dataUrl;
      });
    }

    async function requestAiAltForImage(imgObj, inpEl, btnEl, opts) {
      if (!imgObj || !imgObj.data) return;
      const onUpdate = opts && typeof opts.onUpdate === "function" ? opts.onUpdate : null;
      const onError = opts && typeof opts.onError === "function" ? opts.onError : null;
      if (!aiConfig || !aiConfig.provider || aiConfig.provider === "none") {
        const notCfg = t("composer.ai_alt_not_configured");
        if (onError) onError(notCfg);
        $("msg").className = "msg err";
        $("msg").textContent = notCfg;
        setTimeout(() => {
          if ($("msg").textContent === notCfg) $("msg").textContent = "";
        }, 4500);
        return;
      }

      if (btnEl) {
        btnEl.classList.add("loading");
        btnEl.disabled = true;
      }
      const prevPlaceholder = inpEl ? inpEl.placeholder : "";
      if (inpEl && !inpEl.value) {
        inpEl.placeholder = t("composer.ai_alt_loading") || "A gerar descrição com IA...";
      }

      let reqLang = aiConfig.lang || "pt-pt";
      if (reqLang === "ui") {
        reqLang = currentLang === "pt" ? "pt-pt" : "en";
      }

      try {
        const aiImagePayload = await prepareImageForAi(imgObj.data);
        const res = await api("/api/generate_alt", {
          image: aiImagePayload,
          lang: reqLang
        });

        if (res && res.ok && res.alt) {
          imgObj.alt = res.alt;
          if (inpEl) {
            inpEl.value = res.alt;
            inpEl.dispatchEvent(new Event("input", { bubbles: true }));
            inpEl.style.transition = "box-shadow 0.3s";
            inpEl.style.boxShadow = "0 0 0 2px var(--accent)";
            setTimeout(() => { inpEl.style.boxShadow = ""; }, 1200);
          }
          if (onUpdate) onUpdate(res.alt);
        } else {
          const errMsg = res?.error || t("composer.ai_alt_err");
          if (onError) onError(errMsg);
          if (inpEl) {
            inpEl.style.transition = "box-shadow 0.3s";
            inpEl.style.boxShadow = "0 0 0 2px var(--danger)";
            inpEl.title = errMsg;
            setTimeout(() => { inpEl.style.boxShadow = ""; }, 3000);
          }
          $("msg").className = "msg err";
          $("msg").textContent = errMsg;
          setTimeout(() => {
            if ($("msg").textContent === errMsg) $("msg").textContent = "";
          }, 6000);
        }
      } catch (err) {
        const msg = "Erro ao gerar Alt-Text: " + err.message;
        if (onError) onError(msg);
        if (inpEl) {
          inpEl.style.transition = "box-shadow 0.3s";
          inpEl.style.boxShadow = "0 0 0 2px var(--danger)";
          inpEl.title = msg;
          setTimeout(() => { inpEl.style.boxShadow = ""; }, 3000);
        }
        $("msg").className = "msg err";
        $("msg").textContent = msg;
        setTimeout(() => {
          if ($("msg").textContent === msg) $("msg").textContent = "";
        }, 6000);
      } finally {
        if (inpEl && !inpEl.value) {
          inpEl.placeholder = prevPlaceholder || t("composer.img_alt_ph");
        }
        if (btnEl) {
          btnEl.classList.remove("loading");
          btnEl.disabled = false;
        }
      }
    }

    function triggerAutoAltForMainImages(newlyAdded) {
      const cards = $("previews").querySelectorAll(".prev-card");
      images.forEach((img, idx) => {
        if (newlyAdded.includes(img) && !img.alt) {
          const card = cards[idx];
          if (card) {
            const btn = card.querySelector(".prev-ai-btn");
            if (btn) btn.click();
          }
        }
      });
    }

    function triggerAutoAltForThreadImages(post, wrap, newlyAdded) {
      const cards = wrap.querySelectorAll(".prev-card");
      (post.images || []).forEach((img, idx) => {
        if (newlyAdded.includes(img) && !img.alt) {
          const card = cards[idx];
          if (card) {
            const btn = card.querySelector(".prev-ai-btn");
            if (btn) btn.click();
          }
        }
      });
    }

    function updateAiProviderBoxes() {
      const p = $("cfgAiProvider")?.value || "none";
      if ($("aiGeminiBox")) $("aiGeminiBox").hidden = (p !== "gemini");
      if ($("aiOllamaBox")) $("aiOllamaBox").hidden = (p !== "ollama");
      if ($("aiOpenAiBox")) $("aiOpenAiBox").hidden = (p !== "openai");
    }

    function renderVideoLoadingPreview(container, file) {
      if (!container) return;
      container.hidden = false;
      container.replaceChildren();
      const card = el("div", "prev-card prev-card-video prev-card-loading");

      const spinWrap = el("div", "prev-video-spinner");
      spinWrap.innerHTML = `<svg class="ico spin-anim" style="width:22px;height:22px"><use href="#i-refresh"/></svg>`;

      const info = el("div", "prev-video-loading-info");
      const tTitle = el("div", "prev-video-loading-title", t("composer.video_loading") || "A carregar vídeo...");
      const tMeta = el("div", "prev-video-loading-meta", `${file.name} (${formatFileSize(file.size)})`);
      info.append(tTitle, tMeta);

      card.append(spinWrap, info);
      container.append(card);
    }

    function attachAltBadge(card, imgObj, inpOrHandler) {
      const badge = el("span", "prev-alt-badge");
      const sync = () => {
        const ok = Boolean((imgObj.alt || "").trim());
        badge.className = "prev-alt-badge " + (ok ? "is-ok" : "is-missing");
        badge.textContent = ok ? t("composer.alt_badge_ok") : t("composer.alt_badge_missing");
        badge.title = t("composer.img_alt_ph");
      };
      badge.onclick = (e) => {
        e.stopPropagation();
        if (typeof inpOrHandler === "function") {
          inpOrHandler();
        } else if (inpOrHandler && typeof inpOrHandler.focus === "function") {
          inpOrHandler.focus();
        }
      };
      sync();
      card.append(badge);
      return sync;
    }

    let _dragImgState = null;
    function attachImageCardControls(card, imgList, idx, rerenderFn) {
      if (imgList.length > 1) {
        card.draggable = true;
        card.addEventListener("dragstart", (e) => {
          _dragImgState = { list: imgList, idx };
          card.classList.add("dragging-img");
          if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
        });
        card.addEventListener("dragend", () => {
          _dragImgState = null;
          card.classList.remove("dragging-img");
        });
        card.addEventListener("dragover", (e) => {
          if (!_dragImgState || _dragImgState.list !== imgList || _dragImgState.idx === idx) return;
          e.preventDefault();
          card.classList.add("drag-over-img");
        });
        card.addEventListener("dragleave", () => card.classList.remove("drag-over-img"));
        card.addEventListener("drop", (e) => {
          card.classList.remove("drag-over-img");
          if (!_dragImgState || _dragImgState.list !== imgList || _dragImgState.idx === idx) return;
          e.preventDefault();
          const [moved] = imgList.splice(_dragImgState.idx, 1);
          imgList.splice(idx, 0, moved);
          _dragImgState = null;
          rerenderFn();
          update();
        });
      }

      const bar = el("div", "prev-img-tools");
      const moveGrp = el("div", "prev-tool-group");
      if (imgList.length > 1) {
        const leftBtn = el("button", "prev-tool-btn", "←");
        leftBtn.type = "button";
        leftBtn.title = t("composer.move_left_title");
        leftBtn.disabled = idx === 0;
        leftBtn.onclick = () => {
          if (idx <= 0) return;
          [imgList[idx - 1], imgList[idx]] = [imgList[idx], imgList[idx - 1]];
          rerenderFn();
          update();
        };

        const rightBtn = el("button", "prev-tool-btn", "→");
        rightBtn.type = "button";
        rightBtn.title = t("composer.move_right_title");
        rightBtn.disabled = idx >= imgList.length - 1;
        rightBtn.onclick = () => {
          if (idx >= imgList.length - 1) return;
          [imgList[idx + 1], imgList[idx]] = [imgList[idx], imgList[idx + 1]];
          rerenderFn();
          update();
        };
        moveGrp.append(leftBtn, rightBtn);
      }

      bar.append(moveGrp);
      const curImg = imgList[idx];
      const isGif = Boolean(curImg?.is_gif || String(curImg?.data || "").startsWith("data:image/gif"));
      if (isGif) {
        card.append(el("span", "prev-gif-badge", "GIF"));
      } else {
        const cropBtn = el("button", "prev-tool-btn", "✂️");
        cropBtn.type = "button";
        cropBtn.title = t("composer.crop_btn_title");
        cropBtn.onclick = () => openCropModal(imgList[idx], () => {
          rerenderFn();
          update();
        });
        bar.append(cropBtn);
      }

      return bar;
    }

