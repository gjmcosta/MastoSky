    function openCrossPostModal(it) {
      if (it && it.network === "mastodon" && (it.visibility === "private" || it.visibility === "direct")) {
        showAppAlert(t("share_menu.private_blocked"));
        return;
      }
      crossPostTarget = it;
      const swatchEls = Array.from(document.querySelectorAll("#crossSwatches .swatch"));
      const themeNames = swatchEls.map(s => s.dataset.theme).filter(Boolean);
      const pool = themeNames.length > 1 ? themeNames.filter(th => th !== crossPostTheme) : themeNames;
      crossPostTheme = pool.length ? pool[Math.floor(Math.random() * pool.length)] : "cosmic";
      const overlay = $("crossPostOverlay");
      overlay.hidden = false;
      $("crossPostMsg").textContent = "";
      $("crossComment").value = "";

      const otherNet = it.network === "bluesky" ? "mastodon" : "bluesky";
      if ($("submitCrossPost")) {
        $("submitCrossPost").disabled = false;
        $("submitCrossPost").textContent = t("cross_post.submit");
      }
      if ($("submitCrossPostOnly")) {
        $("submitCrossPostOnly").disabled = false;
        $("submitCrossPostOnly").textContent = t("cross_post.submit_only_dest", { dest: LABEL[otherNet] });
      }
      $("crossPostDesc").textContent = t("cross_post.modal_desc", { origin: LABEL[it.network], dest: LABEL[otherNet] });

      swatchEls.forEach(s => {
        s.classList.toggle("active", s.dataset.theme === crossPostTheme);
      });

      renderCrossCanvas(it, crossPostTheme);
    }

    function closeCrossPostModal() {
      $("crossPostOverlay").hidden = true;
      crossPostTarget = null;
    }

    $("closeCrossPost").onclick = closeCrossPostModal;
    $("cancelCrossPost").onclick = closeCrossPostModal;

    document.querySelectorAll("#crossSwatches .swatch").forEach(s => {
      s.onclick = () => {
        document.querySelectorAll("#crossSwatches .swatch").forEach(x => x.classList.remove("active"));
        s.classList.add("active");
        crossPostTheme = s.dataset.theme;
        if (crossPostTarget) renderCrossCanvas(crossPostTarget, crossPostTheme);
      };
    });

    function buildCrossPostAltText(it) {
      if (!it) return "";
      const isEn = typeof currentLang !== "undefined" && currentLang === "en";
      const author = (it.name && it.handle && it.name !== it.handle)
        ? `${it.name} (${it.handle})`
        : (it.name || it.handle || "");
      const header = isEn
        ? `Cross-post from ${author} on ${LABEL[it.network]}`
        : `Publicação cruzada de ${author} no ${LABEL[it.network]}`;
      const parts = [header];

      const mainTxt = extractCleanCardText(it, Boolean(it.quote));
      if (mainTxt) parts.push(mainTxt);

      if (it.quote) {
        const qAuthor = it.quote.name || it.quote.handle || "";
        const qTxt = extractCleanCardText(it.quote, true);
        const qPrefix = isEn ? `Quoting ${qAuthor}:` : `A citar ${qAuthor}:`;
        parts.push(qTxt ? `${qPrefix} ${qTxt}` : qPrefix);
      }

      const mediaAlts = getValidCardMedia(it)
        .map(m => {
          if (m.type === "external") {
            const label = m.title || (m.url || "").replace(/^https?:\/\//, "").split("/")[0];
            return label ? `[${isEn ? "Link" : "Ligação"}: ${label}]` : "";
          }
          const a = (m.alt || "").trim();
          return a ? `[${isEn ? "Image" : "Imagem"}: ${a}]` : "";
        })
        .filter(Boolean);
      if (mediaAlts.length) parts.push(mediaAlts.join(" "));

      let alt = parts.join("\n\n").trim();
      if (alt.length > 1400) alt = alt.slice(0, 1397).trimEnd() + "...";
      return alt;
    }

    async function executeCrossPost(onlyDest = false) {
      if (!crossPostTarget) return;
      const it = crossPostTarget;
      const otherNet = it.network === "bluesky" ? "mastodon" : "bluesky";
      const comment = $("crossComment").value.trim();
      const btnBoth = $("submitCrossPost");
      const btnOnly = $("submitCrossPostOnly");
      const activeBtn = onlyDest ? btnOnly : btnBoth;
      const msg = $("crossPostMsg");

      if (btnBoth) btnBoth.disabled = true;
      if (btnOnly) btnOnly.disabled = true;
      if (activeBtn) {
        activeBtn.textContent = onlyDest
          ? t("cross_post.submitting_only_dest", { dest: LABEL[otherNet] })
          : t("cross_post.submitting");
      }
      msg.className = "msg";
      msg.textContent = "";

      const restoreButtons = (isRetry = false) => {
        if (btnBoth) {
          btnBoth.disabled = false;
          btnBoth.textContent = (!onlyDest && isRetry) ? t("cross_post.retry") : t("cross_post.submit");
        }
        if (btnOnly) {
          btnOnly.disabled = false;
          btnOnly.textContent = (onlyDest && isRetry) ? t("cross_post.retry") : t("cross_post.submit_only_dest", { dest: LABEL[otherNet] });
        }
      };

      try {
        const dataUrl = $("crossCanvas").toDataURL("image/jpeg", 0.95);
        if (!dataUrl || dataUrl === "data:,") {
          throw new Error(t("cross_post.cant_generate"));
        }

        // 1. Ação opcional na rede de origem do post (it.network) quando não for onlyDest
        let originPromise;
        if (onlyDest) {
          originPromise = Promise.resolve({ skipped: true });
        } else if (comment) {
          originPromise = api("/api/post", {
            text: comment,
            targets: [it.network],
            quote: {
              network: it.network,
              ref: it.ref,
              url: it.url,
              name: it.name,
              handle: it.handle,
              text: it.text
            }
          });
        } else {
          if (it.boosted) {
            originPromise = Promise.resolve({ ok: true });
          } else {
            originPromise = api("/api/action", {
              network: it.network,
              action: "boost",
              ref: it.ref
            });
          }
        }

        // 2. Ação na outra rede (otherNet) com o cartão visual, ligação externa (se existir) e link canónico
        const extUrl = extractCrossPostExternalUrl(it);
        const linkStr = t("cross_post.orig_link_label", { net: LABEL[it.network], url: it.url });
        const destText = [
          comment,
          (extUrl && (!comment || !comment.includes(extUrl)) && extUrl !== it.url) ? ("🌐 " + extUrl) : "",
          linkStr
        ].filter(Boolean).join("\n\n");

        const destPromise = api("/api/post", {
          text: destText,
          targets: [otherNet],
          images: [{
            data: dataUrl,
            alt: buildCrossPostAltText(it)
          }]
        });

        const [resOrigin, resDest] = await Promise.all([originPromise, destPromise]);

        const errors = [];

        // Verificação de resposta na rede de origem (apenas se publicada)
        if (!onlyDest) {
          if (comment) {
            if (resOrigin && resOrigin.error) {
              errors.push(LABEL[it.network] + ": " + resOrigin.error);
            } else if (resOrigin && resOrigin[it.network] && resOrigin[it.network] !== "ok") {
              errors.push(LABEL[it.network] + ": " + resOrigin[it.network]);
            }
          } else {
            if (resOrigin && (!resOrigin.ok || resOrigin.error)) {
              errors.push(LABEL[it.network] + ": " + (resOrigin.error || "falha na republicação"));
            }
          }
        }

        // Verificação de resposta na rede de destino
        if (resDest && resDest.error) {
          errors.push(LABEL[otherNet] + ": " + resDest.error);
        } else if (resDest && resDest[otherNet] && resDest[otherNet] !== "ok") {
          errors.push(LABEL[otherNet] + ": " + resDest[otherNet]);
        }

        if (errors.length) {
          msg.className = "msg err";
          msg.textContent = t("cross_post.failed", { err: errors.join("; ") });
          restoreButtons(true);
        } else {
          closeCrossPostModal();
          $("msg").className = "msg";
          $("msg").textContent = t("cross_post.success");
          setTimeout(load, 1200);
        }
      } catch (err) {
        msg.className = "msg err";
        msg.textContent = t("cross_post.failed", { err: err.message });
        restoreButtons(true);
      }
    }

    if ($("submitCrossPostOnly")) $("submitCrossPostOnly").onclick = () => executeCrossPost(true);
    if ($("submitCrossPost")) $("submitCrossPost").onclick = () => executeCrossPost(false);

    let lastReplyAutoHandle = "";

    function renderReplyBox() {
      const box = $("replyBox");
      if (!box) return;
      if (!reply) {
        box.hidden = true;
        if ($("replying")) $("replying").hidden = true;
        if ($("targetSelect")) $("targetSelect").hidden = networks.length <= 1;
        updateNetToggleUI();
        if ($("deckComposeTitle")) $("deckComposeTitle").textContent = t("header.col_compose");
        document.querySelectorAll(".post.is-reply-target").forEach(el => el.classList.remove("is-reply-target"));
        document.querySelectorAll(".act-reply.active").forEach(el => el.classList.remove("active"));
        return;
      }

      box.hidden = false;
      if ($("replying")) $("replying").hidden = true;
      if ($("targetSelect")) $("targetSelect").hidden = true;
      updateNetToggleUI();
      if ($("deckComposeTitle")) $("deckComposeTitle").textContent = t("actions.reply") || "Responder";

      // Preencher dados do post original (pai)
      const avatarEl = $("replyParentAvatar");
      if (avatarEl) {
        if (reply.avatar) {
          avatarEl.src = su(reply.avatar) || "";
          avatarEl.style.display = "block";
        } else {
          avatarEl.src = "";
          avatarEl.style.display = "none";
        }
      }

      const nameEl = $("replyParentName");
      if (nameEl) {
        if (reply.name_html) nameEl.innerHTML = reply.name_html;
        else nameEl.textContent = reply.name || reply.handle || "";
      }

      const handleEl = $("replyParentHandle");
      if (handleEl) handleEl.textContent = reply.handle ? (" " + reply.handle) : "";

      const netEl = $("replyParentNet");
      if (netEl) netEl.replaceChildren(netBadge(reply.network));

      const bodyEl = $("replyParentBody");
      if (bodyEl) {
        bodyEl.replaceChildren();
        if (reply.cw) {
          const cwBadge = el("div", "reply-cw-tag", "⚠️ " + reply.cw);
          bodyEl.append(cwBadge);
        }
        const contentDiv = el("div", "reply-body-text");
        if (reply.html) {
          contentDiv.innerHTML = reply.html;
        } else {
          contentDiv.textContent = reply.text || t("composer.no_text");
        }
        bodyEl.append(contentDiv);
      }

      const mediaEl = $("replyParentMedia");
      if (mediaEl) {
        mediaEl.replaceChildren();
        if (reply.media && reply.media.length) {
          mediaEl.hidden = false;
          reply.media.forEach(m => {
            const u = m.url || m.thumb || m.preview_url;
            if (u) {
              const img = el("img", "reply-thumb-img");
              img.src = su(u);
              img.alt = m.alt || "";
              img.loading = "lazy";
              mediaEl.append(img);
            }
          });
        } else {
          mediaEl.hidden = true;
        }
      }

      // Preencher dados do utilizador que responde (autor atual)
      updateReplyUserRow();

      // Destaque do post e botão na timeline (apenas nós afetados, sem varrer todos os .post)
      document.querySelectorAll(".post.is-reply-target").forEach(el => el.classList.remove("is-reply-target"));
      document.querySelectorAll(".act-reply.active").forEach(btn => btn.classList.remove("active"));
      const activeKey = getPostKey(reply);
      if (activeKey) {
        const escapedKey = (window.CSS && CSS.escape) ? CSS.escape(activeKey) : activeKey.replace(/"/g, '\\"');
        document.querySelectorAll(`.post[data-post-key="${escapedKey}"]`).forEach(card => {
          card.classList.add("is-reply-target");
          card.querySelectorAll(".act-reply").forEach(btn => btn.classList.add("active"));
        });
      }

      // Ajuste de scroll/visibilidade no Deck ou Coluna Única
      if (viewMode === "deck") {
        if (!deckColumns.includes("compose")) {
          addDeckColumn("compose");
        }
        $("colComposeBody")?.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        $("composeSection")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }

    function updateReplyUserRow() {
      if (!reply) return;
      const userAvatar = $("replyUserAvatar");
      const userName = $("replyUserName");
      const userHandle = $("replyUserHandle");

      const myProfile = (profileData && profileData[reply.network]) || null;
      if (myProfile) {
        if (userAvatar) {
          if (myProfile.avatar) {
            userAvatar.src = su(myProfile.avatar) || "";
            userAvatar.style.display = "block";
          } else {
            userAvatar.style.display = "none";
          }
        }
        if (userName) userName.textContent = myProfile.name || myProfile.handle || "";
        if (userHandle) userHandle.textContent = myProfile.handle || "";
      } else {
        if (userAvatar) userAvatar.style.display = "none";
        if (userName) userName.textContent = LABEL[reply.network] || "";
        if (userHandle) userHandle.textContent = "";
        if (!profileLoaded) {
          loadProfile(true).then(() => {
            if (reply) updateReplyUserRow();
          });
        }
      }
    }

    function startReply(it) {
      closeModalsForNavigation();
      // Se clicar no mesmo post que já está a ser respondido, cancela a resposta (toggle)
      const incomingKey = getPostKey(it);
      if (reply && getPostKey(reply) === incomingKey) {
        cancelReply();
        return;
      }

      reply = {
        network: it.network,
        ref: it.ref,
        name: it.name,
        name_html: it.name_html || null,
        handle: it.handle,
        avatar: it.avatar || "",
        text: it.text || "",
        html: it.html || "",
        cw: it.cw || "",
        media: it.media || [],
        url: it.url || ""
      };

      renderReplyBox();

      // No Mastodon, se o texto estiver vazio, adiciona a menção ao autor
      if (it.network === "mastodon" && it.handle) {
        const curVal = $("text").value;
        if (!curVal.trim()) {
          $("text").value = it.handle + " ";
          lastReplyAutoHandle = it.handle + " ";
        }
      }

      $("text").focus();
      const len = $("text").value.length;
      $("text").setSelectionRange(len, len);

      update();
      saveAutoDraft();
      if (isMobileSingleCol()) {
        openMobileCompose(true);
      }
    }

    function cancelReply() {
      if (lastReplyAutoHandle && $("text").value.trim() === lastReplyAutoHandle.trim()) {
        $("text").value = "";
      }
      lastReplyAutoHandle = "";
      reply = null;
      renderReplyBox();
      update();
      saveAutoDraft();
    }

    if ($("cancelReply")) $("cancelReply").onclick = cancelReply;
    $("text").oninput = update;
    $("refresh").onclick = async () => {
      $("refresh").disabled = true;
      const tasks = [load(), loadNotifs()];
      if (tab === "explore" || exploreItems.length) tasks.push(loadExplore());
      if (tab === "profile" || profileLoaded) tasks.push(loadProfile(true));
      await Promise.all(tasks);
      $("refresh").disabled = false;
    };

    function clearComposer(threadPayload) {
      if (attachedVideo && attachedVideo.objectUrl) {
        try { URL.revokeObjectURL(attachedVideo.objectUrl); } catch (_) { }
      }
      if (threadPosts && threadPosts.length) {
        threadPosts.forEach(p => {
          if (p.video && p.video.objectUrl) {
            try { URL.revokeObjectURL(p.video.objectUrl); } catch (_) { }
          }
        });
      }
      $("text").value = ""; images = []; attachedVideo = null; renderPreviews();
      threadPosts = []; renderThreadPosts();
      hasCW = false; renderCW();
      hasPoll = false; pollOptions = ["", ""]; renderPoll();
      reply = null; lastReplyAutoHandle = "";
      renderReplyBox();
      quote = null; renderQuoteBox();
      composerLinkCard = null; dismissedLinkUrl = ""; _linkPreviewReqUrl = ""; renderComposerLinkPreview();
      try { localStorage.removeItem("mastosky_autosave"); } catch (_) { }
      if ($("draftIndicator")) $("draftIndicator").hidden = true;
      if ($("sideComposeBtn")) $("sideComposeBtn").classList.remove("has-draft");
      closeMobileCompose();
      setTimeout(load, 1200);
      if (profileLoaded) setTimeout(() => loadProfile(true), 1200);
      if (threadIt) setTimeout(() => openThread(threadIt, true), 1500);
    }

    let pendingPartialData = null;

    function openPartialPostModal(good, bad, bodyPayload, threadPayload) {
      pendingPartialData = { good, bad, bodyPayload, threadPayload };
      const overlay = $("partialPostOverlay");
      const listEl = $("partialPostList");
      if (!overlay || !listEl) return;

      listEl.replaceChildren();

      for (const [net] of good) {
        const item = el("div", "partial-post-item success");
        const ico = el("span", "partial-post-status-icon", "✓");
        const info = el("div", "partial-post-info");
        const title = el("div", "partial-post-net-title");
        title.append(netBadge(net), document.createTextNode(" " + LABEL[net]));
        const msgEl = el("div", "partial-post-msg", t("composer.partial_success_label"));
        info.append(title, msgEl);
        item.append(ico, info);
        listEl.append(item);
      }

      for (const [net, errText] of bad) {
        const item = el("div", "partial-post-item failed");
        const ico = el("span", "partial-post-status-icon", "✕");
        const info = el("div", "partial-post-info");
        const title = el("div", "partial-post-net-title");
        title.append(netBadge(net), document.createTextNode(" " + LABEL[net]));
        const msgEl = el("div", "partial-post-msg", t("composer.partial_fail_label") + (errText ? (": " + errText) : ""));
        info.append(title, msgEl);
        item.append(ico, info);
        listEl.append(item);
      }

      const failedNets = bad.map(([n]) => n);
      const retryBtn = $("retryPartialPostBtn");
      const retryTxt = $("retryPartialPostText");
      if (retryTxt) {
        if (failedNets.length === 1) {
          retryTxt.textContent = t("composer.partial_retry_btn", { net: LABEL[failedNets[0]] });
        } else {
          retryTxt.textContent = t("composer.partial_retry_all_failed");
        }
      }
      if (retryBtn) retryBtn.disabled = false;

      overlay.hidden = false;
      document.body.style.overflow = "hidden";
    }

    function closePartialPostModal() {
      const overlay = $("partialPostOverlay");
      if (overlay) overlay.hidden = true;
      document.body.style.overflow = "";
    }

    function buildCurrentPostPayload() {
      const spoiler = hasCW ? $("cwInput").value.trim() : null;
      const poll = hasPoll ? {
        options: pollOptions.map(o => o.trim()).filter(Boolean),
        expires_in: parseInt($("pollDuration").value, 10)
      } : null;

      const activeTargets = reply ? [reply.network] : selected();
      const mastoActive = activeTargets.includes("mastodon");
      const visibility = (mastoActive && $("mastoVisibility")) ? $("mastoVisibility").value : null;
      const linkCardPayload = (!images.length && !attachedVideo && !hasPoll && !quote && composerLinkCard) ? composerLinkCard : null;

      const rawTextVal = $("text").value;
      const rawTrimmedText = rawTextVal.trim();
      const extraBskyLen = computeExtraBskyLen();
      const lenMasto = [...rawTextVal].length;
      const lenBsky = lenMasto + extraBskyLen;
      const isBothTargets = !reply && activeTargets.includes("bluesky") && activeTargets.includes("mastodon");
      const isHybridAutoThread = isBothTargets && threadPosts.length === 0 && lenBsky > LIMITS.bluesky && lenMasto <= LIMITS.mastodon;

      let threadPayload = null;
      let threadByNetworkPayload = null;
      if (threadPosts.length > 0) {
        if (isBothTargets) {
          const mastoItems = [
            { text: applyHandleMappings(rawTrimmedText, "mastodon").text, images, video: attachedVideo, spoiler, poll, quote, link_card: linkCardPayload },
            ...threadPosts.map(p => ({ text: applyHandleMappings((p.text || "").trim(), "mastodon").text, images: p.images || [], video: p.video || null }))
          ];
          const bskyItems = [
            { text: applyHandleMappings(rawTrimmedText, "bluesky").text, images, video: attachedVideo, spoiler, poll, quote, link_card: linkCardPayload },
            ...threadPosts.map(p => ({ text: applyHandleMappings((p.text || "").trim(), "bluesky").text, images: p.images || [], video: p.video || null }))
          ];
          const differs = mastoItems.some((it, i) => it.text !== bskyItems[i].text);
          if (differs) {
            threadByNetworkPayload = { mastodon: mastoItems, bluesky: bskyItems };
          } else {
            threadPayload = mastoItems;
          }
        } else {
          const singleNet = activeTargets[0];
          threadPayload = [
            { text: applyHandleMappings(rawTrimmedText, singleNet).text, images, video: attachedVideo, spoiler, poll, quote },
            ...threadPosts.map(p => ({
              text: applyHandleMappings((p.text || "").trim(), singleNet).text,
              images: p.images || [],
              video: p.video || null
            }))
          ];
        }
      } else if (isHybridAutoThread) {
        const mastoMapped = applyHandleMappings(rawTrimmedText, "mastodon").text;
        const bskyMappedFull = applyHandleMappings(rawTextVal, "bluesky").text;
        const bskyParts = splitTextIntoThread(bskyMappedFull, LIMITS.bluesky, extraBskyLen);
        threadByNetworkPayload = {
          mastodon: [
            { text: mastoMapped, images, video: attachedVideo, spoiler, poll, quote, link_card: linkCardPayload }
          ],
          bluesky: bskyParts.map((partText, idx) => idx === 0
            ? { text: partText, images, video: attachedVideo, spoiler, poll, quote, link_card: linkCardPayload }
            : { text: partText, images: [], video: null }
          )
        };
      } else if (isBothTargets) {
        const mastoMapped = applyHandleMappings(rawTrimmedText, "mastodon").text;
        const bskyMapped = applyHandleMappings(rawTrimmedText, "bluesky").text;
        if (mastoMapped !== bskyMapped) {
          threadByNetworkPayload = {
            mastodon: [{ text: mastoMapped, images, video: attachedVideo, spoiler, poll, quote, link_card: linkCardPayload }],
            bluesky: [{ text: bskyMapped, images, video: attachedVideo, spoiler, poll, quote, link_card: linkCardPayload }]
          };
        }
      }

      const singleMappedText = (!isBothTargets && activeTargets.length === 1)
        ? applyHandleMappings(rawTextVal, activeTargets[0]).text
        : rawTextVal;

      const replyPayload = reply ? { network: reply.network, ref: reply.ref } : null;
      const body = reply
        ? { text: singleMappedText, reply: replyPayload, images, video: attachedVideo, spoiler, poll, visibility, quote, link_card: linkCardPayload, lang: currentLang, thread: threadPayload }
        : { text: singleMappedText, targets: activeTargets, images, video: attachedVideo, spoiler, poll, visibility, quote, link_card: linkCardPayload, lang: currentLang, thread: threadPayload, ...(threadByNetworkPayload ? { thread_by_network: threadByNetworkPayload } : {}) };

      return { body, threadPayload, threadByNetworkPayload };
    }

    $("send").onclick = async () => {
      if (warnMissingAlt) {
        const missingCount = images.filter(im => !(im.alt || "").trim()).length
          + threadPosts.reduce((acc, tp) => acc + (tp.images || []).filter(im => !(im.alt || "").trim()).length, 0);
        if (missingCount > 0) {
          const ok = await askConfirm(t("composer.alt_warn_confirm", { n: missingCount }));
          if (!ok) {
            const firstMissing = document.querySelector("#previews .prev-alt-badge.is-missing, #threadList .prev-alt-badge.is-missing");
            if (firstMissing) firstMissing.click();
            return;
          }
        }
      }
      $("send").disabled = true;
      if ($("scheduleOpenBtn")) $("scheduleOpenBtn").disabled = true;
      const { body, threadPayload, threadByNetworkPayload } = buildCurrentPostPayload();

      const hasGifAttach = images.some(im => im?.is_gif || String(im?.data || "").startsWith("data:image/gif"))
        || threadPosts.some(p => (p.images || []).some(im => im?.is_gif || String(im?.data || "").startsWith("data:image/gif")));
      if (attachedVideo || hasGifAttach || (threadPayload && threadPayload.some(p => p.video))) {
        $("msg").className = "msg";
        $("msg").textContent = t("composer.video_processing_msg");
      }

      const res = await api("/api/post", body);
      const bad = Object.entries(res).filter(([, v]) => v !== "ok");
      const good = Object.entries(res).filter(([, v]) => v === "ok");
      const msg = $("msg");

      if (good.length && bad.length) {
        setTimeout(load, 1200);
        if (profileLoaded) setTimeout(() => loadProfile(true), 1200);

        const failedNets = bad.map(([n]) => n);
        if (failedNets.length === 1 && $("targetSelect")) {
          $("targetSelect").value = failedNets[0];
          updateNetToggleUI();
        }

        openPartialPostModal(good, bad, body, threadPayload || threadByNetworkPayload);
      } else if (bad.length) {
        msg.className = "msg err";
        msg.textContent = t("composer.post_failed", { err: bad.map(([n, v]) => LABEL[n] + " (" + v + ")").join("; ") });
      } else {
        msg.className = "msg";
        msg.textContent = (threadPayload || threadByNetworkPayload) ? (t("composer.thread_published") || "Fio publicado com sucesso!") : t("composer.posted");
        clearComposer(threadPayload || threadByNetworkPayload);
      }
      update();
    };

    // --- AGENDAMENTO DE PUBLICAÇÕES (SCHEDULED POSTS) ---

    function toLocalDatetimeValue(unixSec) {
      const d = new Date(unixSec * 1000);
      const pad = n => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    function formatScheduledTime(unixSec) {
      try {
        return new Date(unixSec * 1000).toLocaleString(currentLang === "en" ? "en-GB" : "pt-PT", {
          day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit"
        });
      } catch (_) {
        return String(unixSec);
      }
    }

    function updateScheduledBadge(items) {
      const activeCount = (items || []).filter(it => it.status !== "published").length;
      const label = activeCount > 99 ? "99+" : String(activeCount);
      ["scheduledBadge", "deckScheduledBadge", "mobileScheduledBadge"].forEach(id => {
        const badge = $(id);
        if (!badge) return;
        if (activeCount > 0) {
          badge.textContent = label;
          badge.hidden = false;
        } else {
          badge.hidden = true;
        }
      });
      renderDeckComposeActivity();
    }

    async function refreshScheduledBadge() {
      try {
        const res = await api("/api/scheduled");
        if (res && res.ok && Array.isArray(res.items)) {
          scheduledItemsCache = res.items;
          updateScheduledBadge(scheduledItemsCache);
          if ($("scheduledOverlay") && !$("scheduledOverlay").hidden) {
            renderScheduledList();
          }
        }
      } catch (_) { }
    }

    function openSchedulePickerBar() {
      const bar = $("schedulePickerBar");
      const inp = $("scheduleDateInput");
      if (!bar || !inp) return;
      const nowSec = Math.floor(Date.now() / 1000);
      inp.min = toLocalDatetimeValue(nowSec + 60);
      inp.value = toLocalDatetimeValue(nowSec + 3600);
      bar.hidden = false;
      inp.focus();
    }

    function closeSchedulePickerBar() {
      const bar = $("schedulePickerBar");
      if (bar) bar.hidden = true;
    }

    async function confirmScheduleCurrentPost() {
      const inp = $("scheduleDateInput");
      if (!inp || !inp.value) return;
      const ts = Math.floor(new Date(inp.value).getTime() / 1000);
      if (!ts || ts <= Math.floor(Date.now() / 1000) + 10) {
        $("msg").className = "msg err";
        $("msg").textContent = t("scheduled.past_err");
        return;
      }
      const btn = $("scheduleConfirmBtn");
      if (btn) btn.disabled = true;
      try {
        const { body, threadPayload, threadByNetworkPayload } = buildCurrentPostPayload();
        const res = await api("/api/scheduled", { scheduled_at: ts, payload: body });
        if (res && res.ok) {
          closeSchedulePickerBar();
          clearComposer(threadPayload || threadByNetworkPayload);
          $("msg").className = "msg";
          $("msg").textContent = t("scheduled.scheduled_ok", { when: formatScheduledTime(ts) });
          refreshScheduledBadge();
        } else {
          $("msg").className = "msg err";
          $("msg").textContent = (res && res.error) || "Erro ao agendar.";
        }
      } catch (err) {
        $("msg").className = "msg err";
        $("msg").textContent = err.message || "Erro ao agendar.";
      } finally {
        if (btn) btn.disabled = false;
        update();
      }
    }

    function openScheduledModal() {
      const overlay = $("scheduledOverlay");
      if (!overlay) return;
      rememberModalFocus();
      const msg = $("scheduledMsg");
      if (msg) msg.textContent = "";
      overlay.hidden = false;
      document.body.style.overflow = "hidden";
      renderScheduledList();
      refreshScheduledBadge();
    }

    function closeScheduledModal() {
      const overlay = $("scheduledOverlay");
      if (!overlay) return;
      overlay.hidden = true;
      restoreModalFocus();
    }

    function loadScheduledIntoComposer(it) {
      const p = it && it.payload;
      if (!p) return;
      const draftLike = {
        text: p.text || "",
        targets: p.targets || [],
        visibility: p.visibility || "public",
        hasCW: Boolean(p.spoiler),
        cwText: p.spoiler || "",
        hasPoll: Boolean(p.poll && p.poll.options),
        pollOptions: (p.poll && p.poll.options) ? p.poll.options : ["", ""],
        pollDuration: (p.poll && p.poll.expires_in) ? String(p.poll.expires_in) : "86400",
        images: p.images || [],
        threadPosts: Array.isArray(p.thread) && p.thread.length > 1 ? p.thread.slice(1) : [],
        reply: p.reply || null,
        quote: p.quote || null
      };
      loadDraftIntoComposer(draftLike, true);
      closeScheduledModal();
    }

    function renderScheduledList() {
      const list = $("scheduledList");
      const countText = $("scheduledCountText");
      const foot = $("scheduledFoot");
      if (!list) return;
      const items = scheduledItemsCache || [];

      if (countText) {
        countText.textContent = items.length === 1
          ? t("scheduled.count_one")
          : t("scheduled.count_many", { n: items.length });
      }
      if (foot) {
        foot.hidden = !items.some(it => it.status === "published");
      }

      list.replaceChildren();
      if (!items.length) {
        const empty = el("div", "drafts-empty");
        empty.innerHTML = `<svg class="ico" style="width:36px;height:36px;opacity:0.4"><use href="#i-calendar-clock"/></svg><div><b>${t("scheduled.empty")}</b></div><div style="font-size:12.5px;max-width:340px">${t("scheduled.empty_tip")}</div>`;
        list.append(empty);
        return;
      }

      items.forEach(it => {
        const card = el("div", "draft-card");
        const head = el("div", "draft-header");
        const statusMap = {
          pending: ["⏳", t("scheduled.status_pending")],
          missed: ["⚠️", t("scheduled.status_missed")],
          partial: ["⚠️", t("scheduled.status_partial")],
          failed: ["✕", t("scheduled.status_failed")],
          published: ["✓", t("scheduled.status_published")]
        };
        const [stIco, stLabel] = statusMap[it.status] || ["⏳", it.status];
        const stBadge = el("span", "sched-status " + (it.status || "pending"), `${stIco} ${stLabel} · ${formatScheduledTime(it.scheduled_at)}`);

        const tags = el("div", "draft-tags");
        const p = it.payload || {};
        const tgs = p.targets || (p.reply ? [p.reply.network] : []);
        if (tgs.length) {
          const netPill = el("span", "draft-pill pill-net");
          if (tgs.includes("bluesky") && tgs.includes("mastodon")) netPill.textContent = "🌐 " + t("composer.net_badge_both");
          else if (tgs.includes("bluesky")) netPill.append(brandIconEl("bluesky"), " Bluesky");
          else if (tgs.includes("mastodon")) netPill.append(brandIconEl("mastodon"), " Mastodon");
          tags.append(netPill);
        }
        if (Array.isArray(p.thread) && p.thread.length > 1) {
          tags.append(el("span", "draft-pill", t("drafts.tag_thread", { n: p.thread.length })));
        } else if (p.thread_by_network && p.thread_by_network.bluesky) {
          const hp = el("span", "draft-pill pill-net");
          hp.append(brandIconEl("mastodon"), " 1 · ", brandIconEl("bluesky"), " " + p.thread_by_network.bluesky.length);
          tags.append(hp);
        }
        if (Array.isArray(p.images) && p.images.length) {
          tags.append(el("span", "draft-pill", t("drafts.tag_images", { n: p.images.length })));
        }
        head.append(stBadge, tags);

        const body = el("div", "draft-body");
        const txt = (p.text || "").trim();
        if (txt) body.textContent = txt;
        else {
          body.classList.add("empty-text");
          body.textContent = t("composer.no_text");
        }

        card.append(head, body);

        if ((it.status === "partial" || it.status === "failed") && it.results && Object.keys(it.results).length) {
          const resBox = el("div", "sched-net-results");
          Object.entries(it.results).forEach(([net, val]) => {
            const line = el("div", null, `${LABEL[net] || net}: ${val === "ok" ? "✓ OK" : val}`);
            resBox.append(line);
          });
          card.append(resBox);
        }

        const reschedRow = el("div", "sched-resched-row");
        reschedRow.hidden = true;
        const reschedInp = el("input");
        reschedInp.type = "datetime-local";
        reschedInp.value = toLocalDatetimeValue(Math.max(Math.floor(Date.now() / 1000) + 1800, Number(it.scheduled_at) || 0));
        const saveReschedBtn = el("button", "send-sm", t("scheduled.save_reschedule"));
        saveReschedBtn.type = "button";
        saveReschedBtn.onclick = async () => {
          const newTs = Math.floor(new Date(reschedInp.value).getTime() / 1000);
          if (!newTs || newTs <= Math.floor(Date.now() / 1000) + 10) {
            $("scheduledMsg").className = "msg err";
            $("scheduledMsg").textContent = t("scheduled.past_err");
            return;
          }
          saveReschedBtn.disabled = true;
          const r = await api("/api/scheduled/update", { id: it.id, scheduled_at: newTs });
          if (r && r.ok) {
            $("scheduledMsg").className = "msg";
            $("scheduledMsg").textContent = t("scheduled.rescheduled_ok");
            await refreshScheduledBadge();
          } else {
            $("scheduledMsg").className = "msg err";
            $("scheduledMsg").textContent = (r && r.error) || "Erro";
            saveReschedBtn.disabled = false;
          }
        };
        reschedRow.append(reschedInp, saveReschedBtn);
        card.append(reschedRow);

        const acts = el("div", "draft-actions");
        if (it.status !== "published") {
          const runBtn = el("button", "send-sm", it.status === "partial" ? t("scheduled.retry_failed") : t("scheduled.run_now"));
          runBtn.type = "button";
          runBtn.onclick = async () => {
            runBtn.disabled = true;
            const r = await api("/api/scheduled/run_now", { id: it.id });
            if (r && r.ok && r.item && r.item.status === "published") {
              $("scheduledMsg").className = "msg";
              $("scheduledMsg").textContent = t("scheduled.published_now_ok");
              setTimeout(load, 1000);
            } else if (r && r.item && r.item.error) {
              $("scheduledMsg").className = "msg err";
              $("scheduledMsg").textContent = r.item.error;
            }
            await refreshScheduledBadge();
          };

          const reschedBtn = el("button", "ghost-sm", t("scheduled.reschedule"));
          reschedBtn.type = "button";
          reschedBtn.onclick = () => { reschedRow.hidden = !reschedRow.hidden; };

          const loadBtn = el("button", "ghost-sm", t("scheduled.edit_in_composer"));
          loadBtn.type = "button";
          loadBtn.onclick = () => loadScheduledIntoComposer(it);

          acts.append(loadBtn, reschedBtn, runBtn);
        }

        const delBtn = el("button", "rm-sm", "🗑️");
        delBtn.type = "button";
        delBtn.onclick = async () => {
          if (it.status !== "published" && !(await askConfirm(t("scheduled.del_confirm")))) return;
          const r = await api("/api/scheduled/delete", { id: it.id });
          if (r && r.ok) await refreshScheduledBadge();
        };
        acts.prepend(delBtn);
        card.append(acts);
        list.append(card);
      });
    }

    if ($("scheduleOpenBtn")) {
      $("scheduleOpenBtn").onclick = () => {
        const bar = $("schedulePickerBar");
        if (bar && !bar.hidden) closeSchedulePickerBar();
        else openSchedulePickerBar();
      };
    }
    if ($("scheduleCancelBtn")) $("scheduleCancelBtn").onclick = closeSchedulePickerBar;
    if ($("scheduleConfirmBtn")) $("scheduleConfirmBtn").onclick = confirmScheduleCurrentPost;
    document.querySelectorAll("[data-sched-offset]").forEach(btn => {
      btn.onclick = () => {
        const off = parseInt(btn.getAttribute("data-sched-offset"), 10) || 3600;
        if ($("scheduleDateInput")) $("scheduleDateInput").value = toLocalDatetimeValue(Math.floor(Date.now() / 1000) + off);
      };
    });
    if ($("schedTomorrowBtn")) {
      $("schedTomorrowBtn").onclick = () => {
        const d = new Date();
        d.setDate(d.getDate() + 1);
        d.setHours(9, 0, 0, 0);
        if ($("scheduleDateInput")) $("scheduleDateInput").value = toLocalDatetimeValue(Math.floor(d.getTime() / 1000));
      };
    }
    if ($("scheduledBtn")) $("scheduledBtn").onclick = openScheduledModal;
    if ($("closeScheduled")) $("closeScheduled").onclick = closeScheduledModal;
    if ($("scheduledOverlay")) {
      $("scheduledOverlay").onclick = (e) => {
        if (e.target === $("scheduledOverlay")) closeScheduledModal();
      };
    }
    if ($("refreshScheduledBtn")) $("refreshScheduledBtn").onclick = refreshScheduledBadge;
    if ($("clearPublishedSchedBtn")) {
      $("clearPublishedSchedBtn").onclick = async () => {
        const r = await api("/api/scheduled/delete", { action: "clear_published" });
        if (r && r.ok) await refreshScheduledBadge();
      };
    }

    async function act(it, type, btn) {
      btn.disabled = true;
      const isCurrentlyOn = type === "like" ? Boolean(it.liked) : Boolean(it.boosted);
      const action = isCurrentlyOn ? (type === "like" ? "unlike" : "unboost") : type;

      try {
        const r = await api("/api/action", { network: it.network, action, ref: it.ref });
        if (r.ok) {
          if (type === "like") {
            it.liked = !isCurrentlyOn;
            it.likes = Math.max(0, (it.likes || 0) + (it.liked ? 1 : -1));
            if (it.network === "bluesky") {
              it.ref = it.ref || {};
              if (it.liked && r.uri) {
                it.ref.like_uri = r.uri;
              } else if (!it.liked) {
                delete it.ref.like_uri;
              }
            }
            btn.classList.toggle("on", it.liked);
            btn.title = it.liked ? t("actions.liked") : t("actions.like");
            btn.setAttribute("aria-label", btn.title);
            const span = btn.querySelector("span");
            if (it.likes > 0) {
              if (span) span.textContent = it.likes;
              else btn.append(el("span", null, String(it.likes)));
            } else if (span) {
              span.remove();
            }
          } else if (type === "boost") {
            it.boosted = !isCurrentlyOn;
            it.boosts = Math.max(0, (it.boosts || 0) + (it.boosted ? 1 : -1));
            if (it.network === "bluesky") {
              it.ref = it.ref || {};
              if (it.boosted && r.uri) {
                it.ref.repost_uri = r.uri;
              } else if (!it.boosted) {
                delete it.ref.repost_uri;
              }
            }
            btn.classList.toggle("on", it.boosted);
            btn.title = it.boosted ? t("share_menu.undo_repost") : t("share_menu.repost");
            btn.setAttribute("aria-label", btn.title);
            const span = btn.querySelector("span");
            if (it.boosts > 0) {
              if (span) span.textContent = it.boosts;
              else btn.append(el("span", null, String(it.boosts)));
            } else if (span) {
              span.remove();
            }
          }
        } else {
          $("msg").className = "msg err";
          $("msg").textContent = t("composer.post_failed", { err: r.error || "erro" });
        }
      } finally {
        btn.disabled = false;
      }
    }

    async function deletePost(it, postEl) {
      if (!(await askConfirm(t("actions.confirm_delete")))) return;
      try {
        const r = await api("/api/action", { network: it.network, action: "delete", ref: it.ref });
        if (r.ok) {
          postEl.remove();
          $("msg").className = "msg";
          $("msg").textContent = t("composer.delete_success");
          setTimeout(() => { if ($("msg").textContent === t("composer.delete_success")) $("msg").textContent = ""; }, 3000);
        } else {
          $("msg").className = "msg err";
          $("msg").textContent = t("composer.delete_failed", { err: r.error || "erro" });
        }
      } catch (err) {
        $("msg").className = "msg err";
        $("msg").textContent = "Erro: " + err.message;
      }
    }

    let editPostState = null;

    function formatEditCountdown(totalSec) {
      const s = Math.max(0, Math.floor(totalSec || 0));
      const m = Math.floor(s / 60);
      const rem = s % 60;
      return `${m}:${String(rem).padStart(2, "0")}`;
    }

    function getBskyEditState(it) {
      if (!it || it.network !== "bluesky") {
        return { canNativeEdit: false, secondsRemaining: 0, alreadyEdited: false };
      }
      const alreadyEdited = Boolean(it.edited || it.edited_at || (it.edit_count && it.edit_count > 0));
      const refIso = it.indexed_at || it.created_at || it.time;
      const ts = refIso ? Date.parse(refIso) : NaN;
      if (!Number.isFinite(ts)) {
        return { canNativeEdit: false, secondsRemaining: 0, alreadyEdited };
      }
      const remaining = Math.max(0, Math.floor((5 * 60 * 1000 - (Date.now() - ts)) / 1000));
      return {
        canNativeEdit: !alreadyEdited && remaining > 0,
        secondsRemaining: remaining,
        alreadyEdited
      };
    }

    function updateEditPostCount() {
      const ta = $("editPostText");
      const cnt = $("editPostCount");
      const maxLen = (editPostState && editPostState.maxLen) ? editPostState.maxLen : 500;
      if (ta && cnt) cnt.textContent = `${ta.value.length} / ${maxLen}`;
    }

    function autoResizeEditAlt(ta) {
      if (!ta) return;
      ta.style.height = "auto";
      const nextH = Math.min(160, Math.max(54, ta.scrollHeight));
      ta.style.height = nextH + "px";
    }

    function renderEditMediaAlts(mediaAlts) {
      const wrap = $("editPostMediaAlts");
      if (!wrap) return;
      wrap.textContent = "";
      if (!Array.isArray(mediaAlts) || !mediaAlts.length) {
        wrap.hidden = true;
        return;
      }
      const lbl = el("div", "edit-alt-heading", t("actions.edit_alt_label"));
      wrap.append(lbl);
      const textareas = [];
      mediaAlts.forEach((m, idx) => {
        const row = el("div", "edit-alt-row");
        if (m.preview) {
          const img = document.createElement("img");
          img.className = "edit-alt-thumb";
          img.src = su(m.preview);
          img.alt = "";
          img.loading = "lazy";
          row.append(img);
        }
        const inp = document.createElement("textarea");
        inp.rows = 2;
        inp.className = "edit-alt-input";
        inp.value = m.alt || "";
        inp.dataset.altIndex = String(idx);
        inp.placeholder = m.kind === "video"
          ? t("actions.edit_alt_video_ph")
          : t("actions.edit_alt_image_ph", { n: idx + 1 });
        inp.addEventListener("input", () => autoResizeEditAlt(inp));
        row.append(inp);
        wrap.append(row);
        textareas.push(inp);
      });
      wrap.hidden = false;
      requestAnimationFrame(() => textareas.forEach(autoResizeEditAlt));
    }

    function startEditTimer(expiresAtMs) {
      const timerEl = $("editPostTimer");
      const saveBtn = $("saveEditPostBtn");
      const msg = $("editPostMsg");
      if (editPostState && editPostState.timerId) {
        clearInterval(editPostState.timerId);
        editPostState.timerId = null;
      }
      if (!timerEl || !Number.isFinite(expiresAtMs)) {
        if (timerEl) timerEl.hidden = true;
        return;
      }
      const tick = () => {
        const rem = Math.max(0, Math.floor((expiresAtMs - Date.now()) / 1000));
        timerEl.textContent = formatEditCountdown(rem);
        timerEl.hidden = false;
        timerEl.classList.toggle("is-urgent", rem <= 60);
        if (rem <= 0) {
          if (saveBtn) saveBtn.disabled = true;
          if (msg) { msg.className = "msg err"; msg.textContent = t("actions.edit_window_expired"); }
          if (editPostState && editPostState.timerId) {
            clearInterval(editPostState.timerId);
            editPostState.timerId = null;
          }
        }
      };
      tick();
      if (editPostState) editPostState.timerId = setInterval(tick, 1000);
    }

    if ($("editPostText")) {
      $("editPostText").addEventListener("input", updateEditPostCount);
    }

    function closeEditPostModal() {
      if (editPostState && editPostState.timerId) {
        clearInterval(editPostState.timerId);
        editPostState.timerId = null;
      }
      const ov = $("editPostOverlay");
      if (ov) ov.hidden = true;
      const timerEl = $("editPostTimer");
      if (timerEl) { timerEl.hidden = true; timerEl.textContent = ""; timerEl.classList.remove("is-urgent"); }
      const hintEl = $("editPostHint");
      if (hintEl) hintEl.hidden = true;
      const mediaWrap = $("editPostMediaAlts");
      if (mediaWrap) { mediaWrap.hidden = true; mediaWrap.textContent = ""; }
      const saveBtn = $("saveEditPostBtn");
      if (saveBtn) saveBtn.disabled = false;
      editPostState = null;
      restoreModalFocus();
    }

    async function openEditPostModal(it, postEl) {
      const ov = $("editPostOverlay");
      const ta = $("editPostText");
      const cw = $("editPostCwInput");
      const msg = $("editPostMsg");
      const hintEl = $("editPostHint");
      const saveBtn = $("saveEditPostBtn");
      if (!ov || !ta) return;
      const isBsky = it.network === "bluesky";
      const maxLen = isBsky ? 300 : 500;
      rememberModalFocus();
      editPostState = {
        item: it,
        postEl,
        network: it.network,
        maxLen,
        media_ids: [],
        media_alts: [],
        timerId: null
      };
      ta.maxLength = maxLen;
      if (saveBtn) saveBtn.disabled = false;
      if (msg) { msg.className = "msg"; msg.textContent = t("actions.loading"); }
      if (cw) {
        cw.hidden = isBsky;
        cw.value = isBsky ? "" : (it.cw || "");
      }
      if (hintEl) {
        hintEl.hidden = !isBsky;
        hintEl.textContent = isBsky ? t("actions.edit_bsky_hint") : "";
      }
      renderEditMediaAlts([]);
      const parsedHtml = new DOMParser().parseFromString(it.text || "", "text/html");
      ta.value = isBsky ? (it.text || "") : ((parsedHtml.body && parsedHtml.body.textContent) || "").trim();
      updateEditPostCount();
      if (isBsky) {
        const refIso = it.indexed_at || it.created_at || it.time;
        const refMs = refIso ? Date.parse(refIso) : NaN;
        if (Number.isFinite(refMs)) startEditTimer(refMs + 5 * 60 * 1000);
      } else if ($("editPostTimer")) {
        $("editPostTimer").hidden = true;
      }
      ov.hidden = false;
      document.body.style.overflow = "hidden";
      ta.focus();
      try {
        if (isBsky) {
          const uri = it.ref && it.ref.uri ? it.ref.uri : "";
          if (uri) {
            const src = await api(`/api/post_source?network=bluesky&uri=${encodeURIComponent(uri)}`);
            if (src && src.ok && editPostState && editPostState.item === it) {
              if (typeof src.text === "string") ta.value = src.text;
              if (Array.isArray(src.media_alts)) {
                editPostState.media_alts = src.media_alts;
                renderEditMediaAlts(src.media_alts);
              }
              if (typeof src.seconds_remaining === "number") {
                startEditTimer(Date.now() + src.seconds_remaining * 1000);
              }
              if (src.can_edit === false && saveBtn) {
                saveBtn.disabled = true;
                if (msg) {
                  msg.className = "msg err";
                  msg.textContent = src.edited
                    ? t("actions.confirm_reedit_bsky")
                    : t("actions.edit_window_expired");
                }
                updateEditPostCount();
                return;
              }
              updateEditPostCount();
            }
          }
        } else {
          const sid = it.ref && it.ref.id ? it.ref.id : "";
          if (sid) {
            const src = await api(`/api/post_source?network=mastodon&id=${encodeURIComponent(sid)}`);
            if (src && src.ok && editPostState && editPostState.item === it) {
              if (typeof src.text === "string") ta.value = src.text;
              if (cw && typeof src.spoiler_text === "string") cw.value = src.spoiler_text;
              if (Array.isArray(src.media_ids)) editPostState.media_ids = src.media_ids;
              updateEditPostCount();
            }
          }
        }
        if (msg) msg.textContent = "";
      } catch (_) {
        if (msg) msg.textContent = "";
      }
    }

    async function submitEditPost() {
      if (!editPostState || !editPostState.item) return;
      const ta = $("editPostText");
      const cw = $("editPostCwInput");
      const msg = $("editPostMsg");
      const btn = $("saveEditPostBtn");
      const text = ta ? ta.value : "";
      const cwVal = cw ? cw.value : "";
      const isBsky = editPostState.network === "bluesky";
      if (btn) btn.disabled = true;
      if (msg) { msg.className = "msg"; msg.textContent = t("actions.edit_saving"); }
      const payload = {
        network: editPostState.item.network,
        ref: editPostState.item.ref,
        text
      };
      if (isBsky) {
        if (editPostState.media_alts && editPostState.media_alts.length) {
          const inputs = document.querySelectorAll("#editPostMediaAlts .edit-alt-input");
          payload.alt_texts = Array.from(inputs).map(inp => inp.value || "");
        }
      } else {
        payload.cw = cwVal;
        payload.media_ids = editPostState.media_ids || [];
      }
      try {
        const res = await api("/api/edit", payload);
        if (res && res.ok && res.item) {
          const newCard = postCard(res.item);
          if (editPostState.postEl && editPostState.postEl.parentNode) {
            editPostState.postEl.replaceWith(newCard);
          }
          closeEditPostModal();
          $("msg").className = "msg";
          $("msg").textContent = t("actions.edit_success");
          setTimeout(() => { if ($("msg").textContent === t("actions.edit_success")) $("msg").textContent = ""; }, 3000);
        } else {
          if (msg) { msg.className = "msg err"; msg.textContent = (res && res.error) || "Erro ao editar"; }
        }
      } catch (err) {
        if (msg) { msg.className = "msg err"; msg.textContent = "Erro: " + err.message; }
      } finally {
        if (btn && editPostState) btn.disabled = false;
      }
    }

    async function reeditBlueskyPost(it, postEl) {
      if (!(await askConfirm(t("actions.confirm_reedit_bsky")))) return;
      closeModalsForNavigation();
      try {
        const r = await api("/api/action", { network: it.network, action: "delete", ref: it.ref });
        if (!r || !r.ok) {
          $("msg").className = "msg err";
          $("msg").textContent = t("composer.delete_failed", { err: (r && r.error) || "erro" });
          return;
        }
        if (postEl) postEl.remove();
        const tmp = document.createElement("div");
        tmp.innerHTML = it.text || "";
        const plainTxt = (tmp.textContent || "").trim();
        if ($("text")) {
          $("text").value = plainTxt;
          $("text").dispatchEvent(new Event("input"));
          if (isMobileSingleCol()) {
            openMobileCompose(true);
          } else {
            $("text").scrollIntoView({ behavior: "smooth", block: "center" });
            $("text").focus();
          }
        }
        if (it.cw && $("cwInput") && $("cwRow")) {
          $("cwRow").hidden = false;
          $("cwInput").value = it.cw;
        }
        const bskyBtn = document.querySelector('#targetSeg button[data-v="bluesky"]');
        if (bskyBtn) bskyBtn.click();
        $("msg").className = "msg";
        $("msg").textContent = t("actions.reedit_ready");
        setTimeout(() => { if ($("msg").textContent === t("actions.reedit_ready")) $("msg").textContent = ""; }, 3500);
      } catch (err) {
        $("msg").className = "msg err";
        $("msg").textContent = "Erro: " + err.message;
      }
    }

    let activeSettingsTab = "accounts";

    function setSettingsTab(tabId) {
      activeSettingsTab = tabId || "accounts";
      const navBtns = document.querySelectorAll("#settingsNav .settings-nav-btn");
      navBtns.forEach(btn => {
        const isOn = btn.getAttribute("data-settings-tab") === activeSettingsTab;
        btn.classList.toggle("active", isOn);
        btn.setAttribute("aria-selected", isOn ? "true" : "false");
      });
      const panels = document.querySelectorAll("#settingsPanels .settings-tab-panel");
      panels.forEach(panel => {
        panel.hidden = panel.getAttribute("data-settings-panel") !== activeSettingsTab;
      });
      const panelsWrap = $("settingsPanels");
      if (panelsWrap) panelsWrap.scrollTop = 0;
    }

    function updateSetupAccountsUI(s) {
      if (!s) return;
      const bskyCfg = Boolean(s.bluesky?.configured);
      const mastoCfg = Boolean(s.mastodon?.configured);
      if ($("cfgBskyActive")) $("cfgBskyActive").hidden = !bskyCfg;
      if ($("cfgMastoActive")) $("cfgMastoActive").hidden = !mastoCfg;

      if ($("cfgBskyConnectedBar")) {
        $("cfgBskyConnectedBar").hidden = !bskyCfg;
        if (bskyCfg && $("cfgBskyConnectedText")) {
          const h = (s.bluesky?.handle || "").replace(/^@/, "");
          $("cfgBskyConnectedText").textContent = t("setup.account_connected_as", { account: h ? "@" + h : "Bluesky" });
        }
        if ($("cfgBskyAutoPwNote")) {
          $("cfgBskyAutoPwNote").hidden = !(bskyCfg && s.bluesky?.auto_app_password);
        }
      }
      if ($("cfgBskyPass")) {
        $("cfgBskyPass").placeholder = bskyCfg ? `•••••••• (${t("setup.active_session")})` : "••••••••";
      }

      if ($("cfgMastoConnectedBar")) {
        $("cfgMastoConnectedBar").hidden = !mastoCfg;
        if (mastoCfg && $("cfgMastoConnectedText")) {
          const mHandle = s.mastodon?.handle ? "@" + s.mastodon.handle.replace(/^@/, "") : "";
          const mInst = (s.mastodon?.instance || "").replace(/^https?:\/\//, "");
          const acctLabel = mHandle ? `${mHandle} (${mInst})` : (mInst || "Mastodon");
          $("cfgMastoConnectedText").textContent = t("setup.account_connected_as", { account: acctLabel });
        }
      }
      if ($("cfgMastoToken")) {
        $("cfgMastoToken").placeholder = mastoCfg ? `•••••••• (${t("setup.active_session")})` : "O teu access token";
      }

      const anyNet = Array.isArray(s.networks) ? s.networks.length > 0 : (bskyCfg || mastoCfg);
      if (anyNet) {
        if ($("closeSetup")) $("closeSetup").hidden = false;
        if ($("cancelSetupBtn")) $("cancelSetupBtn").hidden = false;
      }
    }

    async function loginBlueskyDirect(silentSuccess = false) {
      const handle = $("cfgBskyHandle")?.value.trim() || "";
      const password = $("cfgBskyPass")?.value.trim() || "";
      const code = $("cfgBsky2faCode")?.value.trim() || "";
      const msgEl = $("bskyAuthMsg");
      const btn = $("btnBskyLogin");

      if (!handle || !password) {
        if (!silentSuccess && msgEl) {
          msgEl.className = "msg err";
          msgEl.textContent = t("setup.bsky_err_missing");
        }
        return false;
      }

      if (btn) btn.disabled = true;
      if (msgEl) {
        msgEl.className = "msg";
        msgEl.textContent = t("setup.bsky_logging_in");
      }

      try {
        const res = await api("/api/auth/bluesky/login", {
          handle,
          password,
          auth_factor_token: code
        });
        if (res && res.requires_2fa) {
          if ($("cfgBsky2faWrap")) $("cfgBsky2faWrap").hidden = false;
          if (msgEl) {
            msgEl.className = "msg err";
            msgEl.textContent = res.error || t("setup.bsky_2fa_hint");
          }
          setTimeout(() => $("cfgBsky2faCode")?.focus(), 50);
          return false;
        }
        if (res && res.ok) {
          if ($("cfgBskyPass")) $("cfgBskyPass").value = "";
          if ($("cfgBsky2faCode")) $("cfgBsky2faCode").value = "";
          if ($("cfgBsky2faWrap")) $("cfgBsky2faWrap").hidden = true;
          if (res.handle && $("cfgBskyHandle")) $("cfgBskyHandle").value = res.handle;
          if (Array.isArray(res.networks)) networks = res.networks;
          const st = await api("/api/status");
          if (st) {
            updateSetupAccountsUI(st);
            if (Array.isArray(st.networks)) networks = st.networks;
          }
          if (!silentSuccess) {
            if (msgEl) {
              msgEl.className = "msg";
              msgEl.textContent = t("setup.bsky_login_ok", {
                handle: "@" + (res.handle || handle).replace(/^@/, "")
              });
            }
            load();
            loadNotifs();
            loadConversations(true);
            loadProfile(true);
          } else if (msgEl) {
            msgEl.textContent = "";
          }
          return true;
        }
        if (msgEl) {
          msgEl.className = "msg err";
          msgEl.textContent = (res && res.error === "not found")
            ? t("setup.restart_server_err")
            : ((res && res.error) || t("setup.err_server"));
        }
        return false;
      } catch (err) {
        if (msgEl) {
          msgEl.className = "msg err";
          msgEl.textContent = t("setup.err_save", { err: err.message || t("setup.err_server") });
        }
        return false;
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    let _mastoOAuthCleanup = null;

    async function startMastodonOAuth() {
      const inst = $("cfgMastoInst")?.value.trim() || "";
      const msgEl = $("mastoAuthMsg");
      const btn = $("btnMastoOAuth");

      if (!inst) {
        if (msgEl) {
          msgEl.className = "msg err";
          msgEl.textContent = t("setup.masto_err_instance");
        }
        $("cfgMastoInst")?.focus();
        return;
      }

      if (_mastoOAuthCleanup) {
        _mastoOAuthCleanup();
        _mastoOAuthCleanup = null;
      }

      if (btn) btn.disabled = true;
      if (msgEl) {
        msgEl.className = "msg";
        msgEl.textContent = t("setup.masto_oauth_starting");
      }

      try {
        const res = await api("/api/auth/mastodon/start", {
          instance: inst,
          client_origin: window.location.origin
        });
        if (!res || !res.ok || !res.authorize_url) {
          if (msgEl) {
            msgEl.className = "msg err";
            msgEl.textContent = (res && res.error === "not found")
              ? t("setup.restart_server_err")
              : ((res && res.error) || t("setup.err_server"));
          }
          if (btn) btn.disabled = false;
          return;
        }

        if (msgEl) {
          msgEl.className = "msg";
          msgEl.textContent = t("setup.masto_oauth_waiting");
        }

        const w = 520;
        const h = 680;
        const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - w) / 2));
        const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - h) / 2));
        const popup = window.open(
          res.authorize_url,
          "mastosky_masto_oauth",
          `width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=yes`
        );
        if (!popup) {
          window.location.href = res.authorize_url;
          return;
        }

        let finished = false;
        let pollTimer = null;
        let bc = null;
        let onWindowMsg = null;
        let onStorageMsg = null;

        const cleanup = () => {
          if (onWindowMsg) window.removeEventListener("message", onWindowMsg);
          if (onStorageMsg) window.removeEventListener("storage", onStorageMsg);
          if (bc) {
            try { bc.close(); } catch (_) { }
            bc = null;
          }
          if (pollTimer) {
            clearInterval(pollTimer);
            pollTimer = null;
          }
          if (btn) btn.disabled = false;
          _mastoOAuthCleanup = null;
        };

        const finishOAuth = async (payload) => {
          if (finished) return;
          finished = true;
          cleanup();
          if (payload && payload.ok) {
            if ($("cfgMastoToken")) $("cfgMastoToken").value = "";
            const st = await api("/api/status");
            if (st) {
              updateSetupAccountsUI(st);
              if (Array.isArray(st.networks)) networks = st.networks;
              if (st.mastodon?.instance && $("cfgMastoInst")) {
                $("cfgMastoInst").value = st.mastodon.instance;
              }
            }
            const acctLabel = payload.handle
              ? "@" + String(payload.handle).replace(/^@/, "")
              : (st?.mastodon?.handle ? "@" + st.mastodon.handle.replace(/^@/, "") : (res.instance || inst));
            if (msgEl) {
              msgEl.className = "msg";
              msgEl.textContent = t("setup.masto_oauth_ok", { account: acctLabel });
            }
            load();
            loadNotifs();
            loadConversations(true);
            loadProfile(true);
          } else {
            if (msgEl) {
              msgEl.className = "msg err";
              msgEl.textContent = (payload && payload.error) || t("setup.err_server");
            }
          }
        };

        onWindowMsg = (e) => {
          if (e.origin !== window.location.origin) return;
          if (e.data && e.data.type === "mastosky_oauth_complete") {
            finishOAuth(e.data);
          }
        };

        onStorageMsg = (e) => {
          if (e.key !== "mastosky_oauth_event" || !e.newValue) return;
          try {
            const parsed = JSON.parse(e.newValue);
            if (parsed && parsed.type === "mastosky_oauth_complete") {
              finishOAuth(parsed);
            }
          } catch (_) { }
        };

        _mastoOAuthCleanup = cleanup;
        window.addEventListener("message", onWindowMsg);
        window.addEventListener("storage", onStorageMsg);

        if (typeof window.BroadcastChannel === "function") {
          try {
            bc = new window.BroadcastChannel("mastosky_auth");
            bc.onmessage = (ev) => {
              if (ev.data && ev.data.type === "mastosky_oauth_complete") {
                finishOAuth(ev.data);
              }
            };
          } catch (_) { }
        }

        pollTimer = setInterval(async () => {
          if (finished) return;
          if (popup.closed) {
            setTimeout(async () => {
              if (finished) return;
              try {
                const st = await api("/api/status");
                if (st && st.mastodon && st.mastodon.configured) {
                  finishOAuth({ ok: true, handle: st.mastodon.handle || "" });
                  return;
                }
              } catch (_) { }
              if (!finished) {
                finished = true;
                cleanup();
                if (msgEl && msgEl.textContent === t("setup.masto_oauth_waiting")) {
                  msgEl.textContent = "";
                }
              }
            }, 350);
          }
        }, 900);
      } catch (err) {
        if (msgEl) {
          msgEl.className = "msg err";
          msgEl.textContent = t("setup.err_save", { err: err.message || t("setup.err_server") });
        }
        if (btn) btn.disabled = false;
      }
    }

    async function disconnectAccount(network) {
      const label = LABEL[network] || network;
      if (!(await askConfirm(t("setup.disconnect_confirm", { net: label })))) return;
      const authMsgEl = network === "bluesky" ? $("bskyAuthMsg") : $("mastoAuthMsg");
      try {
        const res = await api("/api/auth/disconnect", { network });
        if (!res || !res.ok) {
          const errTxt = (res && res.error === "not found")
            ? t("setup.restart_server_err")
            : ((res && res.error) || t("setup.err_server"));
          if (authMsgEl) {
            authMsgEl.className = "msg err";
            authMsgEl.textContent = errTxt;
          }
          if ($("setupMsg")) {
            $("setupMsg").className = "msg err";
            $("setupMsg").textContent = errTxt;
          }
          return;
        }
        if ("caches" in window && window.caches) {
          window.caches.keys().then(keys => Promise.all(keys.map(k => window.caches.delete(k)))).catch(() => {});
        }
        if (network === "bluesky") {
          if ($("cfgBskyHandle")) $("cfgBskyHandle").value = "";
          if ($("cfgBskyPass")) $("cfgBskyPass").value = "";
          if ($("cfgBsky2faCode")) $("cfgBsky2faCode").value = "";
          if ($("cfgBsky2faWrap")) $("cfgBsky2faWrap").hidden = true;
        } else if (network === "mastodon") {
          if ($("cfgMastoInst")) $("cfgMastoInst").value = "";
          if ($("cfgMastoToken")) $("cfgMastoToken").value = "";
        }
        if (authMsgEl) {
          authMsgEl.className = "msg";
          authMsgEl.textContent = t("setup.disconnected_ok", { net: label });
        }
        networks = Array.isArray(res.networks) ? res.networks : [];
        const st = await api("/api/status");
        if (st) {
          updateSetupAccountsUI(st);
          if (Array.isArray(st.networks)) networks = st.networks;
        }

        if (!networks.length) {
          items = [];
          exploreItems = [];
          notifs = [];
          conversations = [];
          profileData = {};
          profileLoaded = false;
          profileHubItems = [];
          profileHubCursors = {};
          profileItems = [];
          profileCursors = {};
          availableLists = [];
          listsItems = [];
          listsCursors = {};
          timelineCursors = {};
          exploreCursors = {};
          notifsCursors = {};
          if (activeConvo) closeConvoThread();
          if ($("errors")) $("errors").replaceChildren();
          if ($("eerrors")) $("eerrors").replaceChildren();
          if ($("nerrors")) $("nerrors").replaceChildren();
          if ($("perrors")) $("perrors").replaceChildren();
          if ($("convoErrors")) $("convoErrors").replaceChildren();
          if ($("listsErrors")) $("listsErrors").replaceChildren();
          if ($("profileHubFeedSection")) $("profileHubFeedSection").hidden = true;
          render();
          renderExplore();
          renderNotifs();
          renderConversationList();
          renderProfileAccountsList({});
          populateListSelects();
          renderSelectedListFeed();
          buildTargets();
          update();
          updateBadge();
          updateMessagesBadge(0);
          if ($("closeSetup")) $("closeSetup").hidden = true;
          if ($("cancelSetupBtn")) $("cancelSetupBtn").hidden = true;
        } else {
          items = items.filter(it => it.network !== network);
          exploreItems = exploreItems.filter(it => it.network !== network);
          if (Array.isArray(notifs)) notifs = notifs.filter(n => n.network !== network);
          conversations = conversations.filter(c => c.network !== network);
          profileHubItems = profileHubItems.filter(it => it.network !== network);
          availableLists = availableLists.filter(l => l.network !== network);
          listsItems = listsItems.filter(it => it.network !== network);
          if (profileData && typeof profileData === "object") {
            delete profileData[network];
          }
          delete timelineCursors[network];
          delete exploreCursors[network];
          delete notifsCursors[network];
          delete profileHubCursors[network];
          delete profileCursors[network];
          if (activeConvo && activeConvo.network === network) {
            closeConvoThread();
          }
          render();
          renderExplore();
          renderNotifs();
          renderConversationList();
          renderProfileAccountsList(profileData || {});
          populateListSelects();
          renderSelectedListFeed();
          buildTargets();
          update();
          updateBadge();
          load();
          loadNotifs();
          loadConversations(true);
          loadProfile(true);
        }
      } catch (err) {
        const errMsg = t("setup.err_save", { err: err.message || t("setup.err_server") });
        if (authMsgEl) {
          authMsgEl.className = "msg err";
          authMsgEl.textContent = errMsg;
        }
        if ($("setupMsg")) {
          $("setupMsg").className = "msg err";
          $("setupMsg").textContent = errMsg;
        }
      }
    }

    if ($("btnBskyLogin")) $("btnBskyLogin").onclick = () => loginBlueskyDirect(false);
    if ($("btnBskyDisconnect")) $("btnBskyDisconnect").onclick = () => disconnectAccount("bluesky");
    if ($("btnMastoOAuth")) $("btnMastoOAuth").onclick = startMastodonOAuth;
    if ($("btnMastoDisconnect")) $("btnMastoDisconnect").onclick = () => disconnectAccount("mastodon");
    if ($("cfgBskyPass")) {
      $("cfgBskyPass").addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          loginBlueskyDirect(false);
        }
      });
    }
    if ($("cfgBsky2faCode")) {
      $("cfgBsky2faCode").addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          loginBlueskyDirect(false);
        }
      });
    }
    if ($("cfgMastoInst")) {
      $("cfgMastoInst").addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !($("cfgMastoToken")?.value.trim())) {
          e.preventDefault();
          startMastodonOAuth();
        }
      });
    }

    async function openSetup(mandatory = false) {
      rememberModalFocus();
      $("setupOverlay").hidden = false;
      document.body.style.overflow = "hidden";
      $("setupOverlay").scrollTop = 0;
      const dlg = $("setupOverlay").querySelector(".setup-box");
      if (dlg) dlg.scrollTop = 0;
      setSettingsTab(mandatory ? "accounts" : activeSettingsTab);
      $("closeSetup").hidden = mandatory;
      if ($("cancelSetupBtn")) $("cancelSetupBtn").hidden = mandatory;
      $("setupMsg").textContent = "";
      $("setupMsg").className = "msg";
      if ($("bskyAuthMsg")) { $("bskyAuthMsg").textContent = ""; $("bskyAuthMsg").className = "msg"; }
      if ($("mastoAuthMsg")) { $("mastoAuthMsg").textContent = ""; $("mastoAuthMsg").className = "msg"; }
      if ($("cfgBskyPass")) $("cfgBskyPass").value = "";
      if ($("cfgBsky2faCode")) $("cfgBsky2faCode").value = "";
      if ($("cfgBsky2faWrap")) $("cfgBsky2faWrap").hidden = true;
      if ($("cfgMastoToken")) $("cfgMastoToken").value = "";
      if ($("cfgLangSelect")) $("cfgLangSelect").value = currentLang;
      if ($("cfgThemeSelect")) $("cfgThemeSelect").value = currentTheme;
      if ($("cfgNavModeSelect")) $("cfgNavModeSelect").value = navMode;
      if ($("cfgViewModeSelect")) $("cfgViewModeSelect").value = viewMode;
      if ($("deckColsConfig")) $("deckColsConfig").hidden = viewMode !== "deck";
      const colIds = ["compose", "timeline", "explore", "search", "saved", "notifs", "messages", "lists", "profile"];
      colIds.forEach(c => {
        const chk = $("chkCol" + c.charAt(0).toUpperCase() + c.slice(1));
        if (chk) chk.checked = deckColumns.includes(c);
      });
      if ($("cfgMuteModeSelect")) $("cfgMuteModeSelect").value = muteMode;
      if ($("cfgCrosstalkDedup")) $("cfgCrosstalkDedup").checked = crosstalkDedupEnabled;
      if ($("cfgWarnMissingAlt")) $("cfgWarnMissingAlt").checked = warnMissingAlt;
      if ($("cfgBoostCluster")) $("cfgBoostCluster").checked = boostClusterEnabled;
      if (typeof renderHandleMappingsUI === "function") renderHandleMappingsUI();
      renderMutedWordsChips();
      if ($("cfgNotifSound")) $("cfgNotifSound").checked = notifSoundEnabled;
      if ($("cfgNotifSoundPack")) $("cfgNotifSoundPack").value = notifSoundPack;
      if ($("cfgNotifVolume")) {
        const pct = Math.round(notifSoundVolume * 100);
        $("cfgNotifVolume").value = String(pct);
        if ($("cfgNotifVolumeVal")) $("cfgNotifVolumeVal").textContent = pct + "%";
      }
      if ($("cfgNotifDesktop")) $("cfgNotifDesktop").checked = notifDesktopEnabled;
      if ($("cfgNotifTypeReplies")) $("cfgNotifTypeReplies").checked = notifTypesEnabled.replies !== false;
      if ($("cfgNotifTypeLikes")) $("cfgNotifTypeLikes").checked = notifTypesEnabled.likes !== false;
      if ($("cfgNotifTypeBoosts")) $("cfgNotifTypeBoosts").checked = notifTypesEnabled.boosts !== false;
      if ($("cfgNotifTypeFollows")) $("cfgNotifTypeFollows").checked = notifTypesEnabled.follows !== false;
      updateDesktopNotifUI();
      updateLanBadges();
      try {
        const s = await api("/api/status");
        if (s.bluesky && s.bluesky.handle) $("cfgBskyHandle").value = s.bluesky.handle;
        if (s.mastodon && s.mastodon.instance) $("cfgMastoInst").value = s.mastodon.instance;
        updateSetupAccountsUI(s);
        if (s.ai) {
          aiConfig = Object.assign({}, aiConfig, s.ai);
          if ($("cfgAiProvider")) $("cfgAiProvider").value = s.ai.provider || "none";
          if ($("cfgAiLang")) $("cfgAiLang").value = s.ai.lang || "pt-pt";
          if ($("cfgAiAuto")) $("cfgAiAuto").checked = Boolean(s.ai.auto);
          if ($("cfgAiGeminiKey")) {
            $("cfgAiGeminiKey").value = "";
            $("cfgAiGeminiKey").placeholder = s.ai.has_gemini_key ? "•••••••• (guardada)" : "AIzaSy...";
          }
          if ($("cfgAiGeminiModel")) {
            const m = s.ai.gemini_model || "gemini-3.5-flash";
            let opt = Array.from($("cfgAiGeminiModel").options).find(o => o.value === m);
            if (!opt) {
              opt = document.createElement("option");
              opt.value = m;
              opt.textContent = m;
              $("cfgAiGeminiModel").appendChild(opt);
            }
            $("cfgAiGeminiModel").value = m;
          }
          if ($("cfgAiOllamaUrl")) $("cfgAiOllamaUrl").value = s.ai.ollama_url || "http://localhost:11434";
          if ($("cfgAiOllamaModel")) $("cfgAiOllamaModel").value = s.ai.ollama_model || "llama3.2-vision";
          if ($("cfgAiOpenAiUrl")) $("cfgAiOpenAiUrl").value = s.ai.openai_url || "https://api.openai.com/v1";
          if ($("cfgAiOpenAiKey")) {
            $("cfgAiOpenAiKey").value = "";
            $("cfgAiOpenAiKey").placeholder = s.ai.has_openai_key ? "•••••••• (guardada)" : "sk-...";
          }
          if ($("cfgAiOpenAiModel")) $("cfgAiOpenAiModel").value = s.ai.openai_model || "gpt-4o-mini";
          updateAiProviderBoxes();
        }
      } catch (_) { }
      checkAppUpdate(false);
    }

    function closeSetup() {
      $("setupOverlay").hidden = true;
      restoreModalFocus();
    }

    $("settingsBtn").onclick = () => openSetup(false);
    $("closeSetup").onclick = closeSetup;
    if ($("cancelSetupBtn")) $("cancelSetupBtn").onclick = closeSetup;
    if ($("setupOverlay")) {
      $("setupOverlay").addEventListener("click", (e) => {
        if (e.target === $("setupOverlay") && $("closeSetup") && !$("closeSetup").hidden) {
          closeSetup();
        }
      });
    }

    if ($("shortcutsBtn")) $("shortcutsBtn").onclick = openShortcutsModal;
    if ($("sideShortcutsBtn")) $("sideShortcutsBtn").onclick = openShortcutsModal;
    if ($("closeShortcuts")) $("closeShortcuts").onclick = closeShortcutsModal;
    if ($("shortcutsOverlay")) {
      $("shortcutsOverlay").addEventListener("click", (e) => {
        if (e.target === $("shortcutsOverlay")) closeShortcutsModal();
      });
    }

    if ($("mobileConnectBtn")) $("mobileConnectBtn").onclick = openMobileModal;
    if ($("openMobileModalFromSettings")) $("openMobileModalFromSettings").onclick = () => { closeSetup(); openMobileModal(); };
    if ($("closeMobileModal")) $("closeMobileModal").onclick = closeMobileModal;
    if ($("mobileDoneBtn")) $("mobileDoneBtn").onclick = closeMobileModal;
    if ($("mobileModalOverlay")) {
      $("mobileModalOverlay").addEventListener("click", (e) => {
        if (e.target === $("mobileModalOverlay")) closeMobileModal();
      });
    }
    function bindCopyUrlButton(btnId, getText) {
      const btn = $(btnId);
      if (!btn) return;
      btn.onclick = async () => {
        const txt = getText();
        if (!txt) return;
        try {
          await navigator.clipboard.writeText(txt);
          btn.textContent = (currentLang === "en" ? "Copied! ✓" : "Copiado! ✓");
          setTimeout(() => {
            btn.textContent = (currentLang === "en" ? "Copy" : "Copiar");
          }, 2000);
        } catch (e) { }
      };
    }
    bindCopyUrlButton("mobileCopyBtn", () => ($("mobileUrlText") ? $("mobileUrlText").textContent : ""));
    bindCopyUrlButton("mobileCopyTailscaleBtn", () => ($("mobileTailscaleUrlText") ? $("mobileTailscaleUrlText").textContent : ""));
    if ($("mobileCopyCmdBtn")) {
      $("mobileCopyCmdBtn").onclick = async () => {
        try {
          await navigator.clipboard.writeText("python3 app.py --lan");
          $("mobileCopyCmdBtn").textContent = (currentLang === "en" ? "Copied! ✓" : "Copiado! ✓");
          setTimeout(() => {
            $("mobileCopyCmdBtn").textContent = (currentLang === "en" ? "Copy command" : "Copiar comando");
          }, 2000);
        } catch (e) { }
      };
    }

    if ($("cfgThemeSelect")) {
      $("cfgThemeSelect").onchange = (e) => {
        applyTheme(e.target.value, true);
      };
    }

    if ($("themeToggleBtn")) $("themeToggleBtn").onclick = toggleThemeQuick;
    if ($("sideThemeBtn")) $("sideThemeBtn").onclick = toggleThemeQuick;

    if (window.matchMedia) {
      window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
        if (currentTheme === "system") {
          updateThemeIcons();
        }
      });
    }

    if ($("cfgAiProvider")) {
      $("cfgAiProvider").onchange = updateAiProviderBoxes;
    }

    $("saveSetupBtn").onclick = async () => {
      const bskyHandle = $("cfgBskyHandle").value.trim();
      const bskyPass = $("cfgBskyPass").value.trim();
      const mastoInst = $("cfgMastoInst").value.trim();
      const mastoToken = $("cfgMastoToken").value.trim();

      if (!bskyHandle && !bskyPass && !mastoInst && !mastoToken && (!networks || !networks.length)) {
        $("setupMsg").className = "msg err";
        $("setupMsg").textContent = t("setup.err_fill");
        return;
      }

      $("saveSetupBtn").disabled = true;
      $("setupMsg").className = "msg";
      $("setupMsg").textContent = t("setup.saving_msg");

      let didBskyDirectLogin = false;
      if (bskyHandle && bskyPass) {
        const bskyOk = await loginBlueskyDirect(true);
        if (!bskyOk) {
          $("saveSetupBtn").disabled = false;
          $("setupMsg").textContent = "";
          return;
        }
        didBskyDirectLogin = true;
      }

      const payload = {};
      if (!didBskyDirectLogin && (bskyHandle || bskyPass || (networks && networks.includes("bluesky")))) {
        payload.bluesky = { handle: bskyHandle, app_password: bskyPass };
      }
      if (mastoInst || mastoToken || (networks && networks.includes("mastodon"))) {
        payload.mastodon = { instance: mastoInst, token: mastoToken };
      }

      if ($("cfgAiProvider")) {
        payload.ai = {
          provider: $("cfgAiProvider").value,
          lang: $("cfgAiLang")?.value || "pt-pt",
          auto: Boolean($("cfgAiAuto")?.checked),
          gemini_key: $("cfgAiGeminiKey")?.value.trim() || "",
          gemini_model: $("cfgAiGeminiModel")?.value || "gemini-3.5-flash",
          ollama_url: $("cfgAiOllamaUrl")?.value.trim() || "http://localhost:11434",
          ollama_model: $("cfgAiOllamaModel")?.value.trim() || "llama3.2-vision",
          openai_url: $("cfgAiOpenAiUrl")?.value.trim() || "https://api.openai.com/v1",
          openai_key: $("cfgAiOpenAiKey")?.value.trim() || "",
          openai_model: $("cfgAiOpenAiModel")?.value.trim() || "gpt-4o-mini"
        };
      }

      try {
        const res = await api("/api/setup", payload);
        if (res.ok) {
          if (Array.isArray(res.networks)) {
            networks = res.networks;
          }
          if ($("cfgLangSelect") && $("cfgLangSelect").value !== currentLang) {
            setLang($("cfgLangSelect").value);
          }
          if ($("cfgThemeSelect")) {
            applyTheme($("cfgThemeSelect").value, true);
          }
          if ($("cfgNavModeSelect") && $("cfgNavModeSelect").value !== navMode) {
            setNavMode($("cfgNavModeSelect").value);
          }
          if ($("cfgViewModeSelect") && $("cfgViewModeSelect").value !== viewMode) {
            applyViewMode($("cfgViewModeSelect").value);
          }
          if ($("cfgNotifSound")) {
            notifSoundEnabled = $("cfgNotifSound").checked;
            localStorage.setItem("mastosky_notif_sound", notifSoundEnabled ? "true" : "false");
          }
          if ($("cfgCrosstalkDedup")) {
            crosstalkDedupEnabled = $("cfgCrosstalkDedup").checked;
            localStorage.setItem("mastosky_crosstalk_dedup", crosstalkDedupEnabled ? "true" : "false");
          }
          if ($("cfgWarnMissingAlt")) {
            warnMissingAlt = $("cfgWarnMissingAlt").checked;
            localStorage.setItem("mastosky_warn_missing_alt", warnMissingAlt ? "true" : "false");
          }
          if ($("cfgBoostCluster")) {
            const nextBoostCluster = $("cfgBoostCluster").checked;
            if (nextBoostCluster !== boostClusterEnabled) {
              boostClusterEnabled = nextBoostCluster;
              localStorage.setItem("mastosky_boost_cluster", boostClusterEnabled ? "true" : "false");
              render();
            }
          }
          if ($("cfgNotifDesktop")) {
            notifDesktopEnabled = $("cfgNotifDesktop").checked && ("Notification" in window) && Notification.permission === "granted";
            localStorage.setItem("mastosky_notif_desktop", notifDesktopEnabled ? "true" : "false");
          }
          ["Replies", "Likes", "Boosts", "Follows"].forEach(kind => {
            const chk = $("cfgNotifType" + kind);
            if (chk) notifTypesEnabled[kind.toLowerCase()] = chk.checked;
          });
          localStorage.setItem("mastosky_notif_types", JSON.stringify(notifTypesEnabled));
          if (typeof syncPrefsToServer === "function") syncPrefsToServer();
          if (payload.ai) {
            aiConfig = Object.assign({}, aiConfig, payload.ai);
          }

          $("setupMsg").textContent = t("setup.success");
          setTimeout(() => {
            closeSetup();
            $("saveSetupBtn").disabled = false;
            load();
            loadNotifs();
          }, 600);
        } else {
          $("saveSetupBtn").disabled = false;
          $("setupMsg").className = "msg err";
          $("setupMsg").textContent = t("setup.err_save", { err: res.error || "unknown" });
        }
      } catch (e) {
        $("saveSetupBtn").disabled = false;
        $("setupMsg").className = "msg err";
        $("setupMsg").textContent = t("setup.err_server");
      }
    };

    if ($("langToggleBtn")) $("langToggleBtn").onclick = () => setLang(currentLang === "pt" ? "en" : "pt");
    if ($("cfgLangSelect")) {
      $("cfgLangSelect").value = currentLang;
      $("cfgLangSelect").onchange = (e) => setLang(e.target.value);
    }
    if ($("cfgNavModeSelect")) {
      $("cfgNavModeSelect").value = navMode;
      $("cfgNavModeSelect").onchange = (e) => setNavMode(e.target.value);
    }
    if ($("viewToggleBtn")) $("viewToggleBtn").onclick = () => applyViewMode(viewMode === "deck" ? "single" : "deck");
    if ($("cfgViewModeSelect")) {
      $("cfgViewModeSelect").value = viewMode;
      $("cfgViewModeSelect").onchange = (e) => applyViewMode(e.target.value);
    }
    ALL_DECK_COLS.forEach(c => {
      const chk = $("chkCol" + c.charAt(0).toUpperCase() + c.slice(1));
      if (chk) {
        chk.checked = deckColumns.includes(c);
        chk.onchange = () => {
          if (chk.checked) {
            if (!deckColumns.includes(c)) deckColumns.push(c);
          } else {
            if (deckColumns.length <= 1) {
              chk.checked = true;
              showAppAlert(t("deck.err_min_one_col"));
              return;
            }
            deckColumns = deckColumns.filter(id => id !== c);
          }
          persistDeckColumns();
        };
      }
    });

    if ($("cfgCrosstalkDedup")) {
      $("cfgCrosstalkDedup").checked = crosstalkDedupEnabled;
      $("cfgCrosstalkDedup").onchange = () => {
        crosstalkDedupEnabled = $("cfgCrosstalkDedup").checked;
        localStorage.setItem("mastosky_crosstalk_dedup", crosstalkDedupEnabled ? "true" : "false");
        if (typeof syncPrefsToServer === "function") syncPrefsToServer();
        render();
        if (exploreItems && exploreItems.length) renderExplore();
      };
    }

    if ($("cfgWarnMissingAlt")) {
      $("cfgWarnMissingAlt").checked = warnMissingAlt;
      $("cfgWarnMissingAlt").onchange = () => {
        warnMissingAlt = $("cfgWarnMissingAlt").checked;
        localStorage.setItem("mastosky_warn_missing_alt", warnMissingAlt ? "true" : "false");
        if (typeof syncPrefsToServer === "function") syncPrefsToServer();
      };
    }

    if ($("cfgBoostCluster")) {
      $("cfgBoostCluster").checked = boostClusterEnabled;
      $("cfgBoostCluster").onchange = () => {
        boostClusterEnabled = $("cfgBoostCluster").checked;
        localStorage.setItem("mastosky_boost_cluster", boostClusterEnabled ? "true" : "false");
        if (typeof syncPrefsToServer === "function") syncPrefsToServer();
        render();
      };
    }

    function renderHandleMappingsUI() {
      const listEl = $("handleMapList");
      const sugWrap = $("handleMapSuggestionsWrap");
      const sugEl = $("handleMapSuggestions");
      if (!listEl) return;

      listEl.replaceChildren();
      if (!handleMappings.length) {
        listEl.append(el("div", null, t("setup.handle_map_empty")));
        listEl.lastChild.style.fontSize = "11.5px";
        listEl.lastChild.style.color = "var(--muted)";
      } else {
        handleMappings.forEach((m, idx) => {
          const row = el("div", "handle-map-row");
          const pair = el("div", "handle-map-pair");
          pair.append(
            brandIconEl("bluesky"),
            document.createTextNode(" " + m.bluesky + " ↔ "),
            brandIconEl("mastodon"),
            document.createTextNode(" " + m.mastodon)
          );
          const rmBtn = el("button", "rm-sm", "✕");
          rmBtn.type = "button";
          rmBtn.onclick = () => {
            handleMappings.splice(idx, 1);
            saveHandleMappings();
            renderHandleMappingsUI();
            update();
          };
          row.append(pair, rmBtn);
          listEl.append(row);
        });
      }

      if (sugWrap && sugEl) {
        const existingKeys = new Set(
          handleMappings.map(m => normalizeHandleToken(m.bluesky) + "|" + normalizeHandleToken(m.mastodon))
        );
        const sugs = [];
        for (const [k, p] of crosstalkDiscoveredPairs.entries()) {
          if (!existingKeys.has(k)) sugs.push(p);
          if (sugs.length >= 6) break;
        }
        sugEl.replaceChildren();
        if (!sugs.length) {
          sugWrap.hidden = true;
        } else {
          sugWrap.hidden = false;
          sugs.forEach(p => {
            const row = el("div", "handle-map-row");
            const pair = el("div", "handle-map-pair");
            pair.append(
              brandIconEl("bluesky"),
              document.createTextNode(` ${p.bluesky} ↔ `),
              brandIconEl("mastodon"),
              document.createTextNode(` ${p.mastodon}`)
            );
            const addBtn = el("button", "ghost-sm", t("setup.handle_map_add"));
            addBtn.type = "button";
            addBtn.onclick = () => {
              handleMappings.push({ bluesky: p.bluesky, mastodon: p.mastodon, name: p.name || "" });
              saveHandleMappings();
              renderHandleMappingsUI();
              update();
            };
            row.append(pair, addBtn);
            sugEl.append(row);
          });
        }
      }
    }

    if ($("addHandleMapBtn")) {
      $("addHandleMapBtn").onclick = () => {
        const bInp = $("mapBskyHandleInput");
        const mInp = $("mapMastoHandleInput");
        if (!bInp || !mInp) return;
        const b = normalizeHandleToken(bInp.value);
        const ms = normalizeHandleToken(mInp.value);
        if (!b || !ms || b === "@" || ms === "@") return;
        const exists = handleMappings.some(x => normalizeHandleToken(x.bluesky) === b && normalizeHandleToken(x.mastodon) === ms);
        if (!exists) {
          handleMappings.push({ bluesky: b, mastodon: ms, name: "" });
          saveHandleMappings();
        }
        bInp.value = "";
        mInp.value = "";
        renderHandleMappingsUI();
        update();
      };
    }

    let mentionAcState = {
      ta: null,
      startIdx: -1,
      endIdx: -1,
      query: "",
      items: [],
      activeIdx: 0,
      timer: null,
      reqId: 0
    };
    const _mentionSearchCache = new Map();

    function closeMentionAc() {
      const menu = $("mentionAcMenu");
      if (menu) menu.hidden = true;
      mentionAcState.ta = null;
      mentionAcState.items = [];
      mentionAcState.activeIdx = 0;
      if (mentionAcState.timer) {
        clearTimeout(mentionAcState.timer);
        mentionAcState.timer = null;
      }
    }

    function collectLocalMentionActors(queryLower, activeNets) {
      const out = [];
      const seen = new Set();
      const pairs = getAllActiveHandlePairs();
      const mappedSet = new Set();
      pairs.forEach(p => {
        mappedSet.add(p.bluesky);
        mappedSet.add(p.mastodon);
      });

      const pushActor = (net, handle, name, avatar, isMapped) => {
        if (!handle || (activeNets.length && !activeNets.includes(net))) return;
        const hNorm = normalizeHandleToken(handle);
        if (!hNorm || hNorm === "@") return;
        const key = net + ":" + hNorm;
        if (seen.has(key)) return;
        const hay = (hNorm + " " + String(name || "")).toLowerCase();
        if (queryLower && !hay.includes(queryLower)) return;
        seen.add(key);
        out.push({
          network: net,
          handle: hNorm,
          name: name || hNorm,
          avatar: avatar || "",
          mapped: Boolean(isMapped || mappedSet.has(hNorm)),
          local: true
        });
      };

      pairs.forEach(p => {
        if (activeNets.includes("mastodon")) pushActor("mastodon", p.mastodon, p.name || p.mastodon, "", true);
        if (activeNets.includes("bluesky")) pushActor("bluesky", p.bluesky, p.name || p.bluesky, "", true);
      });

      const sources = [...(items || []), ...(exploreItems || []), ...(notifs || [])];
      for (const it of sources) {
        if (!it || !it.network) continue;
        pushActor(it.network, it.author_handle || it.handle, it.name, it.avatar, false);
        if (out.length >= 12) break;
      }
      return out;
    }

    function positionMentionAcMenu(ta) {
      const menu = $("mentionAcMenu");
      if (!menu || !ta) return;
      const r = ta.getBoundingClientRect();
      const spaceBelow = window.innerHeight - r.bottom;
      menu.style.left = Math.max(8, Math.min(window.innerWidth - 280, r.left)) + "px";
      if (spaceBelow >= 200 || spaceBelow >= r.top) {
        menu.style.top = Math.min(window.innerHeight - 16, r.bottom + 4) + "px";
        menu.style.bottom = "auto";
      } else {
        menu.style.bottom = (window.innerHeight - r.top + 4) + "px";
        menu.style.top = "auto";
      }
    }

    function renderMentionAcMenu() {
      const menu = $("mentionAcMenu");
      if (!menu) return;
      if (!mentionAcState.ta || !mentionAcState.items.length) {
        menu.hidden = true;
        return;
      }
      menu.replaceChildren();
      mentionAcState.items.forEach((actor, idx) => {
        const btn = el("button", "mention-ac-item" + (idx === mentionAcState.activeIdx ? " active" : ""));
        btn.type = "button";
        btn.setAttribute("role", "option");
        btn.setAttribute("aria-selected", idx === mentionAcState.activeIdx ? "true" : "false");

        if (actor.avatar) {
          const img = el("img", "mention-ac-ava");
          img.src = su(actor.avatar) || "";
          img.alt = "";
          btn.append(img);
        } else {
          const ph = el("div", "mention-ac-ava");
          ph.style.display = "grid";
          ph.style.placeItems = "center";
          ph.style.fontSize = "13px";
          ph.append(brandIconEl(actor.network));
          btn.append(ph);
        }

        const meta = el("div", "mention-ac-meta");
        meta.append(
          el("div", "mention-ac-name", actor.name || actor.handle),
          el("div", "mention-ac-handle", actor.handle)
        );

        const badges = el("div", "mention-ac-badges");
        if (actor.mapped) {
          badges.append(el("span", "mention-ac-map-pill", "🔗"));
        }
        badges.append(brandIconEl(actor.network));
        btn.append(meta, badges);

        btn.onmousedown = (e) => {
          e.preventDefault();
          insertMentionAc(idx);
        };
        menu.append(btn);
      });
      positionMentionAcMenu(mentionAcState.ta);
      menu.hidden = false;
    }

    function insertMentionAc(idx) {
      const actor = mentionAcState.items[idx];
      const ta = mentionAcState.ta;
      if (!actor || !ta) return;
      const val = ta.value || "";
      const before = val.slice(0, mentionAcState.startIdx);
      const after = val.slice(mentionAcState.endIdx);
      const insertStr = actor.handle + (after.startsWith(" ") ? "" : " ");
      ta.value = before + insertStr + after;
      const newPos = before.length + insertStr.length;
      ta.focus();
      ta.setSelectionRange(newPos, newPos);
      closeMentionAc();
      if (ta.id === "text") {
        update();
      } else {
        ta.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }

    function updateMentionAutocomplete(ta) {
      if (!ta) return;
      const pos = typeof ta.selectionStart === "number" ? ta.selectionStart : 0;
      const val = (ta.value || "").slice(0, pos);
      const m = val.match(/(?:^|[\s(\["'])@([a-zA-Z0-9._-]{1,50}(?:@[a-zA-Z0-9.-]*)?)$/);
      if (!m) {
        closeMentionAc();
        return;
      }
      const query = m[1];
      const startIdx = val.length - query.length - 1;
      const activeNets = reply ? [reply.network] : selected();

      mentionAcState.ta = ta;
      mentionAcState.startIdx = startIdx;
      mentionAcState.endIdx = pos;
      mentionAcState.query = query;
      mentionAcState.activeIdx = 0;

      const localMatches = collectLocalMentionActors(query.toLowerCase(), activeNets);
      mentionAcState.items = localMatches.slice(0, 8);
      renderMentionAcMenu();

      if (mentionAcState.timer) clearTimeout(mentionAcState.timer);
      const cacheKey = activeNets.join(",") + ":" + query.toLowerCase();
      const cached = _mentionSearchCache.get(cacheKey);
      if (cached && (Date.now() - cached.ts < 60000)) {
        const merged = [...localMatches];
        const seen = new Set(merged.map(a => a.network + ":" + a.handle));
        cached.actors.forEach(a => {
          const h = normalizeHandleToken(a.handle);
          if (!seen.has(a.network + ":" + h)) {
            seen.add(a.network + ":" + h);
            merged.push({ ...a, handle: h, mapped: Boolean(findMappedHandle(h, a.network === "bluesky" ? "mastodon" : "bluesky")) });
          }
        });
        mentionAcState.items = merged.slice(0, 8);
        renderMentionAcMenu();
        return;
      }

      const reqId = ++mentionAcState.reqId;
      mentionAcState.timer = setTimeout(async () => {
        try {
          const netParam = activeNets.length === 1 ? ("&network=" + encodeURIComponent(activeNets[0])) : "";
          const res = await api(`/api/search?q=${encodeURIComponent(query)}&type=actors&limit=8${netParam}`);
          if (reqId !== mentionAcState.reqId || mentionAcState.ta !== ta) return;
          const remoteActors = (res && Array.isArray(res.actors)) ? res.actors : [];
          _mentionSearchCache.set(cacheKey, { ts: Date.now(), actors: remoteActors });
          const merged = [...collectLocalMentionActors(query.toLowerCase(), activeNets)];
          const seen = new Set(merged.map(a => a.network + ":" + a.handle));
          remoteActors.forEach(a => {
            if (!a || !a.handle || (activeNets.length && !activeNets.includes(a.network))) return;
            const h = normalizeHandleToken(a.handle);
            if (!seen.has(a.network + ":" + h)) {
              seen.add(a.network + ":" + h);
              merged.push({
                network: a.network,
                handle: h,
                name: a.name || h,
                avatar: a.avatar || "",
                mapped: Boolean(findMappedHandle(h, a.network === "bluesky" ? "mastodon" : "bluesky"))
              });
            }
          });
          mentionAcState.items = merged.slice(0, 8);
          mentionAcState.activeIdx = 0;
          renderMentionAcMenu();
        } catch (_) { }
      }, 240);
    }

    /* Autocomplete de emojis por :shortcode (EN + PT) */
    const EMOJI_SHORTCODES = [
      ["😄", "smile", "sorrir feliz alegre"],
      ["😁", "grin", "sorriso dentes"],
      ["😂", "joy", "rir riso chorar"],
      ["🤣", "rofl", "gargalhada rir"],
      ["😊", "blush", "corar simpatico"],
      ["🙂", "slight_smile", "ok leve sorriso"],
      ["😉", "wink", "piscar olho"],
      ["😍", "heart_eyes", "apaixonado amor"],
      ["🥰", "love", "carinho amor"],
      ["😘", "kiss", "beijo"],
      ["😎", "cool", "oculos fixe"],
      ["🤩", "star_struck", "estrelas uau"],
      ["🥳", "party", "festa parabens"],
      ["🤔", "thinking", "pensar duvida"],
      ["🧐", "monocle", "analisar"],
      ["🤨", "raised_eyebrow", "suspeito"],
      ["😅", "sweat_smile", "alivio nervoso"],
      ["😮", "open_mouth", "surpresa uau"],
      ["😱", "scream", "susto medo"],
      ["😢", "cry", "triste chorar"],
      ["😭", "sob", "chorar muito"],
      ["😡", "angry", "zangado raiva"],
      ["😴", "sleep", "sono dormir"],
      ["🤯", "mind_blown", "explodir cabeca"],
      ["🙃", "upside_down", "ironia"],
      ["🫠", "melting", "derreter"],
      ["🙏", "pray", "obrigado porfavor"],
      ["👏", "clap", "palmas aplausos"],
      ["🙌", "raised_hands", "yay festa"],
      ["👍", "thumbsup", "bom sim fixa +1"],
      ["👎", "thumbsdown", "nao mau -1"],
      ["👌", "ok_hand", "ok perfeito"],
      ["✌️", "victory", "paz"],
      ["🤞", "crossed_fingers", "sorte dedos"],
      ["🤝", "handshake", "acordo aperto"],
      ["💪", "muscle", "forca"],
      ["👋", "wave", "ola adeus"],
      ["👀", "eyes", "olhos ver"],
      ["🧠", "brain", "cerebro ideia"],
      ["❤️", "heart", "coracao amor red"],
      ["💜", "purple_heart", "coracao roxo"],
      ["💙", "blue_heart", "coracao azul"],
      ["💚", "green_heart", "coracao verde"],
      ["🧡", "orange_heart", "coracao laranja"],
      ["💛", "yellow_heart", "coracao amarelo"],
      ["🖤", "black_heart", "coracao preto"],
      ["🤍", "white_heart", "coracao branco"],
      ["💔", "broken_heart", "coracao partido"],
      ["🔥", "fire", "fogo chama hot"],
      ["✨", "sparkles", "brilho estrelas"],
      ["⭐", "star", "estrela"],
      ["🌟", "glowing_star", "estrela brilho"],
      ["⚡", "zap", "raio rapido"],
      ["💡", "bulb", "ideia luz"],
      ["🎉", "tada", "festa confete parabens"],
      ["🚀", "rocket", "foguete lancar"],
      ["✅", "check", "certo feito ok"],
      ["❌", "cross", "erro nao x"],
      ["⚠️", "warning", "aviso alerta"],
      ["ℹ️", "info", "informacao"],
      ["📌", "pin", "fixar"],
      ["🔗", "link", "ligacao"],
      ["📷", "camera", "foto imagem"],
      ["🎬", "clapper", "video filme"],
      ["🎵", "music", "musica som"],
      ["🎧", "headphones", "auscultadores"],
      ["📚", "books", "livros ler"],
      ["💻", "laptop", "computador codigo"],
      ["📱", "phone", "telemovel mobile"],
      ["🤖", "robot", "ia bot"],
      ["🔒", "lock", "privado seguro"],
      ["🔓", "unlock", "aberto"],
      ["🌍", "earth", "mundo terra"],
      ["☀️", "sun", "sol bomdia"],
      ["🌙", "moon", "lua noite"],
      ["🌈", "rainbow", "arcoiris"],
      ["☔", "rain", "chuva"],
      ["❄️", "snow", "neve frio"],
      ["🌊", "wave_water", "mar onda"],
      ["☕", "coffee", "cafe"],
      ["🍵", "tea", "cha"],
      ["🍺", "beer", "cerveja"],
      ["🍷", "wine", "vinho"],
      ["🍕", "pizza", "comida"],
      ["🍰", "cake", "bolo"],
      ["🐱", "cat", "gato"],
      ["🐶", "dog", "cao"],
      ["🦋", "butterfly", "borboleta bluesky"],
      ["🐘", "elephant", "elefante mastodon"],
      ["🦊", "fox", "raposa"],
      ["🦉", "owl", "mocho"],
      ["🌱", "seedling", "planta crescer"],
      ["🇵🇹", "portugal", "pt bandeira"],
      ["🇪🇺", "eu", "europa"],
      ["🇬🇧", "uk", "reino unido"],
      ["🇺🇸", "us", "eua"],
      ["🇧🇷", "brasil", "br"],
      ["💯", "100", "cem perfeito"],
      ["➕", "plus", "mais"],
      ["💬", "speech", "conversa mensagem"],
      ["🧵", "thread", "fio"]
    ];

    const emojiAcState = {
      ta: null,
      start: 0,
      end: 0,
      items: [],
      activeIdx: 0
    };

    function closeEmojiAc() {
      const menu = $("emojiAcMenu");
      if (menu) menu.hidden = true;
      emojiAcState.ta = null;
      emojiAcState.items = [];
      emojiAcState.activeIdx = 0;
    }

    function positionEmojiAcMenu(ta) {
      const menu = $("emojiAcMenu");
      if (!menu || !ta) return;
      const r = ta.getBoundingClientRect();
      const spaceBelow = window.innerHeight - r.bottom;
      menu.style.left = Math.max(8, Math.min(window.innerWidth - 230, r.left)) + "px";
      if (spaceBelow >= 210 || spaceBelow >= r.top) {
        menu.style.top = Math.min(window.innerHeight - 16, r.bottom + 4) + "px";
        menu.style.bottom = "auto";
      } else {
        menu.style.bottom = (window.innerHeight - r.top + 4) + "px";
        menu.style.top = "auto";
      }
    }

    function renderEmojiAcMenu() {
      const menu = $("emojiAcMenu");
      if (!menu) return;
      if (!emojiAcState.ta || !emojiAcState.items.length) {
        menu.hidden = true;
        return;
      }
      menu.replaceChildren();
      emojiAcState.items.forEach((entry, idx) => {
        const btn = el("button", "mention-ac-item" + (idx === emojiAcState.activeIdx ? " active" : ""));
        btn.type = "button";
        btn.setAttribute("role", "option");
        btn.setAttribute("aria-selected", idx === emojiAcState.activeIdx ? "true" : "false");
        const glyph = el("span", "emoji-ac-glyph", entry[0]);
        const code = el("span", "emoji-ac-code", ":" + entry[1] + ":");
        btn.append(glyph, code);
        btn.onmousedown = (e) => {
          e.preventDefault();
          insertEmojiAc(idx);
        };
        menu.append(btn);
      });
      positionEmojiAcMenu(emojiAcState.ta);
      menu.hidden = false;
    }

    function insertEmojiAc(idx) {
      const ta = emojiAcState.ta;
      const entry = emojiAcState.items[idx];
      if (!ta || !entry) return;
      const val = ta.value;
      const before = val.slice(0, emojiAcState.start);
      const after = val.slice(emojiAcState.end);
      const insertText = entry[0];
      ta.value = before + insertText + after;
      const caret = before.length + insertText.length;
      ta.focus();
      try { ta.setSelectionRange(caret, caret); } catch (_) { }
      ta.dispatchEvent(new Event("input", { bubbles: true }));
      closeEmojiAc();
    }

    function updateEmojiAutocomplete(ta) {
      if (!ta) return;
      const caret = typeof ta.selectionStart === "number" ? ta.selectionStart : ta.value.length;
      const before = ta.value.slice(0, caret);
      const m = before.match(/(^|[\s([{"']):([a-zA-Z0-9_+-]{1,24})$/);
      if (!m) {
        closeEmojiAc();
        return;
      }
      const query = m[2].toLowerCase();
      const matches = [];
      for (const entry of EMOJI_SHORTCODES) {
        const name = entry[1];
        const aliases = entry[2] || "";
        if (name.startsWith(query)) {
          matches.unshift(entry);
        } else if (name.includes(query) || aliases.includes(query)) {
          matches.push(entry);
        }
      }
      if (!matches.length) {
        closeEmojiAc();
        return;
      }
      closeMentionAc();
      emojiAcState.ta = ta;
      emojiAcState.start = caret - m[2].length - 1;
      emojiAcState.end = caret;
      emojiAcState.items = matches.slice(0, 8);
      emojiAcState.activeIdx = 0;
      renderEmojiAcMenu();
    }

    document.addEventListener("input", (e) => {
      const tEl = e.target;
      if (tEl && (tEl.id === "text" || tEl.classList.contains("thread-textarea"))) {
        updateMentionAutocomplete(tEl);
        updateEmojiAutocomplete(tEl);
      } else if (tEl && (tEl.id === "editPostText" || tEl.id === "convoInput" || tEl.id === "newConvoText")) {
        updateEmojiAutocomplete(tEl);
      }
    });

    document.addEventListener("keydown", (e) => {
      const eMenu = $("emojiAcMenu");
      if (eMenu && !eMenu.hidden && emojiAcState.items.length) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          e.stopPropagation();
          emojiAcState.activeIdx = (emojiAcState.activeIdx + 1) % emojiAcState.items.length;
          renderEmojiAcMenu();
          return;
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          e.stopPropagation();
          emojiAcState.activeIdx = (emojiAcState.activeIdx - 1 + emojiAcState.items.length) % emojiAcState.items.length;
          renderEmojiAcMenu();
          return;
        } else if (e.key === "Enter" || e.key === "Tab") {
          e.preventDefault();
          e.stopPropagation();
          insertEmojiAc(emojiAcState.activeIdx);
          return;
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          closeEmojiAc();
          return;
        }
      }
      const menu = $("mentionAcMenu");
      if (!menu || menu.hidden || !mentionAcState.items.length) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        mentionAcState.activeIdx = (mentionAcState.activeIdx + 1) % mentionAcState.items.length;
        renderMentionAcMenu();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        mentionAcState.activeIdx = (mentionAcState.activeIdx - 1 + mentionAcState.items.length) % mentionAcState.items.length;
        renderMentionAcMenu();
      } else if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        insertMentionAc(mentionAcState.activeIdx);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeMentionAc();
      }
    }, true);

    document.addEventListener("click", (e) => {
      const menu = $("mentionAcMenu");
      if (menu && !menu.hidden && !menu.contains(e.target) && e.target !== mentionAcState.ta) {
        closeMentionAc();
      }
      const eMenu = $("emojiAcMenu");
      if (eMenu && !eMenu.hidden && !eMenu.contains(e.target) && e.target !== emojiAcState.ta) {
        closeEmojiAc();
      }
    });

    if ($("addMutedWordBtn") && $("mutedWordInput")) {
      $("addMutedWordBtn").onclick = () => addMutedWord($("mutedWordInput").value);
      $("mutedWordInput").addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          addMutedWord($("mutedWordInput").value);
        }
      });
    }
    if ($("cfgMuteModeSelect")) {
      $("cfgMuteModeSelect").value = muteMode;
      $("cfgMuteModeSelect").onchange = () => {
        muteMode = $("cfgMuteModeSelect").value === "hide" ? "hide" : "warn";
        persistMutedSettings();
        refreshMutedFeeds();
      };
    }
    renderMutedWordsChips();

    if ($("cfgNotifSound")) {
      $("cfgNotifSound").onchange = () => {
        notifSoundEnabled = $("cfgNotifSound").checked;
        localStorage.setItem("mastosky_notif_sound", notifSoundEnabled ? "true" : "false");
        syncPrefsToServer();
        if (notifSoundEnabled) {
          testSpatialSound("reply");
        }
      };
    }

    if ($("cfgNotifSoundPack")) {
      $("cfgNotifSoundPack").onchange = () => {
        const val = $("cfgNotifSoundPack").value;
        notifSoundPack = NOTIF_SOUND_PACKS.includes(val) ? val : "orchid";
        localStorage.setItem("mastosky_notif_pack", notifSoundPack);
        syncPrefsToServer();
        testSpatialSound("reply");
      };
    }

    if ($("cfgNotifVolume")) {
      const updateVolUI = (save) => {
        const pct = Math.max(10, Math.min(100, Number($("cfgNotifVolume").value) || 75));
        notifSoundVolume = pct / 100;
        if ($("cfgNotifVolumeVal")) $("cfgNotifVolumeVal").textContent = pct + "%";
        if (save) {
          localStorage.setItem("mastosky_notif_volume", String(notifSoundVolume));
          testSpatialSound("reply");
        }
      };
      $("cfgNotifVolume").oninput = () => updateVolUI(false);
      $("cfgNotifVolume").onchange = () => updateVolUI(true);
    }

    if ($("cfgNotifDesktop")) {
      $("cfgNotifDesktop").onchange = () => {
        if ($("cfgNotifDesktop").checked) {
          if ("Notification" in window && Notification.permission !== "granted") {
            requestDesktopNotificationPermission();
          } else if ("Notification" in window && Notification.permission === "granted") {
            notifDesktopEnabled = true;
            localStorage.setItem("mastosky_notif_desktop", "true");
          }
        } else {
          notifDesktopEnabled = false;
          localStorage.setItem("mastosky_notif_desktop", "false");
        }
        updateDesktopNotifUI();
      };
    }

    ["Replies", "Likes", "Boosts", "Follows"].forEach(kind => {
      const chk = $("cfgNotifType" + kind);
      if (chk) {
        chk.onchange = () => {
          const k = kind.toLowerCase();
          notifTypesEnabled[k] = chk.checked;
          localStorage.setItem("mastosky_notif_types", JSON.stringify(notifTypesEnabled));
          syncPrefsToServer();
        };
      }
    });

    if ($("netToggleBtn")) {
      $("netToggleBtn").onclick = () => {
        const sel = $("targetSelect");
        if (!sel || networks.length <= 1) return;
        const order = ["all", "bluesky", "mastodon"];
        const curIdx = order.indexOf(sel.value);
        const nextVal = order[(curIdx + 1) % order.length];
        sel.value = nextVal;
        const visSel = $("mastoVisibility");
        if (nextVal !== "mastodon" && visSel && (visSel.value === "private" || visSel.value === "direct")) {
          visSel.value = "public";
          updateVisToggleUI();
        }
        updateNetToggleUI();
        update();
      };
    }

    if ($("visToggleBtn")) {
      $("visToggleBtn").onclick = () => {
        const sel = $("mastoVisibility");
        if (!sel) return;
        const order = ["public", "unlisted", "private", "direct"];
        const curIdx = order.indexOf(sel.value || "public");
        const nextVal = order[(curIdx + 1) % order.length];
        sel.value = nextVal;
        if ((nextVal === "private" || nextVal === "direct") && $("targetSelect") && networks.includes("mastodon")) {
          $("targetSelect").value = "mastodon";
          updateNetToggleUI();
        }
        updateVisToggleUI();
        update();
      };
    }

    document.querySelectorAll(".side-nav-btn[data-tab]").forEach(b => {
      b.onclick = () => selectTabOrScrollTop(b.dataset.tab);
    });
    function isMobileSingleCol() {
      return viewMode !== "deck" && window.innerWidth < 768;
    }

    function updateMobileComposeTitle() {
      const titleEl = $("mobileComposeTitle");
      if (!titleEl) return;
      if (reply) titleEl.textContent = t("actions.reply") || "Responder";
      else if (quote) titleEl.textContent = t("composer.quote_label") || "A citar publicação";
      else titleEl.textContent = t("header.col_compose") || "Novo post";
    }

    function openMobileCompose(focusText = true) {
      if (!isMobileSingleCol()) return;
      updateMobileComposeTitle();
      document.body.classList.add("mobile-compose-open");
      if (focusText) {
        setTimeout(() => $("text")?.focus(), 80);
      }
    }

    function closeMobileCompose() {
      if (!document.body.classList.contains("mobile-compose-open")) return;
      document.body.classList.remove("mobile-compose-open");
      if ($("text")) $("text").blur();
    }

    if ($("closeMobileComposeBtn")) {
      $("closeMobileComposeBtn").onclick = closeMobileCompose;
    }
    if ($("singleComposeWrap")) {
      $("singleComposeWrap").addEventListener("click", (e) => {
        if (e.target === $("singleComposeWrap") && document.body.classList.contains("mobile-compose-open")) {
          closeMobileCompose();
        }
      });
    }

    if ($("sideComposeBtn")) $("sideComposeBtn").onclick = () => {
      if (isMobileSingleCol()) {
        if (document.body.classList.contains("mobile-compose-open")) {
          closeMobileCompose();
        } else {
          openMobileCompose(true);
        }
        return;
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
      setTimeout(() => $("text")?.focus(), 250);
    };
    if ($("sideRefreshBtn")) $("sideRefreshBtn").onclick = () => {
      load();
      loadNotifs();
      if (tab === "explore") loadExplore();
      if (tab === "saved") renderSavedFeed();
      if (tab === "profile") loadProfile(true);
    };
    if ($("sideSettingsBtn")) $("sideSettingsBtn").onclick = () => openSetup(false);
    if ($("sideLangBtn")) $("sideLangBtn").onclick = () => setLang(currentLang === "pt" ? "en" : "pt");
    if ($("sideScrollTopBtn")) $("sideScrollTopBtn").onclick = () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    };

    let updateInfo = null;

    async function checkAppUpdate(manual = false) {
      const statusEl = $("updateStatusText");
      const updateBtn = $("selfUpdateBtn");
      const headerPill = $("headerUpdatePill");
      if (statusEl && manual) statusEl.textContent = t("update.checking");
      try {
        const res = await api(manual ? "/api/version?force=1" : "/api/version");
        if (!res) return;
        updateInfo = res;
        if ($("appVersionBadge")) $("appVersionBadge").textContent = "v" + res.current;

        if (res.has_update) {
          if (headerPill) {
            headerPill.hidden = false;
            const badgeStar = el("span", "star-badge");
            badgeStar.setAttribute("aria-hidden", "true");
            headerPill.replaceChildren(badgeStar, el("span", null, "v" + res.latest));
            headerPill.title = t("update.available_title", { ver: res.latest });
            headerPill.onclick = () => openSetup(false);
          }
          if (statusEl) {
            const wrap = el("span");
            wrap.style.cssText = "color:var(--accent);font-weight:600;display:inline-flex;align-items:center;gap:6px";
            const stStar = el("span", "star-badge");
            stStar.setAttribute("aria-hidden", "true");
            wrap.append(stStar, el("span", null, t("update.available_title", { ver: res.latest })));
            statusEl.replaceChildren(wrap);
          }
          if (updateBtn) updateBtn.style.display = "inline-flex";
        } else {
          if (headerPill) headerPill.hidden = true;
          if (statusEl) {
            statusEl.textContent = t("update.latest");
          }
          if (updateBtn) updateBtn.style.display = "inline-flex";
        }
      } catch (_) {
        if (statusEl && manual) statusEl.textContent = t("update.check_failed");
      }
    }

    async function triggerSelfUpdate() {
      const btn = $("selfUpdateBtn");
      const statusEl = $("updateStatusText");
      if (btn) btn.disabled = true;
      if (statusEl) statusEl.textContent = t("update.updating");
      try {
        const r = await api("/api/self_update", {});
        if (r && r.ok) {
          if (statusEl) statusEl.textContent = t("update.success");
          setTimeout(() => { window.location.reload(); }, 2500);
        } else {
          throw new Error(r?.error || "Falha ao atualizar.");
        }
      } catch (err) {
        if (statusEl) statusEl.textContent = t("update.err") + err.message;
        if (btn) btn.disabled = false;
      }
    }

    if ($("checkUpdateBtn")) $("checkUpdateBtn").onclick = () => checkAppUpdate(true);
    if ($("selfUpdateBtn")) $("selfUpdateBtn").onclick = triggerSelfUpdate;

    function initNewPostsPillDismissers() {
      const pendingRaf = {};
      const checkDismiss = (colId) => {
        const pill = $(colId + "NewPostsPill");
        const hasPendingTl = colId === "timeline" && _deferredTimelineRender;
        if ((!pill || pill.hidden) && !hasPendingTl) return;
        if (pendingRaf[colId]) return;
        pendingRaf[colId] = requestAnimationFrame(() => {
          pendingRaf[colId] = 0;
          const sc = getColScrollContainer(colId);
          const top = sc === window ? window.scrollY : sc.scrollTop;
          if (top < 30) {
            if (pill && !pill.hidden) pill.hidden = true;
            if (colId === "timeline" && _deferredTimelineRender && !isFeedVideoPlaying($("feed"))) {
              _deferredTimelineRender = false;
              render();
            }
          }
        });
      };

      window.addEventListener("scroll", () => {
        if (viewMode === "single") {
          checkDismiss(tab || "timeline");
        }
      }, { passive: true });

      ["timeline", "explore", "notifs"].forEach(c => {
        const el = $("col" + c.charAt(0).toUpperCase() + c.slice(1) + "Body");
        if (el) {
          el.addEventListener("scroll", () => checkDismiss(c), { passive: true });
        }
      });
    }

    function handleIncomingShareParams() {
      try {
        const qs = new URLSearchParams(window.location.search);
        const title = (qs.get("title") || "").trim();
        const text = (qs.get("text") || qs.get("share_text") || "").trim();
        const url = (qs.get("url") || qs.get("share_url") || "").trim();
        if (!title && !text && !url) return;

        const parts = [];
        if (title && (!text || !text.includes(title))) parts.push(title);
        if (text) parts.push(text);
        if (url && (!text || !text.includes(url))) parts.push(url);
        const combined = parts.join("\n").trim();

        if (combined && $("text")) {
          if (viewMode === "single" && tab !== "timeline") setTab("timeline");
          $("text").value = combined;
          if (typeof update === "function") update();
          if (isMobileSingleCol()) {
            openMobileCompose(true);
          } else {
            window.scrollTo({ top: 0, behavior: "smooth" });
            setTimeout(() => $("text")?.focus(), 150);
          }
        }
        if (window.history && window.history.replaceState) {
          window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
        }
      } catch (_) { }
    }

    function initTouchPullToRefresh() {
      if (!("ontouchstart" in window) || $("pullToRefreshIndicator")) return;
      const ind = document.createElement("div");
      ind.id = "pullToRefreshIndicator";
      ind.hidden = true;
      document.body.appendChild(ind);

      let startX = 0;
      let startY = 0;
      let active = false;
      let triggered = false;
      let activeCol = null;

      const hideIndicator = () => {
        ind.classList.remove("visible", "ready");
        ind.style.transform = "translate(-50%, -70px)";
        setTimeout(() => {
          if (!ind.classList.contains("visible")) ind.hidden = true;
        }, 200);
      };

      document.addEventListener("touchstart", (e) => {
        active = false;
        triggered = false;
        activeCol = null;
        if (e.touches.length !== 1) return;
        if (typeof isAnyModalOpen === "function" && isAnyModalOpen()) return;
        if (e.target && e.target.closest && e.target.closest("textarea, input, select, [contenteditable='true']")) return;

        if (viewMode === "deck") {
          const colBody = e.target && e.target.closest ? e.target.closest(".deck-col-body") : null;
          if (!colBody || colBody.scrollTop > 1) return;
          activeCol = colBody;
        } else {
          if ((window.scrollY || document.documentElement.scrollTop || 0) > 1) return;
        }
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        active = true;
      }, { passive: true });

      let _pullRaf = 0;
      document.addEventListener("touchmove", (e) => {
        if (!active || e.touches.length !== 1) return;
        const dx = e.touches[0].clientX - startX;
        const dy = e.touches[0].clientY - startY;
        const atTop = activeCol ? activeCol.scrollTop <= 1 : (window.scrollY || 0) <= 1;
        if (!atTop || dy < 0 || Math.abs(dx) > Math.abs(dy) * 0.9) {
          active = false;
          triggered = false;
          if (_pullRaf) { cancelAnimationFrame(_pullRaf); _pullRaf = 0; }
          hideIndicator();
          return;
        }
        if (dy < 14) return;
        const pull = Math.min(95, (dy - 14) * 0.55);
        triggered = pull >= 45;
        if (_pullRaf) return;
        _pullRaf = requestAnimationFrame(() => {
          _pullRaf = 0;
          if (!active) return;
          ind.hidden = false;
          ind.classList.add("visible");
          ind.classList.toggle("ready", triggered);
          ind.textContent = triggered
            ? (currentLang === "en" ? "↑ Release to refresh" : "↑ Larga para atualizar")
            : (currentLang === "en" ? "↓ Pull to refresh" : "↓ Puxa para atualizar");
          ind.style.transform = `translate(-50%, ${Math.round(pull - 10)}px)`;
        });
      }, { passive: true });

      const onEnd = () => {
        if (!active) return;
        const shouldRefresh = triggered;
        active = false;
        triggered = false;
        if (shouldRefresh) {
          ind.textContent = currentLang === "en" ? "↻ Refreshing..." : "↻ A atualizar...";
          ind.style.transform = "translate(-50%, 6px)";
          const deckColId = activeCol ? activeCol.closest(".deck-col")?.dataset?.col : null;
          if (deckColId === "explore") loadExplore();
          else if (deckColId === "notifs") loadNotifs();
          else if (deckColId === "messages") loadConversations(true);
          else if (deckColId === "lists") loadSelectedListFeed(true);
          else if (deckColId === "profile") loadProfile(true);
          else {
            load();
            loadNotifs();
            loadConversations(true);
            if (viewMode === "single") {
              if (tab === "explore") loadExplore();
              if (tab === "saved") renderSavedFeed();
              if (tab === "profile") loadProfile(true);
            }
          }
          setTimeout(hideIndicator, 650);
        } else {
          hideIndicator();
        }
      };
      document.addEventListener("touchend", onEnd, { passive: true });
      document.addEventListener("touchcancel", onEnd, { passive: true });
    }

    setNavMode(navMode);
    applyI18n();
    applyTheme(currentTheme, false);
    applyViewMode(viewMode);
    updateDraftsBadge();
    refreshScheduledBadge();
    setInterval(() => {
      if (!document.hidden) refreshScheduledBadge();
    }, 30000);
    checkAndRestoreAutoDraft();
    initSavedEvents();
    initConvoEvents();
    initDeckDragAndDrop();
    initDeckScrollTopVisibility();
    initDeckHorizontalNav();
    initMobileHeaderAutoHide();
    initNewPostsPillDismissers();
    syncStatusAndAiConfig();
    updateLanBadges();
    initServerSync();
    initTouchPullToRefresh();
    initListsFeature();
    renderSearchEmptyState();
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
      navigator.serviceWorker.register("/sw.js").catch(() => { });
    }

    const validTabs = ["timeline", "explore", "search", "saved", "notifs", "messages", "lists", "profile"];
    const hashTab = (location.hash || "").replace("#", "");
    let initTab = validTabs.includes(hashTab) ? hashTab : "timeline";
    if (viewMode === "deck" && !deckColumns.includes(initTab)) {
      initTab = deckColumns.includes("timeline")
        ? "timeline"
        : (deckColumns.find(c => validTabs.includes(c)) || "timeline");
    }
    setTab(initTab, true);
    handleIncomingShareParams();
    load();
    loadNotifs();
    if (initTab === "explore" || (viewMode === "deck" && deckColumns.includes("explore"))) loadExplore();
    if (initTab === "saved" || (viewMode === "deck" && deckColumns.includes("saved"))) renderSavedFeed();
    if (initTab === "profile" || (viewMode === "deck" && deckColumns.includes("profile"))) loadProfile();
    if (initTab === "messages" || (viewMode === "deck" && deckColumns.includes("messages"))) loadConversations(true);
    checkAppUpdate(false);
    let lastPollAt = Date.now();
    let needsBackgroundRefresh = false;
    function runPeriodicPoll() {
      lastPollAt = Date.now();
      needsBackgroundRefresh = false;
      load();
      loadNotifs();
      if (tab === "messages" || (viewMode === "deck" && deckColumns.includes("messages"))) {
        if (!activeConvo) loadConversations(true);
      }
      if (tab === "explore" || (viewMode === "deck" && deckColumns.includes("explore"))) loadExplore();
      if (tab === "profile" || (viewMode === "deck" && deckColumns.includes("profile"))) loadProfile(true);
    }
    setInterval(() => {
      if (document.hidden) {
        needsBackgroundRefresh = true;
        return;
      }
      const now = Date.now();
      if (now - lastPollAt >= 120000) {
        runPeriodicPoll();
      } else if (now - lastNotifPollAt >= 60000) {
        loadNotifs();
      }
    }, 60000);
    let lastForegroundResumeAt = 0;
    function handleForegroundResume() {
      if (document.hidden) return;
      const now = Date.now();
      if (now - lastForegroundResumeAt < 1500) return;
      lastForegroundResumeAt = now;
      if (needsBackgroundRefresh || now - lastPollAt >= 120000) {
        refreshScheduledBadge();
        runPeriodicPoll();
      } else if (now - lastNotifPollAt >= 20000) {
        refreshScheduledBadge();
        loadNotifs();
        loadConversations(true);
      }
    }
    document.addEventListener("visibilitychange", handleForegroundResume);
    window.addEventListener("focus", handleForegroundResume);
    setInterval(() => {
      if (!document.hidden) checkAppUpdate(false);
    }, 1800000);

    // ─── Resumo da última semana (Métricas no Perfil) ───
    const WEEKLY_CACHE_TTL_MS = 10 * 60 * 1000;
    const WEEKLY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
    const WEEKLY_MAX_PAGES = 5;
    let weeklySummaryCache = null;
    let weeklySummaryNet = "all";
    let weeklySummaryChartMode = "received";
    let weeklySummaryLoading = false;

    function wkPlainText(rawHtml) {
      const spaced = String(rawHtml || "")
        .replace(/<br\s*\/?>/gi, " ")
        .replace(/<\/(p|div|li|blockquote|h[1-6])>/gi, " ");
      const tmp = document.createElement("div");
      tmp.innerHTML = spaced;
      return (tmp.textContent || tmp.innerText || "").replace(/\s+/g, " ").trim();
    }

    function wkLocalDayKey(dateObj) {
      const y = dateObj.getFullYear();
      const m = String(dateObj.getMonth() + 1).padStart(2, "0");
      const d = String(dateObj.getDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }

    function wkBuildDayBuckets() {
      const days = [];
      const now = new Date();
      const locale = currentLang === "en" ? "en-GB" : "pt-PT";
      const fmtShort = new Intl.DateTimeFormat(locale, { weekday: "short" });
      const fmtLong = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "short" });
      for (let i = 6; i >= 0; i--) {
        const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        days.push({
          key: wkLocalDayKey(dt),
          labelShort: fmtShort.format(dt).replace(/\.$/, ""),
          labelLong: fmtLong.format(dt),
          likes: 0,
          boosts: 0,
          replies: 0,
          follows: 0,
          pubPosts: 0,
          pubReplies: 0
        });
      }
      return days;
    }

    function wkIsInWindow(ts, cutoffMs) {
      if (!ts) return false;
      const ms = Date.parse(ts);
      return Number.isFinite(ms) && ms >= cutoffMs;
    }

    async function wkFetchPaginated(endpoint, cutoffMs) {
      const allItems = [];
      let cursors = {};
      let partial = false;
      let pages = 0;

      while (pages < WEEKLY_MAX_PAGES) {
        const q = new URLSearchParams();
        if (cursors.bluesky) q.set("cursor_bluesky", cursors.bluesky);
        if (cursors.mastodon) q.set("cursor_mastodon", cursors.mastodon);
        const url = endpoint + (q.toString() ? "?" + q.toString() : "");
        const res = await api(url);
        const items = Array.isArray(res?.items) ? res.items : [];
        if (!items.length) break;
        allItems.push(...items);

        let oldestMs = Infinity;
        for (const it of items) {
          const ms = Date.parse(it?.time || "");
          if (Number.isFinite(ms) && ms < oldestMs) oldestMs = ms;
        }
        const next = res?.next || {};
        const nextCursors = {};
        if (next.bluesky && next.bluesky !== cursors.bluesky) nextCursors.bluesky = next.bluesky;
        if (next.mastodon && next.mastodon !== cursors.mastodon) nextCursors.mastodon = next.mastodon;
        const hasMore = Boolean(nextCursors.bluesky || nextCursors.mastodon);
        pages++;

        if (!hasMore || oldestMs < cutoffMs) break;
        if (pages >= WEEKLY_MAX_PAGES) {
          partial = true;
          break;
        }
        cursors = nextCursors;
      }

      return { items: allItems, partial };
    }

    function wkComputeMetrics(data, netFilter, chartMode) {
      const nowMs = Date.now();
      const cutoffMs = nowMs - WEEKLY_WINDOW_MS;
      const days = wkBuildDayBuckets();
      const dayMap = new Map(days.map(d => [d.key, d]));

      const filterFn = (it) => netFilter === "all" || it?.network === netFilter;
      const seenNotifs = new Set();
      const seenPosts = new Set();

      let totalLikes = 0;
      let totalBoosts = 0;
      let totalRepliesIn = 0;
      let totalFollows = 0;
      let totalPosts = 0;
      let totalRepliesOut = 0;

      const netTotals = { bluesky: 0, mastodon: 0 };
      const interactorsMap = new Map();

      let topPost = null;
      let topPostScore = -1;
      let topReply = null;
      let topReplyScore = -1;

      for (const n of (data.notifs || [])) {
        if (!n || !wkIsInWindow(n.time, cutoffMs)) continue;
        const nKey = `${n.network}:${n.id || ""}:${n.kind || ""}:${n.handle || ""}:${n.time || ""}`;
        if (seenNotifs.has(nKey)) continue;
        seenNotifs.add(nKey);

        const isCountsNet = n.network === "bluesky" || n.network === "mastodon";
        const kind = n.kind || "";
        const isLike = kind === "like" || kind === "like_repost";
        const isBoost = kind === "boost" || kind === "boost_repost" || kind === "quote";
        const isReply = kind === "reply" || kind === "mention";
        const isFollow = kind === "follow";

        if (isCountsNet && (isLike || isBoost || isReply || isFollow)) {
          netTotals[n.network]++;
        }
        if (!filterFn(n)) continue;

        const bucket = dayMap.get(wkLocalDayKey(new Date(Date.parse(n.time))));
        if (isLike) {
          totalLikes++;
          if (bucket) bucket.likes++;
        } else if (isBoost) {
          totalBoosts++;
          if (bucket) bucket.boosts++;
        } else if (isReply) {
          totalRepliesIn++;
          if (bucket) bucket.replies++;
        } else if (isFollow) {
          totalFollows++;
          if (bucket) bucket.follows++;
        }

        if ((isLike || isBoost || isReply || isFollow) && n.handle) {
          const iKey = `${n.network}:${String(n.handle).toLowerCase()}`;
          const prev = interactorsMap.get(iKey) || {
            network: n.network,
            name: n.name || n.handle,
            handle: n.handle,
            avatar: n.avatar || "",
            count: 0
          };
          prev.count++;
          if (!prev.avatar && n.avatar) prev.avatar = n.avatar;
          interactorsMap.set(iKey, prev);
        }
      }

      for (const p of (data.posts || [])) {
        if (!p || !wkIsInWindow(p.time, cutoffMs)) continue;
        if (p.boosted_by) continue;
        const pKey = `${p.network}:${p.url || (p.ref && (p.ref.uri || p.ref.id)) || p.time || ""}`;
        if (seenPosts.has(pKey)) continue;
        seenPosts.add(pKey);

        if (p.network === "bluesky" || p.network === "mastodon") {
          netTotals[p.network]++;
        }
        if (!filterFn(p)) continue;

        const isReply = Boolean(p.is_reply || p.reply_to);
        const bucket = dayMap.get(wkLocalDayKey(new Date(Date.parse(p.time))));
        if (isReply) {
          totalRepliesOut++;
          if (bucket) bucket.pubReplies++;
        } else {
          totalPosts++;
          if (bucket) bucket.pubPosts++;
        }

        const likes = Number(p.likes || 0);
        const boosts = Number(p.boosts || 0);
        const replies = Number(p.replies || 0);
        const score = likes + boosts + replies;

        if (isReply) {
          if (score > topReplyScore || (score === topReplyScore && !topReply)) {
            topReplyScore = score;
            topReply = p;
          }
        } else {
          if (score > topPostScore || (score === topPostScore && !topPost)) {
            topPostScore = score;
            topPost = p;
          }
        }
      }

      const activeMode = chartMode === "published" ? "published" : "received";
      let peakDay = null;
      let peakVal = 0;
      for (const d of days) {
        const dayTotal = activeMode === "published"
          ? (d.pubPosts + d.pubReplies)
          : (d.likes + d.boosts + d.replies + d.follows);
        if (dayTotal > peakVal) {
          peakVal = dayTotal;
          peakDay = d;
        }
      }

      let leadingEmptyDays = 0;
      let firstActiveDay = null;
      for (const d of days) {
        const dayTotal = activeMode === "published"
          ? (d.pubPosts + d.pubReplies)
          : (d.likes + d.boosts + d.replies + d.follows);
        if (dayTotal > 0) {
          firstActiveDay = d;
          break;
        }
        leadingEmptyDays++;
      }

      const totalReceived = totalLikes + totalBoosts + totalRepliesIn + totalFollows;
      const totalAuthored = totalPosts + totalRepliesOut;
      const avgPerPost = totalAuthored > 0 ? ((totalLikes + totalBoosts + totalRepliesIn) / totalAuthored).toFixed(1) : null;

      const topInteractors = Array.from(interactorsMap.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 3);

      return {
        days,
        totalPosts,
        totalRepliesOut,
        totalLikes,
        totalBoosts,
        totalRepliesIn,
        totalFollows,
        totalReceived,
        totalAuthored,
        netTotals,
        peakDay,
        peakVal,
        leadingEmptyDays,
        firstActiveDay,
        avgPerPost,
        topPost,
        topReply,
        topInteractors,
        partial: Boolean(data.partial)
      };
    }

    function wkBuildChartSvg(days, mode) {
      const series = mode === "published"
        ? [
            { key: "pubPosts", color: "#0085ff", label: t("weekly.series_pub_posts") },
            { key: "pubReplies", color: "#6364ff", label: t("weekly.series_pub_replies") }
          ]
        : [
            { key: "likes", color: "#f43f5e", label: t("weekly.series_likes") },
            { key: "boosts", color: "#10b981", label: t("weekly.series_boosts") },
            { key: "replies", color: "#0ea5e9", label: t("weekly.series_replies") },
            { key: "follows", color: "#a855f7", label: t("weekly.series_follows") }
          ];

      let maxVal = 0;
      for (const d of days) {
        for (const s of series) {
          if (d[s.key] > maxVal) maxVal = d[s.key];
        }
      }
      const niceMax = maxVal <= 4 ? 4 : Math.ceil(maxVal / 5) * 5;

      const W = 560;
      const H = 196;
      const padL = 34;
      const padR = 12;
      const padT = 14;
      const padB = 30;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;
      const groupW = plotW / 7;
      const gap = 3;
      const barW = Math.min(18, Math.max(6, (groupW - 14 - gap * (series.length - 1)) / series.length));
      const groupInnerW = series.length * barW + (series.length - 1) * gap;

      const ns = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(ns, "svg");
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      svg.setAttribute("class", "weekly-chart-svg");
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", t("weekly.chart_title"));

      const ticks = [0, 0.5, 1];
      for (const tk of ticks) {
        const y = padT + plotH - plotH * tk;
        const line = document.createElementNS(ns, "line");
        line.setAttribute("x1", String(padL));
        line.setAttribute("x2", String(W - padR));
        line.setAttribute("y1", String(y));
        line.setAttribute("y2", String(y));
        line.setAttribute("class", tk === 0 ? "wk-axis-base" : "wk-grid-line");
        svg.appendChild(line);

        const lbl = document.createElementNS(ns, "text");
        lbl.setAttribute("x", String(padL - 8));
        lbl.setAttribute("y", String(y + 4));
        lbl.setAttribute("text-anchor", "end");
        lbl.setAttribute("class", "wk-axis-text");
        lbl.textContent = String(Math.round(niceMax * tk));
        svg.appendChild(lbl);
      }

      days.forEach((d, idx) => {
        const gx = padL + idx * groupW;
        const startX = gx + (groupW - groupInnerW) / 2;

        series.forEach((s, si) => {
          const val = d[s.key] || 0;
          const bh = val > 0 ? Math.max(3, (val / niceMax) * plotH) : 0;
          if (bh > 0) {
            const rect = document.createElementNS(ns, "rect");
            rect.setAttribute("x", String(startX + si * (barW + gap)));
            rect.setAttribute("y", String(padT + plotH - bh));
            rect.setAttribute("width", String(barW));
            rect.setAttribute("height", String(bh));
            rect.setAttribute("rx", "3");
            rect.setAttribute("fill", s.color);
            const title = document.createElementNS(ns, "title");
            title.textContent = `${d.labelLong} — ${s.label}: ${val}`;
            rect.appendChild(title);
            svg.appendChild(rect);
          }
        });

        const xl = document.createElementNS(ns, "text");
        xl.setAttribute("x", String(gx + groupW / 2));
        xl.setAttribute("y", String(H - 10));
        xl.setAttribute("text-anchor", "middle");
        xl.setAttribute("class", "wk-axis-text");
        xl.textContent = d.labelShort;
        svg.appendChild(xl);
      });

      const legend = el("div", "weekly-chart-legend");
      for (const s of series) {
        const item = el("span", "weekly-legend-item");
        const dot = el("span", "weekly-legend-dot");
        dot.style.background = s.color;
        item.append(dot, el("span", "", s.label));
        legend.append(item);
      }

      return { svg, legend };
    }

    function wkBuildHighlightCard(titleText, post, emptyText) {
      const wrap = el("div", "weekly-card weekly-highlight");
      const head = el("div", "weekly-card-title", titleText);
      wrap.append(head);

      if (!post) {
        wrap.append(el("div", "weekly-highlight-empty", emptyText));
        return wrap;
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "weekly-highlight-btn";
      btn.onclick = () => {
        closeWeeklySummaryModal();
        if (typeof openThread === "function") openThread(post);
      };

      const snippetText = wkPlainText(post.html || post.text || "") || (post.cw ? String(post.cw) : "…");
      const snippet = el("div", "weekly-highlight-text", snippetText.length > 180 ? snippetText.slice(0, 177) + "…" : snippetText);

      const meta = el("div", "weekly-highlight-meta");
      const likes = el("span", "wk-stat wk-stat-like");
      likes.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-heart" /></svg> ${Number(post.likes || 0)}`;
      const boosts = el("span", "wk-stat wk-stat-boost");
      boosts.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-repost" /></svg> ${Number(post.boosts || 0)}`;
      const replies = el("span", "wk-stat wk-stat-reply");
      replies.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-reply" /></svg> ${Number(post.replies || 0)}`;
      meta.append(likes, boosts, replies, netBadge(post.network));

      const arrow = document.createElement("span");
      arrow.className = "weekly-highlight-arrow";
      arrow.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-arrow-right" /></svg>`;

      const left = el("div", "weekly-highlight-content");
      left.append(snippet, meta);
      btn.append(left, arrow);
      wrap.append(btn);
      return wrap;
    }

    function renderWeeklySummary() {
      const body = $("weeklySummaryBody");
      if (!body || !weeklySummaryCache) return;
      body.replaceChildren();

      const m = wkComputeMetrics(weeklySummaryCache, weeklySummaryNet, weeklySummaryChartMode);

      if (m.partial) {
        body.append(el("div", "weekly-note", t("weekly.partial_note")));
      }

      if (m.totalReceived === 0 && m.totalAuthored === 0) {
        body.append(el("div", "empty", t("weekly.empty")));
        return;
      }

      // KPIs
      const kpiGrid = el("div", "weekly-kpi-grid");
      const kpis = [
        { val: m.totalPosts, label: t("weekly.kpi_posts"), cls: "wk-kpi-posts" },
        { val: m.totalRepliesOut, label: t("weekly.kpi_replies"), cls: "wk-kpi-replies" },
        { val: m.totalLikes, label: t("weekly.kpi_likes"), cls: "wk-kpi-likes" },
        { val: m.totalBoosts, label: t("weekly.kpi_boosts"), cls: "wk-kpi-boosts" },
        { val: m.totalFollows, label: t("weekly.kpi_follows"), cls: "wk-kpi-follows" }
      ];
      for (const k of kpis) {
        const tile = el("div", "weekly-kpi " + k.cls);
        tile.append(el("div", "weekly-kpi-val", String(k.val)), el("div", "weekly-kpi-label", k.label));
        kpiGrid.append(tile);
      }
      body.append(kpiGrid);

      // Distribuição por rede (quando em "Ambas" e ambas têm dados)
      const totalNetSum = m.netTotals.bluesky + m.netTotals.mastodon;
      if (weeklySummaryNet === "all" && totalNetSum > 0 && m.netTotals.bluesky > 0 && m.netTotals.mastodon > 0) {
        const bskyPct = Math.round((m.netTotals.bluesky / totalNetSum) * 100);
        const mastoPct = 100 - bskyPct;
        const splitCard = el("div", "weekly-card weekly-split-card");
        const splitHead = el("div", "weekly-split-head");
        const pctWrap = el("span", "weekly-split-pcts");
        const bItem = el("span", "weekly-split-legend-item");
        const bDot = el("span", "weekly-legend-dot");
        bDot.style.background = "#0085ff";
        bItem.append(bDot, el("span", "", `Bluesky ${bskyPct}%`));
        const mItem = el("span", "weekly-split-legend-item");
        const mDot = el("span", "weekly-legend-dot");
        mDot.style.background = "#6364ff";
        mItem.append(mDot, el("span", "", `Mastodon ${mastoPct}%`));
        pctWrap.append(bItem, mItem);
        splitHead.append(
          el("span", "weekly-card-title", t("weekly.network_split")),
          pctWrap
        );
        const bar = el("div", "weekly-split-bar");
        const segB = el("div", "weekly-split-bsky");
        segB.style.width = `${bskyPct}%`;
        const segM = el("div", "weekly-split-masto");
        segM.style.width = `${mastoPct}%`;
        bar.append(segB, segM);
        splitCard.append(splitHead, bar);
        body.append(splitCard);
      }

      // Gráfico diário
      const chartCard = el("div", "weekly-card weekly-chart-card");
      const chartHead = el("div", "weekly-chart-head");
      chartHead.append(el("div", "weekly-card-title", t("weekly.chart_title")));
      const modePills = el("div", "tl-filter-pills weekly-mode-pills");
      for (const mode of ["received", "published"]) {
        const btn = el("button", "tl-pill" + (weeklySummaryChartMode === mode ? " active" : ""), t(mode === "received" ? "weekly.mode_received" : "weekly.mode_published"));
        btn.type = "button";
        btn.onclick = () => {
          weeklySummaryChartMode = mode;
          renderWeeklySummary();
        };
        modePills.append(btn);
      }
      chartHead.append(modePills);

      const { svg, legend } = wkBuildChartSvg(m.days, weeklySummaryChartMode);
      chartCard.append(chartHead, svg, legend);
      body.append(chartCard);

      // Insight curto
      const insights = [];
      if (m.peakDay && m.peakVal > 0) {
        insights.push(t(weeklySummaryChartMode === "published" ? "weekly.insight_peak_published" : "weekly.insight_peak_received", { day: m.peakDay.labelLong }));
      }
      if (m.avgPerPost !== null) {
        insights.push(t("weekly.insight_avg", { avg: m.avgPerPost }));
      }
      if (insights.length) {
        body.append(el("div", "weekly-insight", insights.join(" · ")));
      }
      if (m.leadingEmptyDays >= 2 && m.firstActiveDay) {
        body.append(el("div", "weekly-chart-gap-note", t("weekly.no_data_before", { day: m.firstActiveDay.labelLong })));
      }

      // Destaques (Publicação + Resposta mais populares)
      const hiGrid = el("div", "weekly-highlights-grid");
      hiGrid.append(
        wkBuildHighlightCard(t("weekly.top_post"), m.topPost, t("weekly.no_top_post")),
        wkBuildHighlightCard(t("weekly.top_reply"), m.topReply, t("weekly.no_top_reply"))
      );
      body.append(hiGrid);

      // Quem mais interagiu
      if (m.topInteractors.length) {
        const intCard = el("div", "weekly-card");
        intCard.append(el("div", "weekly-card-title", t("weekly.top_interactors")));
        const list = el("div", "weekly-interactors-list");
        for (const u of m.topInteractors) {
          const row = document.createElement("button");
          row.type = "button";
          row.className = "weekly-interactor-row";
          row.onclick = () => {
            closeWeeklySummaryModal();
            if (typeof openUserProfile === "function") {
              openUserProfile(u.network, String(u.handle || "").replace(/^@/, ""));
            }
          };
          const av = u.avatar ? el("img", "weekly-interactor-av") : el("div", "weekly-interactor-av ph");
          if (u.avatar) {
            av.src = su(u.avatar) || "";
            av.alt = u.name || "";
            av.loading = "lazy";
          }
          const info = el("div", "weekly-interactor-info");
          const nm = el("div", "weekly-interactor-name");
          nm.append(el("span", "", u.name || u.handle), netBadge(u.network));
          info.append(nm, el("div", "weekly-interactor-handle", u.handle));
          const cnt = el("div", "weekly-interactor-count", t("weekly.interactions_count", { n: u.count }));
          row.append(av, info, cnt);
          list.append(row);
        }
        intCard.append(list);
        body.append(intCard);
      }
    }

    function setWeeklySummaryNet(net) {
      weeklySummaryNet = net || "all";
      document.querySelectorAll("#weeklyNetPills .tl-pill").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.wkNet === weeklySummaryNet);
      });
      if (weeklySummaryCache) renderWeeklySummary();
    }

    function closeWeeklySummaryModal() {
      const overlay = $("weeklySummaryOverlay");
      if (overlay) overlay.hidden = true;
    }

    async function openWeeklySummaryModal(forceRefresh = false) {
      const overlay = $("weeklySummaryOverlay");
      const body = $("weeklySummaryBody");
      if (!overlay || !body) return;
      overlay.hidden = false;

      if (!forceRefresh && weeklySummaryCache && (Date.now() - weeklySummaryCache.fetchedAt < WEEKLY_CACHE_TTL_MS)) {
        renderWeeklySummary();
        return;
      }

      if (weeklySummaryLoading) return;
      weeklySummaryLoading = true;
      const refreshBtn = $("refreshWeeklySummaryBtn");
      if (refreshBtn) refreshBtn.disabled = true;
      body.replaceChildren(el("div", "empty", t("weekly.loading")));

      try {
        const cutoffMs = Date.now() - WEEKLY_WINDOW_MS;
        const [notifsRes, postsRes] = await Promise.all([
          wkFetchPaginated("/api/notifications", cutoffMs),
          wkFetchPaginated("/api/profile/feed", cutoffMs)
        ]);
        weeklySummaryCache = {
          fetchedAt: Date.now(),
          notifs: notifsRes.items,
          posts: postsRes.items,
          partial: Boolean(notifsRes.partial || postsRes.partial)
        };
        renderWeeklySummary();
      } catch (e) {
        body.replaceChildren(el("div", "banner", t("weekly.error", { err: e.message || String(e) })));
      } finally {
        weeklySummaryLoading = false;
        if (refreshBtn) refreshBtn.disabled = false;
      }
    }

    if ($("weeklySummaryOverlay")) {
      $("weeklySummaryOverlay").addEventListener("click", (e) => {
        if (e.target === $("weeklySummaryOverlay")) closeWeeklySummaryModal();
      });
    }
