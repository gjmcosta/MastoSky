    function openCropModal(imgObj, onApply) {
      const overlay = $("cropModalOverlay");
      const canvas = $("cropCanvas");
      const rectEl = $("cropRect");
      const handleEl = $("cropHandle");
      if (!overlay || !canvas || !rectEl || !imgObj || !imgObj.data) return;

      const sourceImg = new Image();
      sourceImg.onload = () => {
        const maxW = Math.min(500, window.innerWidth - 64);
        const maxH = Math.min(400, Math.round(window.innerHeight * 0.52));
        const scale = Math.min(1, maxW / sourceImg.width, maxH / sourceImg.height);
        const dispW = Math.max(80, Math.round(sourceImg.width * scale));
        const dispH = Math.max(80, Math.round(sourceImg.height * scale));
        canvas.width = dispW;
        canvas.height = dispH;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(sourceImg, 0, 0, dispW, dispH);

        let ratio = null;
        let box = { x: 0, y: 0, w: dispW, h: dispH };

        const syncBox = () => {
          rectEl.style.left = box.x + "px";
          rectEl.style.top = box.y + "px";
          rectEl.style.width = box.w + "px";
          rectEl.style.height = box.h + "px";
        };

        const applyRatio = (rVal) => {
          ratio = rVal === "free" ? null : Number(rVal);
          document.querySelectorAll("#cropPresets [data-crop-ratio]").forEach(b => {
            b.classList.toggle("active", b.getAttribute("data-crop-ratio") === String(rVal));
          });
          if (!ratio) {
            box = { x: 0, y: 0, w: dispW, h: dispH };
          } else {
            let w = dispW;
            let h = w / ratio;
            if (h > dispH) {
              h = dispH;
              w = h * ratio;
            }
            box = {
              x: Math.round((dispW - w) / 2),
              y: Math.round((dispH - h) / 2),
              w: Math.round(w),
              h: Math.round(h)
            };
          }
          syncBox();
        };

        document.querySelectorAll("#cropPresets [data-crop-ratio]").forEach(b => {
          b.onclick = () => applyRatio(b.getAttribute("data-crop-ratio"));
        });
        applyRatio("free");

        let dragMode = null;
        let startPt = { x: 0, y: 0 };
        let startBox = null;

        const onPointerDown = (mode, e) => {
          e.preventDefault();
          e.stopPropagation();
          dragMode = mode;
          startPt = { x: e.clientX, y: e.clientY };
          startBox = { ...box };
        };
        rectEl.onpointerdown = (e) => onPointerDown("move", e);
        handleEl.onpointerdown = (e) => onPointerDown("resize", e);

        const onPointerMove = (e) => {
          if (!dragMode || !startBox) return;
          const dx = e.clientX - startPt.x;
          const dy = e.clientY - startPt.y;
          if (dragMode === "move") {
            box.x = Math.max(0, Math.min(dispW - startBox.w, Math.round(startBox.x + dx)));
            box.y = Math.max(0, Math.min(dispH - startBox.h, Math.round(startBox.y + dy)));
          } else {
            let nw = Math.max(36, Math.min(dispW - startBox.x, Math.round(startBox.w + dx)));
            let nh = ratio ? Math.round(nw / ratio) : Math.max(36, Math.min(dispH - startBox.y, Math.round(startBox.h + dy)));
            if (ratio && startBox.y + nh > dispH) {
              nh = dispH - startBox.y;
              nw = Math.round(nh * ratio);
            }
            if (nw >= 36 && nh >= 36) {
              box.w = nw;
              box.h = nh;
            }
          }
          syncBox();
        };
        const onPointerUp = () => { dragMode = null; };

        window.addEventListener("pointermove", onPointerMove);
        window.addEventListener("pointerup", onPointerUp);

        const cleanup = () => {
          window.removeEventListener("pointermove", onPointerMove);
          window.removeEventListener("pointerup", onPointerUp);
          overlay.hidden = true;
        };

        $("closeCropModal").onclick = cleanup;
        $("cancelCropBtn").onclick = cleanup;
        overlay.onclick = (e) => { if (e.target === overlay) cleanup(); };
        $("applyCropBtn").onclick = () => {
          const sx = Math.round((box.x / dispW) * sourceImg.width);
          const sy = Math.round((box.y / dispH) * sourceImg.height);
          const sw = Math.max(1, Math.round((box.w / dispW) * sourceImg.width));
          const sh = Math.max(1, Math.round((box.h / dispH) * sourceImg.height));
          const out = document.createElement("canvas");
          out.width = sw;
          out.height = sh;
          out.getContext("2d").drawImage(sourceImg, sx, sy, sw, sh, 0, 0, sw, sh);
          const isPng = imgObj.data.startsWith("data:image/png");
          imgObj.data = out.toDataURL(isPng ? "image/png" : "image/jpeg", 0.92);
          imgObj.aspectRatio = { width: sw, height: sh };
          cleanup();
          if (onApply) onApply();
        };

        overlay.hidden = false;
      };
      sourceImg.src = imgObj.data;
    }

    let _altModalState = null;

    function closeAltTextModal() {
      const overlay = $("altTextModalOverlay");
      const vid = $("altModalVideo");
      const msg = $("altModalMsg");
      const aiBtn = $("altModalAiBtn");
      if (vid) {
        try { vid.pause(); } catch (_) { }
        vid.removeAttribute("src");
        try { vid.load(); } catch (_) { }
        vid.hidden = true;
      }
      if (aiBtn) {
        aiBtn.classList.remove("loading");
        aiBtn.disabled = false;
      }
      if (msg) { msg.className = "msg"; msg.textContent = ""; }
      _altModalState = null;
      if (overlay && !overlay.hidden) {
        overlay.hidden = true;
        restoreModalFocus();
      }
    }

    function openAltTextModal(opts) {
      const overlay = $("altTextModalOverlay");
      const imgEl = $("altModalImg");
      const vidEl = $("altModalVideo");
      const ta = $("altModalTextarea");
      const cnt = $("altModalCount");
      const aiBtn = $("altModalAiBtn");
      const hint = $("altModalHint");
      const msg = $("altModalMsg");
      const saveBtn = $("saveAltModalBtn");
      const cancelBtn = $("cancelAltModalBtn");
      const closeBtn = $("closeAltTextModal");
      if (!overlay || !ta || !opts || !opts.item) return;

      const isVideo = opts.kind === "video";
      const maxLen = 2000;
      const syncCount = () => {
        if (cnt) cnt.textContent = `${ta.value.length} / ${maxLen}`;
      };

      rememberModalFocus();
      _altModalState = opts;
      if (msg) { msg.className = "msg"; msg.textContent = ""; }

      if (imgEl && vidEl) {
        if (isVideo) {
          imgEl.hidden = true;
          imgEl.removeAttribute("src");
          vidEl.hidden = false;
          if (opts.previewUrl) vidEl.src = opts.previewUrl;
        } else {
          vidEl.hidden = true;
          vidEl.removeAttribute("src");
          imgEl.hidden = false;
          imgEl.src = opts.previewUrl || opts.item.data || "";
        }
      }

      if (hint) {
        hint.textContent = isVideo
          ? (t("composer.alt_modal_video_hint") || "Descreve o que acontece no vídeo para leitores de ecrã.")
          : (t("composer.alt_modal_img_hint") || "Descreve o elemento principal e transcreve texto visível relevante.");
      }

      ta.maxLength = maxLen;
      ta.placeholder = isVideo
        ? (t("composer.video_alt_ph") || "Descrição acessível do vídeo (alt text)...")
        : (t("composer.img_alt_ph") || "Descrição (alt text)...");
      ta.value = opts.item.alt || "";
      syncCount();
      ta.oninput = syncCount;

      if (aiBtn) {
        aiBtn.hidden = isVideo;
        aiBtn.classList.remove("loading");
        aiBtn.disabled = false;
        aiBtn.onclick = async () => {
          if (isVideo) return;
          if (msg) { msg.className = "msg"; msg.textContent = ""; }
          await requestAiAltForImage(opts.item, ta, aiBtn, {
            onUpdate: () => {
              syncCount();
              if (typeof opts.onSave === "function") opts.onSave(true);
            },
            onError: (errMsg) => {
              if (msg) {
                msg.className = "msg err";
                msg.textContent = errMsg;
              }
            }
          });
        };
      }

      const saveAndClose = () => {
        if (!_altModalState) return;
        opts.item.alt = ta.value.trim();
        if (typeof opts.onSave === "function") opts.onSave(false);
        closeAltTextModal();
      };

      if (saveBtn) saveBtn.onclick = saveAndClose;
      if (cancelBtn) cancelBtn.onclick = closeAltTextModal;
      if (closeBtn) closeBtn.onclick = closeAltTextModal;
      overlay.onclick = (e) => { if (e.target === overlay) closeAltTextModal(); };
      ta.onkeydown = (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
          e.preventDefault();
          saveAndClose();
        }
      };

      overlay.hidden = false;
      requestAnimationFrame(() => {
        ta.focus();
        try {
          const end = ta.value.length;
          ta.setSelectionRange(end, end);
        } catch (_) { }
      });
    }

    function createSparklesIcon(size) {
      const ns = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(ns, "svg");
      svg.setAttribute("class", "ico");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      svg.style.width = size + "px";
      svg.style.height = size + "px";
      const use = document.createElementNS(ns, "use");
      use.setAttribute("href", "#i-sparkles");
      svg.append(use);
      return svg;
    }

    function createEditIcon(size) {
      const ns = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(ns, "svg");
      svg.setAttribute("class", "ico");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      svg.style.width = size + "px";
      svg.style.height = size + "px";
      const use = document.createElementNS(ns, "use");
      use.setAttribute("href", "#i-edit");
      svg.append(use);
      return svg;
    }

    function buildAltTrigger(kind, item, onOpen) {
      const btn = el("button", "prev-alt-trigger" + (kind === "video" ? " is-video" : ""));
      btn.type = "button";
      const sync = () => {
        const val = (item && item.alt ? String(item.alt) : "").trim();
        btn.replaceChildren();
        btn.classList.toggle("is-empty", !val);
        const txt = el("span", "prev-alt-trigger-text");
        if (val) {
          txt.textContent = val;
          btn.title = val;
          btn.setAttribute("aria-label", (t("composer.alt_modal_edit") || "Editar ALT") + ": " + val);
          btn.append(txt, createEditIcon(11));
        } else {
          txt.textContent = t("composer.alt_modal_add") || "Adicionar ALT";
          btn.title = t("composer.alt_modal_add") || "Adicionar ALT";
          btn.setAttribute("aria-label", t("composer.alt_modal_add") || "Adicionar ALT");
          btn.append(txt);
        }
      };
      btn.onclick = (e) => {
        e.stopPropagation();
        onOpen();
      };
      sync();
      return { btn, sync };
    }

    function renderPreviews() {
      const box = $("previews");
      box.replaceChildren();
      const btn = $("attachBtn") || $("attachLabel");

      if (attachedVideo) {
        box.hidden = false;
        if (btn) btn.setAttribute("disabled", "true");
        if ($("pasteImgBtn")) $("pasteImgBtn").setAttribute("disabled", "true");
        if ($("gifBtn")) $("gifBtn").setAttribute("disabled", "true");
        if ($("pollBtn")) $("pollBtn").setAttribute("disabled", "true");

        const card = el("div", "prev-card prev-card-video");

        const statusRow = el("div", "prev-video-status");
        const readyBadge = el("span", "prev-video-badge-ready", "✓ " + (t("composer.video_ready") || "Vídeo pronto para publicar"));

        const metaParts = [];
        if (attachedVideo.duration > 0) metaParts.push(formatDuration(attachedVideo.duration));
        if (attachedVideo.size > 0) metaParts.push(formatFileSize(attachedVideo.size));
        if (attachedVideo.aspectRatio && attachedVideo.aspectRatio.width) {
          metaParts.push(attachedVideo.aspectRatio.width + "×" + attachedVideo.aspectRatio.height);
        }
        const metaSpan = el("span", "prev-video-meta", metaParts.join(" • "));
        statusRow.append(readyBadge, metaSpan);

        const vidWrap = el("div", "prev-video-player-wrap");
        const vidEl = document.createElement("video");
        vidEl.src = attachedVideo.objectUrl || attachedVideo.data;
        if (attachedVideo.poster) vidEl.poster = attachedVideo.poster;
        vidEl.controls = true;
        vidEl.playsInline = true;
        vidEl.preload = "auto";
        vidEl.style.width = "100%";
        vidEl.style.maxHeight = "190px";
        vidEl.style.borderRadius = "6px";
        vidEl.style.background = "#000";
        vidEl.style.display = "block";

        vidEl.addEventListener("loadeddata", () => {
          if (!attachedVideo.poster && vidEl.videoWidth) {
            try {
              const c = document.createElement("canvas");
              c.width = vidEl.videoWidth;
              c.height = vidEl.videoHeight;
              c.getContext("2d").drawImage(vidEl, 0, 0, c.width, c.height);
              attachedVideo.poster = c.toDataURL("image/jpeg", 0.8);
              vidEl.poster = attachedVideo.poster;
            } catch (_) { }
          }
        });

        vidEl.onerror = () => {
          vidWrap.replaceChildren();
          const fb = el("div", "prev-video-fallback");
          const hint = el("span", null, "Pré-visualização não suportada pelo navegador, pronto para envio");
          hint.style.fontSize = "11px";
          hint.style.color = "var(--muted)";
          fb.append("🎥 ", el("strong", null, attachedVideo.name || "Vídeo"), document.createElement("br"), hint);
          vidWrap.append(fb);
        };

        vidWrap.append(vidEl);

        const fileLabel = el("div", "prev-video-name", attachedVideo.name || "video.mp4");
        fileLabel.title = attachedVideo.name || "video.mp4";

        const rm = el("button", "rm", "✕");
        rm.title = t("composer.video_remove") || "Remover vídeo";
        rm.onclick = () => {
          if (attachedVideo && attachedVideo.objectUrl) {
            try { URL.revokeObjectURL(attachedVideo.objectUrl); } catch (_) { }
          }
          attachedVideo = null;
          renderPreviews();
          update();
        };

        const inpWrap = el("div", "prev-alt-wrap");
        const videoRef = attachedVideo;
        let syncAltTrigger = () => { };
        const openVideoAlt = () => {
          if (!videoRef) return;
          openAltTextModal({
            kind: "video",
            item: videoRef,
            previewUrl: videoRef.objectUrl || "",
            onSave: () => syncAltTrigger()
          });
        };
        const trig = buildAltTrigger("video", videoRef, openVideoAlt);
        syncAltTrigger = trig.sync;
        inpWrap.append(trig.btn);
        card.append(rm, statusRow, vidWrap, fileLabel, inpWrap);
        box.append(card);
        return;
      }

      if (!images.length) {
        box.hidden = true;
        if (btn) btn.removeAttribute("disabled");
        if ($("gifBtn") && !hasPoll) $("gifBtn").removeAttribute("disabled");
        return;
      }
      box.hidden = false;
      if (images.length >= 4) {
        if (btn) btn.setAttribute("disabled", "true");
      } else {
        if (btn) btn.removeAttribute("disabled");
      }
      images.forEach((img, idx) => {
        const card = el("div", "prev-card");
        const thumb = el("img");
        thumb.src = img.data;
        thumb.alt = "";
        thumb.style.cursor = "zoom-in";
        thumb.title = t("composer.img_view");
        thumb.onclick = () => openImageLightbox([img.data], 0);

        const rm = el("button", "rm", "✕");
        rm.title = t("composer.img_remove");
        rm.onclick = () => {
          images.splice(idx, 1);
          renderPreviews();
          update();
        };
        const inpWrap = el("div", "prev-alt-wrap");
        let syncAltBadge = () => { };
        let syncAltTrigger = () => { };
        const openImgAlt = () => {
          openAltTextModal({
            kind: "image",
            item: img,
            previewUrl: img.data,
            onSave: () => {
              syncAltBadge();
              syncAltTrigger();
            }
          });
        };
        syncAltBadge = attachAltBadge(card, img, openImgAlt);
        const trig = buildAltTrigger("image", img, openImgAlt);
        syncAltTrigger = trig.sync;

        const aiBtn = el("button", "prev-ai-btn prev-ai-quick-btn");
        aiBtn.type = "button";
        aiBtn.title = t("composer.ai_alt_btn_title");
        aiBtn.setAttribute("aria-label", t("composer.ai_alt_btn_title"));
        aiBtn.append(createSparklesIcon(13));
        aiBtn.onclick = (e) => {
          e.stopPropagation();
          requestAiAltForImage(img, null, aiBtn, {
            onUpdate: () => {
              syncAltBadge();
              syncAltTrigger();
            }
          });
        };

        inpWrap.append(trig.btn, aiBtn);
        const toolsBar = attachImageCardControls(card, images, idx, renderPreviews);
        card.append(thumb, toolsBar, inpWrap, rm);
        box.append(card);
      });
    }

    async function handleImageFiles(files) {
      if (!files || !files.length) return;
      const vidFile = Array.from(files).find(isVideoFile);
      const imgFiles = Array.from(files).filter(f => !isVideoFile(f));

      if (vidFile) {
        if (hasPoll) {
          $("msg").className = "msg err";
          $("msg").textContent = t("composer.video_disabled_poll");
          return;
        }
        if (images.length > 0 || imgFiles.length > 0) {
          $("msg").className = "msg err";
          $("msg").textContent = t("composer.video_disabled_images");
          return;
        }
        if (vidFile.size > 50 * 1024 * 1024) {
          $("msg").className = "msg err";
          $("msg").textContent = t("composer.video_too_large");
          return;
        }
        if (attachedVideo && attachedVideo.objectUrl) {
          try { URL.revokeObjectURL(attachedVideo.objectUrl); } catch (_) { }
        }
        renderVideoLoadingPreview($("previews"), vidFile);
        try {
          const vObj = await processVideo(vidFile);
          if (vObj.duration > 600) {
            throw new Error(t("composer.video_duration_too_long"));
          }
          attachedVideo = vObj;
          $("msg").textContent = "";
        } catch (err) {
          $("msg").className = "msg err";
          $("msg").textContent = err.message || "Erro ao processar vídeo.";
        }
        renderPreviews();
        update();
        return;
      }

      if (attachedVideo) {
        $("msg").className = "msg err";
        $("msg").textContent = t("composer.video_disabled_images");
        return;
      }
      if (hasPoll) {
        $("msg").className = "msg err";
        $("msg").textContent = t("composer.attach_disabled_poll");
        return;
      }
      const remaining = 4 - images.length;
      if (remaining <= 0) {
        $("msg").className = "msg err";
        $("msg").textContent = t("composer.attach_disabled_max");
        return;
      }
      const toProcess = Array.from(imgFiles).slice(0, remaining);
      $("msg").className = "msg";
      $("msg").textContent = t("composer.img_processing");
      const newlyAdded = [];
      try {
        for (const f of toProcess) {
          const proc = await processImage(f);
          images.push(proc);
          newlyAdded.push(proc);
        }
        $("msg").textContent = "";
      } catch (err) {
        $("msg").className = "msg err";
        $("msg").textContent = err.message || t("composer.img_err");
      }
      renderPreviews();
      update();

      if (aiConfig && aiConfig.provider && aiConfig.provider !== "none" && aiConfig.auto && newlyAdded.length) {
        triggerAutoAltForMainImages(newlyAdded);
      }
    }

    function isImageCandidate(f) {
      if (!f) return false;
      if (f.type && f.type.startsWith("image/")) return true;
      if (f.name && /\.(png|jpe?g|gif|webp|bmp|svg|avif|heic|heif|tiff?)$/i.test(f.name)) return true;
      // Se kind era "file" e tem tamanho > 0, é candidato a imagem (comum em screenshots colados)
      return Boolean(f.size && f.size > 0);
    }

    function dataUriToBlob(dataUri) {
      try {
        const parts = dataUri.split(",");
        if (parts.length < 2) return null;
        const meta = parts[0];
        const base64 = parts[1];
        const mimeMatch = meta.match(/:(.*?);/);
        const mime = mimeMatch ? mimeMatch[1] : "image/png";
        const binary = atob(base64);
        const len = binary.length;
        const u8arr = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          u8arr[i] = binary.charCodeAt(i);
        }
        return new Blob([u8arr], { type: mime });
      } catch (_) {
        return null;
      }
    }

    function extractImageFilesSync(cd) {
      if (!cd) return [];
      const files = [];

      // 1. Procurar em cd.items (DataTransferItemList)
      if (cd.items && cd.items.length) {
        for (let i = 0; i < cd.items.length; i++) {
          const it = cd.items[i];
          if (it.kind === "file" || (it.type && it.type.startsWith("image/"))) {
            try {
              const f = it.getAsFile();
              if (f && isImageCandidate(f)) {
                files.push(f);
              }
            } catch (_) { }
          }
        }
      }

      // 2. Fallback: procurar em cd.files (FileList)
      if (!files.length && cd.files && cd.files.length) {
        for (let i = 0; i < cd.files.length; i++) {
          const f = cd.files[i];
          if (f && isImageCandidate(f)) {
            files.push(f);
          }
        }
      }

      // 3. Fallback síncrono: verificar se HTML contém imagem base64 (data URI)
      if (!files.length) {
        try {
          const html = cd.getData("text/html");
          if (html) {
            const m = html.match(/<img[^>]+src=["'](data:image\/([^;]+);base64,[a-zA-Z0-9+/=]+)["']/i);
            if (m && m[1]) {
              const b = dataUriToBlob(m[1]);
              if (b && b.size > 0) files.push(b);
            }
          }
        } catch (_) { }
      }

      return files;
    }

    async function extractBlobsFromClipboardApi(rethrow = false) {
      if (!navigator.clipboard || !navigator.clipboard.read) return [];
      try {
        const items = await navigator.clipboard.read();
        const blobs = [];
        for (const it of items) {
          for (const type of it.types) {
            if (type.startsWith("image/")) {
              const b = await it.getType(type);
              if (b && b.size > 0) {
                blobs.push(b);
                break;
              }
            }
          }
          if (!blobs.length && it.types.includes("text/html")) {
            try {
              const htmlBlob = await it.getType("text/html");
              const htmlText = await htmlBlob.text();
              const mData = htmlText.match(/<img[^>]+src=["'](data:image\/([^;]+);base64,[a-zA-Z0-9+/=]+)["']/i);
              if (mData) {
                const b = dataUriToBlob(mData[1]);
                if (b) blobs.push(b);
              } else {
                const mUrl = htmlText.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);
                if (mUrl) {
                  const b = await MastoSkyApiAdapter.fetchImageBlob(mUrl[1]);
                  if (b) blobs.push(b);
                }
              }
            } catch (_) { }
          }
        }
        return blobs;
      } catch (err) {
        if (rethrow) throw err;
        return [];
      }
    }

    async function extractImageFromText(text) {
      if (!text || typeof text !== "string") return [];
      const lines = text.split(/[\r\n]+/).map(s => s.trim()).filter(Boolean);
      const out = [];
      for (const tStr of lines) {
        // 1. Data URI direta
        if (tStr.startsWith("data:image/")) {
          const b = dataUriToBlob(tStr);
          if (b) { out.push(b); continue; }
        }

        // 2. URL remota de imagem (ex: https://.../pic.jpg ou png ou webp ou gif)
        if (/^https?:\/\/[^\s]+\.(png|jpe?g|webp|gif|avif)(\?[^\s]*)?$/i.test(tStr)) {
          try {
            const b = await MastoSkyApiAdapter.fetchImageBlob(tStr);
            if (b) { out.push(b); continue; }
          } catch (_) { }
        }

        // 3. Caminho local de ficheiro (copiado no Finder ou gestor de ficheiros)
        let cleanPath = tStr;
        if (cleanPath.startsWith("file://")) {
          try { cleanPath = decodeURIComponent(cleanPath.replace(/^file:\/\//, "")); } catch (_) { }
        }
        if (/^(\/|[a-zA-Z]:[\\\/]).*\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i.test(cleanPath)) {
          try {
            const b = await MastoSkyApiAdapter.fetchLocalImageBlob(cleanPath);
            if (b) { out.push(b); continue; }
          } catch (_) { }
        }
      }
      return out;
    }

    async function handlePasteEvent(e) {
      const cd = e.clipboardData || window.clipboardData;
      if (!cd) return;

      // 1. Ficheiros síncronos da clipboard
      const files = extractImageFilesSync(cd);
      if (files.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        await handleImageFiles(files);
        return;
      }

      // 2. HTML com tag <img>
      try {
        const html = cd.getData("text/html");
        if (html) {
          const mData = html.match(/<img[^>]+src=["'](data:image\/([^;]+);base64,[a-zA-Z0-9+/=]+)["']/i);
          if (mData) {
            const b = dataUriToBlob(mData[1]);
            if (b) {
              e.preventDefault();
              e.stopPropagation();
              await handleImageFiles([b]);
              return;
            }
          }
          const mUrl = html.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);
          if (mUrl && mUrl[1]) {
            e.preventDefault();
            e.stopPropagation();
            $("msg").className = "msg";
            $("msg").textContent = t("composer.img_processing");
            const b = await MastoSkyApiAdapter.fetchImageBlob(mUrl[1]);
            if (b) {
              await handleImageFiles([b]);
              $("msg").textContent = "";
              return;
            }
          }
        }
      } catch (_) { }

      // 3. Texto simples ou uri-list (URL de imagem ou caminho de ficheiro no computador copiado no Finder)
      try {
        const plain = (cd.getData("text/plain") || "") + "\n" + (cd.getData("text/uri-list") || "");
        const textImgs = await extractImageFromText(plain);
        if (textImgs.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          await handleImageFiles(textImgs);
          return;
        }
      } catch (_) { }

      // 4. Async Clipboard API (quando o evento de paste do browser é sandboxed e não traz o ficheiro)
      try {
        const apiBlobs = await extractBlobsFromClipboardApi();
        if (apiBlobs.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          await handleImageFiles(apiBlobs);
          return;
        }
      } catch (_) { }
    }

    if ($("pasteImgBtn")) {
      $("pasteImgBtn").onclick = async () => {
        $("msg").className = "msg";
        $("msg").textContent = t("composer.img_processing");
        let permDenied = false;
        try {
          // 1. Tentar ler blobs de imagem via Async Clipboard API
          const apiBlobs = await extractBlobsFromClipboardApi(true);
          if (apiBlobs.length > 0) {
            await handleImageFiles(apiBlobs);
            $("msg").textContent = "";
            return;
          }
          // 2. Tentar ler texto da clipboard (URL de imagem ou ficheiro local copiado no Finder)
          if (navigator.clipboard && navigator.clipboard.readText) {
            const txt = await navigator.clipboard.readText();
            const textImgs = await extractImageFromText(txt);
            if (textImgs.length > 0) {
              await handleImageFiles(textImgs);
              $("msg").textContent = "";
              return;
            }
          }
        } catch (err) {
          if (err.name === "NotAllowedError" || err.name === "SecurityError") {
            permDenied = true;
          }
        }
        $("msg").className = "msg err";
        if (permDenied) {
          $("msg").textContent = t("composer.paste_tip") || "Dica: Podes colar diretamente com Cmd+V no campo de texto ou usar o botão da câmara (📷).";
        } else {
          $("msg").textContent = (t("composer.paste_no_img") || "Nenhuma imagem encontrada na área de transferência.") + " " + (t("composer.paste_tip") || "Dica: Podes colar com Cmd+V ou arrastar a imagem.");
        }
        setTimeout(() => { if ($("msg").className.includes("err")) $("msg").textContent = ""; }, 4500);
      };
    }

    let gifPickerThreadPost = null;
    let gifSearchDebounce = null;
    let gifFetchSeq = 0;
    let gifSelecting = false;
    let gifActiveCategory = "";
    let gifNextPos = "";
    let gifLoadingMore = false;
    let gifCurrentQuery = "";
    const gifSeenKeys = new Set();

    function getGifClientKey(item) {
      if (!item) return "";
      const u = item.preview_url || item.gif_url || "";
      const m = u.match(/\/ii\/([^/]+)\//);
      if (m) return "klipy:" + m[1];
      return u.split("?")[0] || item.id || "";
    }

    const GIF_CATEGORIES = [
      { id: "", query: "", labelKey: "composer.gif_cat_trending" },
      { id: "funny", query: "funny", labelKey: "composer.gif_cat_funny" },
      { id: "applause", query: "applause", labelKey: "composer.gif_cat_applause" },
      { id: "party", query: "celebration", labelKey: "composer.gif_cat_party" },
      { id: "cats", query: "cats", labelKey: "composer.gif_cat_cats" },
      { id: "thinking", query: "thinking", labelKey: "composer.gif_cat_thinking" },
      { id: "love", query: "love", labelKey: "composer.gif_cat_love" },
      { id: "popcorn", query: "popcorn", labelKey: "composer.gif_cat_popcorn" }
    ];

    function renderGifCategories() {
      const bar = $("gifCategoriesBar");
      if (!bar) return;
      bar.replaceChildren();
      GIF_CATEGORIES.forEach(cat => {
        const btn = el("button", "gif-cat-chip" + (gifActiveCategory === cat.id ? " active" : ""), t(cat.labelKey));
        btn.type = "button";
        btn.onclick = () => {
          gifActiveCategory = cat.id;
          if ($("gifSearchInput")) {
            $("gifSearchInput").value = cat.query ? t(cat.labelKey) : "";
          }
          renderGifCategories();
          loadGifsForPicker(cat.query);
        };
        bar.append(btn);
      });
    }

    function blobToDataUri(blob) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Falha ao ler dados da imagem."));
        reader.readAsDataURL(blob);
      });
    }

    function buildGifThumbDataUri(dataUri) {
      return new Promise((resolve) => {
        if (!dataUri) return resolve(null);
        const img = new Image();
        img.onload = () => {
          try {
            const w0 = img.naturalWidth || img.width || 480;
            const h0 = img.naturalHeight || img.height || 270;
            const scale = Math.min(1, 640 / Math.max(w0, h0));
            const w = Math.max(1, Math.round(w0 * scale));
            const h = Math.max(1, Math.round(h0 * scale));
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            if (!ctx) return resolve(null);
            ctx.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL("image/jpeg", 0.82));
          } catch (_) {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = dataUri;
      });
    }

    async function selectGifItem(item, btnEl) {
      if (gifSelecting || !item) return;
      const targetPost = gifPickerThreadPost;
      const targetList = targetPost ? (targetPost.images = targetPost.images || []) : images;
      if (targetPost ? targetPost.video : attachedVideo) {
        $("msg").className = "msg err";
        $("msg").textContent = t("composer.video_disabled_images");
        return;
      }
      if (!targetPost && hasPoll) {
        $("msg").className = "msg err";
        $("msg").textContent = t("composer.attach_disabled_poll");
        return;
      }
      if (targetList.length >= 4) {
        $("msg").className = "msg err";
        $("msg").textContent = t("composer.attach_disabled_max");
        return;
      }

      gifSelecting = true;
      if (btnEl) btnEl.classList.add("is-loading");
      const statusEl = $("gifStatusMsg");
      if (statusEl) {
        statusEl.hidden = false;
        statusEl.className = "gif-status-msg";
        statusEl.textContent = t("composer.gif_fetching");
      }

      try {
        const candidates = [item.download_url, item.gif_url, item.preview_url].filter((u, i, a) => u && a.indexOf(u) === i);
        let blob = null;
        for (const remoteUrl of candidates) {
          try {
            const b = await MastoSkyApiAdapter.fetchImageBlob(remoteUrl);
            if (b) {
              blob = b;
              break;
            }
          } catch (_) { }
        }
        if (!blob) throw new Error(t("composer.gif_err"));

        const dataUri = await blobToDataUri(blob);
        const thumbDataUri = await buildGifThumbDataUri(dataUri);
        targetList.push({
          data: dataUri,
          thumb_data: thumbDataUri || undefined,
          alt: item.alt || item.title || "GIF",
          is_gif: true,
          gif_url: item.gif_url,
          aspectRatio: {
            width: item.width || 498,
            height: item.height || 280
          }
        });

        closeGifPicker();
        if (targetPost) {
          const wrap = $("threadPreviews_" + targetPost.id);
          if (wrap) renderThreadItemPreviews(targetPost, wrap);
        } else {
          renderPreviews();
        }
        update();
      } catch (err) {
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.className = "gif-status-msg err";
          statusEl.textContent = err?.message || t("composer.gif_err");
        }
      } finally {
        gifSelecting = false;
        if (btnEl) btnEl.classList.remove("is-loading");
      }
    }

    async function loadGifsForPicker(query = "", append = false) {
      const qNorm = String(query || "").trim();
      const grid = $("gifGrid");
      const statusEl = $("gifStatusMsg");

      if (append) {
        if (gifLoadingMore || !gifNextPos) return;
        gifLoadingMore = true;
      } else {
        gifCurrentQuery = qNorm;
        gifNextPos = "";
        gifLoadingMore = false;
        gifSeenKeys.clear();
        if (grid) {
          grid.replaceChildren();
          grid.scrollTop = 0;
        }
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.className = "gif-status-msg";
          statusEl.textContent = t("composer.gif_loading");
        }
      }

      const seq = append ? gifFetchSeq : ++gifFetchSeq;

      try {
        const qs = new URLSearchParams({
          q: qNorm,
          lang: currentLang || "pt",
          limit: "24"
        });
        if (append && gifNextPos) qs.set("pos", gifNextPos);
        const res = await api("/api/gifs?" + qs.toString());
        if (seq !== gifFetchSeq) return;
        if (!res || res.ok === false) {
          throw new Error(res?.error || t("composer.gif_err"));
        }
        gifNextPos = String(res.next || "");
        const rawResults = Array.isArray(res.results) ? res.results : [];
        const uniqueResults = [];
        for (const item of rawResults) {
          const k = getGifClientKey(item);
          if (k && gifSeenKeys.has(k)) continue;
          if (k) gifSeenKeys.add(k);
          uniqueResults.push(item);
        }
        if (!append && !uniqueResults.length) {
          if (statusEl) {
            statusEl.hidden = false;
            statusEl.className = "gif-status-msg";
            statusEl.textContent = t("composer.gif_empty");
          }
          return;
        }
        if (statusEl) statusEl.hidden = true;
        if (grid) {
          const isThreeCol = window.innerWidth > 640;
          const itemsToRender = (!append && isThreeCol && uniqueResults.length >= 9 && uniqueResults.length % 3 !== 0)
            ? uniqueResults.slice(0, Math.floor(uniqueResults.length / 3) * 3)
            : uniqueResults;
          itemsToRender.forEach(item => {
            const tile = el("button", "gif-item");
            tile.type = "button";
            const label = item.title || item.alt || "GIF";
            tile.title = label;
            tile.setAttribute("aria-label", label);
            const img = el("img");
            img.src = item.preview_url || item.gif_url;
            img.alt = item.alt || item.title || "GIF";
            img.loading = "lazy";
            img.decoding = "async";
            const cap = el("span", "gif-item-caption", label);
            const spin = el("span", "gif-item-spinner");
            spin.setAttribute("aria-hidden", "true");
            tile.append(img, cap, spin);
            tile.onclick = () => selectGifItem(item, tile);
            grid.append(tile);
          });
        }
      } catch (err) {
        if (seq !== gifFetchSeq) return;
        if (!append && statusEl) {
          statusEl.hidden = false;
          statusEl.className = "gif-status-msg err";
          statusEl.textContent = err?.message || t("composer.gif_err");
        }
      } finally {
        if (append) gifLoadingMore = false;
      }
    }

    function openGifPicker(targetThreadPost = null) {
      const overlay = $("gifPickerOverlay");
      if (!overlay) return;
      gifPickerThreadPost = targetThreadPost || null;
      const targetImages = gifPickerThreadPost ? (gifPickerThreadPost.images || []) : images;
      const hasVid = gifPickerThreadPost ? Boolean(gifPickerThreadPost.video) : Boolean(attachedVideo);
      if (hasVid) {
        $("msg").className = "msg err";
        $("msg").textContent = t("composer.video_disabled_images");
        return;
      }
      if (!gifPickerThreadPost && hasPoll) {
        $("msg").className = "msg err";
        $("msg").textContent = t("composer.attach_disabled_poll");
        return;
      }
      if (targetImages.length >= 4) {
        $("msg").className = "msg err";
        $("msg").textContent = t("composer.attach_disabled_max");
        return;
      }

      gifActiveCategory = "";
      if ($("gifSearchInput")) $("gifSearchInput").value = "";
      renderGifCategories();
      overlay.hidden = false;
      loadGifsForPicker("");
      setTimeout(() => {
        if ($("gifSearchInput")) $("gifSearchInput").focus();
      }, 40);
    }

    function closeGifPicker() {
      const overlay = $("gifPickerOverlay");
      if (overlay) overlay.hidden = true;
      gifPickerThreadPost = null;
      gifSelecting = false;
      gifNextPos = "";
      gifLoadingMore = false;
      gifSeenKeys.clear();
      if (gifSearchDebounce) {
        clearTimeout(gifSearchDebounce);
        gifSearchDebounce = null;
      }
    }

    if ($("gifBtn")) {
      $("gifBtn").onclick = () => openGifPicker(null);
    }
    if ($("closeGifPicker")) {
      $("closeGifPicker").onclick = closeGifPicker;
    }
    if ($("gifPickerOverlay")) {
      $("gifPickerOverlay").addEventListener("click", (e) => {
        if (e.target === $("gifPickerOverlay")) closeGifPicker();
      });
    }
    if ($("gifGrid")) {
      $("gifGrid").addEventListener("scroll", () => {
        const g = $("gifGrid");
        if (!g || gifLoadingMore || !gifNextPos) return;
        if (g.scrollTop + g.clientHeight >= g.scrollHeight - 140) {
          loadGifsForPicker(gifCurrentQuery, true);
        }
      });
    }
    if ($("gifSearchInput")) {
      $("gifSearchInput").addEventListener("input", () => {
        const val = $("gifSearchInput").value.trim();
        const match = GIF_CATEGORIES.find(c =>
          (c.query && c.query.toLowerCase() === val.toLowerCase()) ||
          (c.query && t(c.labelKey).toLowerCase() === val.toLowerCase())
        );
        gifActiveCategory = !val ? "" : (match ? match.id : "__custom__");
        renderGifCategories();
        if (gifSearchDebounce) clearTimeout(gifSearchDebounce);
        gifSearchDebounce = setTimeout(() => {
          loadGifsForPicker(val);
        }, 300);
      });
    }

    if ($("attachBtn")) {
      $("attachBtn").onclick = () => $("mediaInput").click();
    }

    $("mediaInput").onchange = async (e) => {
      const files = Array.from(e.target.files);
      e.target.value = "";
      await handleImageFiles(files);
    };

    if ($("text")) $("text").addEventListener("paste", handlePasteEvent);
    if ($("composeSection")) {
      $("composeSection").addEventListener("paste", (e) => {
        if (e.target !== $("text")) handlePasteEvent(e);
      });
      $("composeSection").addEventListener("dragover", (e) => {
        if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files")) {
          e.preventDefault();
          $("composeSection").classList.add("drag-over");
        }
      });
      $("composeSection").addEventListener("dragleave", () => {
        $("composeSection").classList.remove("drag-over");
      });
      $("composeSection").addEventListener("drop", async (e) => {
        $("composeSection").classList.remove("drag-over");
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
          const imgFiles = Array.from(e.dataTransfer.files).filter(f => isImageCandidate(f) || isVideoFile(f));
          if (imgFiles.length) {
            e.preventDefault();
            await handleImageFiles(imgFiles);
          }
        }
      });
    }

    // Ouvir paste global no documento quando o utilizador está na janela do compositor
    document.addEventListener("paste", (e) => {
      const active = document.activeElement;
      if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA") && active.id !== "text") {
        return; // Não intercetar inputs fora do compositor (ex: definições ou pesquisa)
      }
      if (e.target === $("text") || e.target?.closest?.("#composeSection")) {
        return; // Já tratado pelos listeners dedicados acima
      }
      handlePasteEvent(e);
    });

    function renderCW() {
      const row = $("cwRow");
      if (!hasCW) {
        row.hidden = true;
        $("cwBtn")?.classList.remove("active");
        $("cwBtn")?.setAttribute("aria-pressed", "false");
        $("cwInput").value = "";
        return;
      }
      row.hidden = false;
      $("cwBtn")?.classList.add("active");
      $("cwBtn")?.setAttribute("aria-pressed", "true");
      $("cwInput").focus();
    }

    $("cwBtn").onclick = () => {
      hasCW = !hasCW;
      renderCW();
      update();
    };

    $("cwCancel").onclick = () => {
      hasCW = false;
      renderCW();
      update();
    };

    $("cwInput").oninput = update;

    function renderPoll() {
      const box = $("pollBox");
      if (!hasPoll) {
        box.hidden = true;
        $("pollBtn")?.classList.remove("active");
        $("pollBtn")?.setAttribute("aria-pressed", "false");
        return;
      }
      box.hidden = false;
      $("pollBtn")?.classList.add("active");
      $("pollBtn")?.setAttribute("aria-pressed", "true");
      const list = $("pollList");
      list.replaceChildren();
      pollOptions.forEach((opt, idx) => {
        const row = el("div", "poll-opt-row");
        const inp = el("input");
        inp.type = "text";
        inp.placeholder = t("composer.poll_opt_ph", { n: idx + 1 });
        inp.value = opt;
        inp.maxLength = 50;
        inp.oninput = (e) => {
          pollOptions[idx] = e.target.value;
          update();
        };
        row.append(inp);
        if (pollOptions.length > 2) {
          const rm = el("button", "rm-sm", "✕");
          rm.type = "button";
          rm.title = t("composer.poll_remove_opt");
          rm.onclick = () => {
            pollOptions.splice(idx, 1);
            renderPoll();
            update();
          };
          row.append(rm);
        }
        list.append(row);
      });
      $("addOptionBtn").disabled = pollOptions.length >= 4;
    }

    $("pollBtn").onclick = () => {
      if (images.length > 0) return;
      hasPoll = !hasPoll;
      if (hasPoll && pollOptions.length < 2) pollOptions = ["", ""];
      renderPoll();
      update();
      if (hasPoll) {
        const firstInp = $("pollList").querySelector("input");
        if (firstInp) firstInp.focus();
      }
    };

    $("pollCancel").onclick = () => {
      hasPoll = false;
      pollOptions = ["", ""];
      renderPoll();
      update();
    };

    $("addOptionBtn").onclick = () => {
      if (pollOptions.length < 4) {
        pollOptions.push("");
        renderPoll();
        const inps = $("pollList").querySelectorAll("input");
        if (inps.length) inps[inps.length - 1].focus();
        update();
      }
    };

    $("pollDuration").onchange = update;

    function renderThreadPosts() {
      const container = $("threadContainer");
      if (!container) return;
      if (!threadPosts.length) {
        container.hidden = true;
        container.innerHTML = "";
        update();
        return;
      }
      container.hidden = false;
      container.innerHTML = "";

      const targets = selected();
      const limit = targets.length ? Math.min(...targets.map(n => LIMITS[n])) : 300;

      threadPosts.forEach((post, index) => {
        const item = el("div", "thread-item");
        item.dataset.id = String(post.id);

        // Cabeçalho do item do fio
        const head = el("div", "thread-item-head");
        const badge = el("span", "thread-item-badge");
        badge.textContent = t("composer.thread_badge", { n: index + 2 });

        const tools = el("div", "thread-item-tools");
        const countSpan = el("span", "thread-count");
        countSpan.id = "threadCount_" + post.id;
        const len = [...(post.text || "")].length;
        countSpan.textContent = len + " / " + limit;
        countSpan.classList.toggle("over", len > limit);

        const rmBtn = el("button", "thread-rm-btn", "✕");
        rmBtn.type = "button";
        rmBtn.title = t("composer.thread_rm");
        rmBtn.onclick = () => {
          threadPosts = threadPosts.filter(p => p.id !== post.id);
          renderThreadPosts();
        };
        tools.append(countSpan, rmBtn);
        head.append(badge, tools);

        // Textarea do item
        const ta = el("textarea", "thread-textarea");
        ta.placeholder = t("composer.thread_ph");
        ta.value = post.text || "";
        ta.oninput = () => {
          post.text = ta.value;
          const curLen = [...post.text].length;
          countSpan.textContent = curLen + " / " + limit;
          countSpan.classList.toggle("over", curLen > limit);
          update();
        };
        ta.addEventListener("paste", async (e) => {
          const cd = e.clipboardData || window.clipboardData;
          if (!cd) return;
          const files = extractImageFilesSync(cd);
          if (files.length > 0) {
            e.preventDefault();
            e.stopPropagation();
            await handleThreadImages(post, files);
          }
        });

        // Pré-visualização de imagens do item do fio
        const prevWrap = el("div", "previews");
        prevWrap.id = "threadPreviews_" + post.id;
        if (!post.images || !post.images.length) prevWrap.hidden = true;
        renderThreadItemPreviews(post, prevWrap);

        // Rodapé de ferramentas do item
        const foot = el("div", "thread-footer");
        const attachBtn = el("label", "tool");
        attachBtn.title = t("composer.attach_title");
        attachBtn.innerHTML = '<svg class="ico"><use href="#i-image"/></svg>';
        const fileInp = el("input");
        fileInp.type = "file";
        fileInp.accept = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime";
        fileInp.multiple = true;
        fileInp.hidden = true;
        fileInp.onchange = async (e) => {
          const fs = Array.from(e.target.files);
          fileInp.value = "";
          await handleThreadImages(post, fs);
        };
        attachBtn.append(fileInp);
        const threadGifBtn = el("button", "tool");
        threadGifBtn.type = "button";
        threadGifBtn.title = t("composer.gif_btn_title");
        threadGifBtn.setAttribute("aria-label", t("composer.gif_btn_title"));
        threadGifBtn.innerHTML = '<svg class="ico" aria-hidden="true"><use href="#i-gif"/></svg>';
        threadGifBtn.disabled = Boolean(post.video || (post.images && post.images.length >= 4));
        threadGifBtn.onclick = () => openGifPicker(post);
        foot.append(attachBtn, threadGifBtn);

        item.append(head, ta, prevWrap, foot);
        container.append(item);
      });

      update();
    }

    function renderThreadItemPreviews(post, wrap) {
      wrap.innerHTML = "";
      if (post.video) {
        wrap.hidden = false;
        const card = el("div", "prev-card prev-card-video");

        const statusRow = el("div", "prev-video-status");
        const readyBadge = el("span", "prev-video-badge-ready", "✓ " + (t("composer.video_ready") || "Vídeo pronto para publicar"));

        const metaParts = [];
        if (post.video.duration > 0) metaParts.push(formatDuration(post.video.duration));
        if (post.video.size > 0) metaParts.push(formatFileSize(post.video.size));
        if (post.video.aspectRatio && post.video.aspectRatio.width) {
          metaParts.push(post.video.aspectRatio.width + "×" + post.video.aspectRatio.height);
        }
        const metaSpan = el("span", "prev-video-meta", metaParts.join(" • "));
        statusRow.append(readyBadge, metaSpan);

        const vidWrap = el("div", "prev-video-player-wrap");
        const vidEl = document.createElement("video");
        vidEl.src = post.video.objectUrl || post.video.data;
        if (post.video.poster) vidEl.poster = post.video.poster;
        vidEl.controls = true;
        vidEl.playsInline = true;
        vidEl.preload = "auto";
        vidEl.style.width = "100%";
        vidEl.style.maxHeight = "170px";
        vidEl.style.borderRadius = "6px";
        vidEl.style.background = "#000";
        vidEl.style.display = "block";

        vidEl.addEventListener("loadeddata", () => {
          if (!post.video.poster && vidEl.videoWidth) {
            try {
              const c = document.createElement("canvas");
              c.width = vidEl.videoWidth;
              c.height = vidEl.videoHeight;
              c.getContext("2d").drawImage(vidEl, 0, 0, c.width, c.height);
              post.video.poster = c.toDataURL("image/jpeg", 0.8);
              vidEl.poster = post.video.poster;
            } catch (_) { }
          }
        });

        vidEl.onerror = () => {
          vidWrap.replaceChildren();
          const fb = el("div", "prev-video-fallback");
          const hint = el("span", null, "Pré-visualização não suportada pelo navegador, pronto para envio");
          hint.style.fontSize = "11px";
          hint.style.color = "var(--muted)";
          fb.append("🎥 ", el("strong", null, post.video.name || "Vídeo"), document.createElement("br"), hint);
          vidWrap.append(fb);
        };

        vidWrap.append(vidEl);

        const fileLabel = el("div", "prev-video-name", post.video.name || "video.mp4");
        fileLabel.title = post.video.name || "video.mp4";

        const rm = el("button", "rm", "✕");
        rm.title = t("composer.video_remove") || "Remover vídeo";
        rm.onclick = () => {
          if (post.video && post.video.objectUrl) {
            try { URL.revokeObjectURL(post.video.objectUrl); } catch (_) { }
          }
          post.video = null;
          renderThreadItemPreviews(post, wrap);
          update();
        };

        const inpWrap = el("div", "prev-alt-wrap");
        const videoRef = post.video;
        let syncAltTrigger = () => { };
        const openVideoAlt = () => {
          if (!videoRef) return;
          openAltTextModal({
            kind: "video",
            item: videoRef,
            previewUrl: videoRef.objectUrl || "",
            onSave: () => syncAltTrigger()
          });
        };
        const trig = buildAltTrigger("video", videoRef, openVideoAlt);
        syncAltTrigger = trig.sync;
        inpWrap.append(trig.btn);
        card.append(rm, statusRow, vidWrap, fileLabel, inpWrap);
        wrap.append(card);
        return;
      }

      if (!post.images || !post.images.length) {
        wrap.hidden = true;
        return;
      }
      wrap.hidden = false;
      post.images.forEach((img, idx) => {
        const card = el("div", "prev-card");
        const thumb = el("img");
        thumb.src = img.data;
        thumb.title = t("composer.img_view");
        thumb.onclick = () => openImageLightbox(post.images.map(x => x.data), idx);

        const rm = el("button", "rm", "✕");
        rm.title = t("composer.img_remove");
        rm.onclick = () => {
          post.images.splice(idx, 1);
          renderThreadItemPreviews(post, wrap);
          update();
        };
        const inpWrap = el("div", "prev-alt-wrap");
        let syncAltBadge = () => { };
        let syncAltTrigger = () => { };
        const openImgAlt = () => {
          openAltTextModal({
            kind: "image",
            item: img,
            previewUrl: img.data,
            onSave: () => {
              syncAltBadge();
              syncAltTrigger();
            }
          });
        };
        syncAltBadge = attachAltBadge(card, img, openImgAlt);
        const trig = buildAltTrigger("image", img, openImgAlt);
        syncAltTrigger = trig.sync;

        const aiBtn = el("button", "prev-ai-btn prev-ai-quick-btn");
        aiBtn.type = "button";
        aiBtn.title = t("composer.ai_alt_btn_title");
        aiBtn.setAttribute("aria-label", t("composer.ai_alt_btn_title"));
        aiBtn.append(createSparklesIcon(13));
        aiBtn.onclick = (e) => {
          e.stopPropagation();
          requestAiAltForImage(img, null, aiBtn, {
            onUpdate: () => {
              syncAltBadge();
              syncAltTrigger();
            }
          });
        };

        inpWrap.append(trig.btn, aiBtn);
        const toolsBar = attachImageCardControls(card, post.images, idx, () => renderThreadItemPreviews(post, wrap));
        card.append(thumb, toolsBar, inpWrap, rm);
        wrap.append(card);
      });
    }

    async function handleThreadImages(post, files) {
      if (!files || !files.length) return;
      const vidFile = Array.from(files).find(isVideoFile);
      const imgFiles = Array.from(files).filter(f => !isVideoFile(f));

      if (vidFile) {
        if (post.images && post.images.length) {
          $("msg").className = "msg err";
          $("msg").textContent = t("composer.video_disabled_images");
          return;
        }
        if (vidFile.size > 50 * 1024 * 1024) {
          $("msg").className = "msg err";
          $("msg").textContent = t("composer.video_too_large");
          return;
        }
        if (post.video && post.video.objectUrl) {
          try { URL.revokeObjectURL(post.video.objectUrl); } catch (_) { }
        }
        const wrap = $("threadPreviews_" + post.id);
        if (wrap) renderVideoLoadingPreview(wrap, vidFile);
        try {
          const vObj = await processVideo(vidFile);
          if (vObj.duration > 600) {
            throw new Error(t("composer.video_duration_too_long"));
          }
          post.video = vObj;
          post.images = [];
          $("msg").textContent = "";
        } catch (err) {
          $("msg").className = "msg err";
          $("msg").textContent = err.message || "Erro ao processar vídeo.";
        }
        if (wrap) renderThreadItemPreviews(post, wrap);
        update();
        return;
      }

      if (post.video) {
        $("msg").className = "msg err";
        $("msg").textContent = t("composer.video_disabled_images");
        return;
      }

      post.images = post.images || [];
      const remaining = 4 - post.images.length;
      if (remaining <= 0) return;
      const toProcess = Array.from(imgFiles).slice(0, remaining);
      const newlyAdded = [];
      try {
        for (const f of toProcess) {
          const proc = await processImage(f);
          post.images.push(proc);
          newlyAdded.push(proc);
        }
      } catch (err) {
        $("msg").className = "msg err";
        $("msg").textContent = err.message || t("composer.img_err");
      }
      const wrap = $("threadPreviews_" + post.id);
      if (wrap) renderThreadItemPreviews(post, wrap);
      update();

      if (aiConfig && aiConfig.provider && aiConfig.provider !== "none" && aiConfig.auto && newlyAdded.length && wrap) {
        triggerAutoAltForThreadImages(post, wrap, newlyAdded);
      }
    }

    function computeExtraBskyLen() {
      let extraBskyLen = 0;
      const cwVal = hasCW && $("cwInput") ? $("cwInput").value.trim() : "";
      if (cwVal) {
        extraBskyLen += [..."⚠️ [CW: " + cwVal + "]\n\n"].length;
      }
      const filledOpts = hasPoll ? pollOptions.map(o => o.trim()).filter(Boolean) : [];
      if (hasPoll && filledOpts.length) {
        extraBskyLen += [..."\n\n📊 Sondagem (1d):"].length;
        for (let i = 0; i < filledOpts.length; i++) {
          extraBskyLen += [..."\n" + (i + 1) + "️⃣ " + filledOpts[i]].length;
        }
      }
      return extraBskyLen;
    }

    function splitTextIntoChunks(rawText, maxLimit, extraFirstPostLen = 0, suffixReserve = 4) {
      const chunks = [];
      let remaining = String(rawText || "").replace(/\r\n/g, "\n").trim();
      const utf16ToCp = (str, u16Idx) => [...str.slice(0, u16Idx)].length;

      while (remaining.length > 0) {
        const isFirst = chunks.length === 0;
        const budget = Math.max(12, maxLimit - (isFirst ? extraFirstPostLen : 0) - suffixReserve);
        const cp = [...remaining];
        if (cp.length <= budget) {
          chunks.push(remaining.trim());
          break;
        }

        const peekLen = Math.min(cp.length, budget + 1);
        const peekStr = cp.slice(0, peekLen).join("");
        let cutCp = -1;

        // 1. Parágrafo (\n\n)
        const paraRe = /\n\s*\n/g;
        let m;
        let bestPara = -1;
        while ((m = paraRe.exec(peekStr)) !== null) {
          const cpEnd = utf16ToCp(peekStr, m.index);
          if (cpEnd > 0 && cpEnd <= budget) bestPara = cpEnd;
        }
        if (bestPara >= Math.floor(budget * 0.35)) cutCp = bestPara;

        // 2. Quebra de linha simples (\n)
        if (cutCp < 0) {
          const nlU16 = peekStr.lastIndexOf("\n");
          if (nlU16 > 0) {
            const nlCp = utf16ToCp(peekStr, nlU16);
            if (nlCp >= Math.floor(budget * 0.4) && nlCp <= budget) cutCp = nlCp;
          }
        }

        // 3. Fim de frase (. ! ? …) seguido de espaço
        if (cutCp < 0) {
          const sentRe = /[.!?…]+["'»”)]*(?=\s)/g;
          let bestSent = -1;
          while ((m = sentRe.exec(peekStr)) !== null) {
            const cpEnd = utf16ToCp(peekStr, m.index + m[0].length);
            if (cpEnd > 0 && cpEnd <= budget) bestSent = cpEnd;
          }
          if (bestSent >= Math.floor(budget * 0.45)) cutCp = bestSent;
        }

        // 4. Fronteira de palavra (espaço)
        if (cutCp < 0) {
          const wsRe = /\s+/g;
          let bestWs = -1;
          while ((m = wsRe.exec(peekStr)) !== null) {
            const cpStart = utf16ToCp(peekStr, m.index);
            if (cpStart > 0 && cpStart <= budget) bestWs = cpStart;
          }
          if (bestWs > 0) cutCp = bestWs;
        }

        // 5. Fallback: corte exato numa palavra sem espaços acima do limite
        if (cutCp <= 0) cutCp = Math.min(budget, cp.length);

        const piece = cp.slice(0, cutCp).join("").trimEnd();
        chunks.push(piece || cp.slice(0, Math.min(budget, cp.length)).join(""));
        remaining = cp.slice(cutCp).join("").replace(/^\s+/, "");
      }
      return chunks;
    }

    function splitTextIntoThread(rawText, maxLimit, extraFirstPostLen = 0) {
      const clean = String(rawText || "").replace(/\r\n/g, "\n").trim();
      if (!clean) return [];
      if ([...clean].length + extraFirstPostLen <= maxLimit) {
        return [clean];
      }
      let chunks = splitTextIntoChunks(clean, maxLimit, extraFirstPostLen, 4);
      if (chunks.length >= 10) {
        chunks = splitTextIntoChunks(clean, maxLimit, extraFirstPostLen, 6);
      }
      const total = chunks.length;
      if (total <= 1) return chunks;
      return chunks.map((chunk, idx) => `${chunk} ${idx + 1}/${total}`);
    }

    function splitComposerIntoThread() {
      const ta = $("text");
      if (!ta) return;
      const targets = reply ? [reply.network] : selected();
      const splitLimit = (!targets.length || targets.includes("bluesky")) ? LIMITS.bluesky : LIMITS.mastodon;
      const extraFirst = targets.includes("bluesky") ? computeExtraBskyLen() : 0;

      if (threadPosts.length === 0) {
        const raw = ta.value || "";
        let parts = splitTextIntoThread(raw, splitLimit, extraFirst);
        if (parts.length <= 1 && /\n\s*\n/.test(raw.trim())) {
          const paraParts = raw.trim().split(/\n\s*\n+/).map(s => s.trim()).filter(Boolean);
          if (paraParts.length > 1) {
            parts = paraParts.map((s, idx) => `${s} ${idx + 1}/${paraParts.length}`);
          }
        }
        if (parts.length <= 1) return;
        const capped = parts.slice(0, 25);
        if (capped.length < parts.length) {
          capped.forEach((s, idx) => {
            capped[idx] = s.replace(/\s+\d+\/\d+\s*$/, "") + ` ${idx + 1}/${capped.length}`;
          });
        }
        ta.value = capped[0];
        threadPosts = capped.slice(1).map(partText => ({
          id: nextThreadId++,
          text: partText,
          images: []
        }));
      } else {
        const stripNum = s => String(s || "").replace(/\s+\d+\/\d+\s*$/, "").trim();
        const buildExpanded = (reserve) => {
          const out = [];
          const mainClean = stripNum(ta.value);
          const mainParts = mainClean ? splitTextIntoChunks(mainClean, splitLimit, extraFirst, reserve) : [""];
          mainParts.forEach(part => out.push({ text: part }));
          threadPosts.forEach(p => {
            const cleanP = stripNum(p.text);
            if (!cleanP) {
              out.push({ text: "", images: p.images || [], video: p.video || null });
              return;
            }
            const pParts = splitTextIntoChunks(cleanP, splitLimit, 0, reserve);
            pParts.forEach((part, subIdx) => {
              out.push({
                text: part,
                images: subIdx === 0 ? (p.images || []) : [],
                video: subIdx === 0 ? (p.video || null) : null
              });
            });
          });
          return out;
        };
        let expanded = buildExpanded(threadPosts.length + 1 >= 10 ? 6 : 4);
        if (expanded.length >= 10) {
          expanded = buildExpanded(6);
        }
        const capped = expanded.slice(0, 25);
        const total = capped.length;
        if (total <= 1) return;
        ta.value = capped[0].text ? `${capped[0].text} 1/${total}` : "";
        threadPosts = capped.slice(1).map((item, idx) => ({
          id: nextThreadId++,
          text: item.text ? `${item.text} ${idx + 2}/${total}` : "",
          images: item.images || [],
          video: item.video || null
        }));
      }

      renderThreadPosts();
      update();
    }

    function addThreadPost() {
      if (threadPosts.length >= 24) return;
      threadPosts.push({ id: nextThreadId++, text: "", images: [] });
      renderThreadPosts();
      setTimeout(() => {
        const c = $("threadContainer");
        if (c && c.lastElementChild) {
          const ta = c.lastElementChild.querySelector("textarea");
          if (ta) ta.focus();
        }
      }, 50);
    }

    if ($("addThreadBtn")) {
      $("addThreadBtn").onclick = addThreadPost;
    }
    if ($("splitThreadBtn")) {
      $("splitThreadBtn").onclick = splitComposerIntoThread;
    }

    let composerLinkCard = null;
    let dismissedLinkUrl = "";
    let _linkPreviewTimer = null;
    let _linkPreviewReqUrl = "";
    const _clientLinkPreviewCache = new Map();

    function extractFirstComposerUrl(text) {
      if (!text) return "";
      const m = text.match(/https?:\/\/[a-z0-9.-]+\.[a-z]{2,}(?::\d+)?(?:\/[^\s<>"']*)?/i);
      if (!m) return "";
      return m[0].replace(/[.,;:!?)'"]+$/, "");
    }

    function renderComposerLinkPreview(loadingUrl = "") {
      const box = $("composerLinkPreview");
      if (!box) return;
      box.replaceChildren();

      const suppressed = images.length > 0 || Boolean(attachedVideo) || Boolean(hasPoll) || Boolean(quote);
      if (suppressed || (!composerLinkCard && !loadingUrl)) {
        box.hidden = true;
        return;
      }

      const makeLinkDomainEl = (domainText) => {
        const wrap = el("span", "composer-link-domain");
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "ico");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("aria-hidden", "true");
        const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
        use.setAttribute("href", "#i-vis-public");
        svg.appendChild(use);
        wrap.append(svg, el("span", "composer-link-domain-text", domainText));
        return wrap;
      };

      if (loadingUrl) {
        let dom = loadingUrl;
        try { dom = new URL(loadingUrl).hostname.replace(/^www\./, ""); } catch (_) { }
        const meta = el("div", "composer-link-meta");
        meta.append(
          makeLinkDomainEl(dom),
          el("span", "composer-link-desc", currentLang === "en" ? "Loading link preview..." : "A carregar pré-visualização da ligação...")
        );
        const rm = el("button", "composer-link-rm", "✕");
        rm.type = "button";
        rm.title = currentLang === "en" ? "Remove link preview" : "Remover pré-visualização";
        rm.onclick = () => {
          dismissedLinkUrl = loadingUrl;
          composerLinkCard = null;
          _linkPreviewReqUrl = "";
          renderComposerLinkPreview();
        };
        box.append(meta, rm);
        box.hidden = false;
        return;
      }

      if (composerLinkCard.image) {
        const img = el("img", "composer-link-thumb");
        img.src = MastoSkyApiAdapter.proxyImageUrl(composerLinkCard.image);
        img.alt = "";
        img.loading = "lazy";
        img.onerror = () => { img.style.display = "none"; };
        box.append(img);
      }
      const meta = el("div", "composer-link-meta");
      meta.append(
        makeLinkDomainEl(composerLinkCard.domain || ""),
        el("span", "composer-link-title", composerLinkCard.title || composerLinkCard.url)
      );
      if (composerLinkCard.description) {
        meta.append(el("span", "composer-link-desc", composerLinkCard.description));
      }
      const rm = el("button", "composer-link-rm", "✕");
      rm.type = "button";
      rm.title = currentLang === "en" ? "Remove link preview" : "Remover pré-visualização";
      rm.onclick = () => {
        dismissedLinkUrl = composerLinkCard ? composerLinkCard.url : "";
        composerLinkCard = null;
        renderComposerLinkPreview();
      };
      box.append(meta, rm);
      box.hidden = false;
    }

    function scheduleComposerLinkPreview() {
      if (_linkPreviewTimer) {
        clearTimeout(_linkPreviewTimer);
        _linkPreviewTimer = null;
      }
      if (images.length > 0 || attachedVideo || hasPoll || quote) {
        renderComposerLinkPreview();
        return;
      }
      const url = extractFirstComposerUrl($("text") ? $("text").value : "");
      if (!url) {
        composerLinkCard = null;
        dismissedLinkUrl = "";
        _linkPreviewReqUrl = "";
        renderComposerLinkPreview();
        return;
      }
      if (dismissedLinkUrl && dismissedLinkUrl !== url) {
        dismissedLinkUrl = "";
      }
      if (dismissedLinkUrl === url) {
        composerLinkCard = null;
        renderComposerLinkPreview();
        return;
      }
      if (composerLinkCard && composerLinkCard.url === url) {
        renderComposerLinkPreview();
        return;
      }
      if (_clientLinkPreviewCache.has(url)) {
        composerLinkCard = _clientLinkPreviewCache.get(url);
        renderComposerLinkPreview();
        return;
      }

      composerLinkCard = null;
      _linkPreviewTimer = setTimeout(async () => {
        const curUrl = extractFirstComposerUrl($("text") ? $("text").value : "");
        if (!curUrl || curUrl !== url || dismissedLinkUrl === url) return;
        if (images.length > 0 || attachedVideo || hasPoll || quote) return;
        _linkPreviewReqUrl = url;
        renderComposerLinkPreview(url);
        try {
          const res = await api("/api/link_preview?url=" + encodeURIComponent(url));
          if (_linkPreviewReqUrl !== url) return;
          if (extractFirstComposerUrl($("text") ? $("text").value : "") !== url || dismissedLinkUrl === url) return;
          if (res && res.ok && res.url) {
            _clientLinkPreviewCache.set(url, res);
            composerLinkCard = res;
            renderComposerLinkPreview();
          } else {
            composerLinkCard = null;
            renderComposerLinkPreview();
          }
        } catch (_) {
          if (_linkPreviewReqUrl === url) {
            composerLinkCard = null;
            renderComposerLinkPreview();
          }
        }
      }, 450);
    }

    function updateCountRings(targets, lenMasto, lenBsky, isHybridAutoThread) {
      const wrap = $("countRings");
      if (!wrap) return;
      const active = reply ? [reply.network] : (Array.isArray(targets) ? targets : []);
      const order = ["bluesky", "mastodon"].filter(n => active.includes(n));
      if (!order.length) {
        wrap.replaceChildren();
        return;
      }
      const C = 2 * Math.PI * 9;
      wrap.replaceChildren();
      order.forEach(net => {
        const maxLim = LIMITS[net] || 300;
        const len = net === "bluesky" ? lenBsky : lenMasto;
        const ratio = Math.min(1, Math.max(0, len / maxLim));
        const offset = C * (1 - ratio);
        const rem = maxLim - len;
        const isHybridRing = net === "bluesky" && isHybridAutoThread;
        let stateCls = "";
        if (isHybridRing) stateCls = " hybrid";
        else if (len > maxLim) stateCls = " over";
        else if (rem <= 20) stateCls = " warn";

        const ring = el("span", "count-ring net-" + net + stateCls);
        ring.title = `${LABEL[net] || net}: ${len} / ${maxLim}`;
        const icoId = net === "bluesky" ? "#i-brand-bsky" : "#i-brand-masto";
        ring.innerHTML =
          `<svg class="ring-svg" viewBox="0 0 24 24">` +
          `<circle class="ring-track" cx="12" cy="12" r="9"/>` +
          `<circle class="ring-fill" cx="12" cy="12" r="9" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${(isHybridRing ? 0 : offset).toFixed(2)}"/>` +
          `</svg>` +
          `<svg class="ring-ico" viewBox="0 0 24 24"><use href="${icoId}"/></svg>`;
        wrap.append(ring);
      });
    }

    function update() {
      const targets = selected();
      const text = $("text").value;
      const lenText = [...text].length;

      const extraBskyLen = computeExtraBskyLen();
      const filledOpts = hasPoll ? pollOptions.map(o => o.trim()).filter(Boolean) : [];

      const limit = targets.length ? Math.min(...targets.map(n => LIMITS[n])) : 300;
      const effectiveLen = (targets.includes("bluesky") ? lenText + extraBskyLen : lenText);

      const isBoth = !reply && targets.includes("bluesky") && targets.includes("mastodon");
      const lenMasto = lenText;
      const lenBsky = lenText + extraBskyLen;
      const isHybridAutoThread = isBoth && threadPosts.length === 0 && lenBsky > LIMITS.bluesky && lenMasto <= LIMITS.mastodon;

      let bskyParts = null;
      let bskyValid = false;
      if (isHybridAutoThread) {
        bskyParts = splitTextIntoThread(text, LIMITS.bluesky, extraBskyLen);
        const bskyFirstTotal = bskyParts.length ? ([...bskyParts[0]].length + extraBskyLen) : 0;
        bskyValid = bskyParts.length >= 2 && bskyParts.length <= 25 && bskyFirstTotal <= LIMITS.bluesky && bskyParts.slice(1).every(p => [...p].length <= LIMITS.bluesky);
        $("count").innerHTML = t("composer.hybrid_count", {
          masto: lenMasto,
          bskyCount: bskyParts.length,
          mastoIco: brandIconHtml("mastodon"),
          bskyIco: brandIconHtml("bluesky")
        });
        $("count").title = t("composer.hybrid_count_tip", { bskyCount: bskyParts.length });
        $("count").classList.add("hybrid");
        $("count").classList.remove("over");
      } else {
        $("count").textContent = effectiveLen + " / " + limit;
        $("count").title = "";
        $("count").classList.remove("hybrid");
        $("count").classList.toggle("over", effectiveLen > limit);
      }
      updateCountRings(targets, lenMasto, lenBsky, isHybridAutoThread);

      // Exclusividade mútua entre Sondagem, Imagens e Vídeo
      if (images.length > 0 || attachedVideo) {
        $("pollBtn").setAttribute("disabled", "true");
        $("pollBtn").title = t("composer.poll_disabled_img");
      } else {
        $("pollBtn").removeAttribute("disabled");
        $("pollBtn").title = t("composer.poll_title");
      }

      const attachEl = $("attachBtn") || $("attachLabel");
      if (attachEl) {
        if (hasPoll) {
          attachEl.setAttribute("disabled", "true");
          attachEl.title = t("composer.attach_disabled_poll");
        } else if (attachedVideo) {
          attachEl.setAttribute("disabled", "true");
          attachEl.title = t("composer.video_disabled_max");
        } else if (images.length >= 4) {
          attachEl.setAttribute("disabled", "true");
          attachEl.title = t("composer.attach_disabled_max");
        } else {
          attachEl.removeAttribute("disabled");
          attachEl.title = t("composer.attach_title");
        }
        attachEl.classList.toggle("active", images.length > 0 || Boolean(attachedVideo));
        attachEl.setAttribute("aria-pressed", (images.length > 0 || Boolean(attachedVideo)) ? "true" : "false");
      }

      const pasteEl = $("pasteImgBtn");
      if (pasteEl) {
        if (hasPoll || images.length >= 4 || attachedVideo) {
          pasteEl.setAttribute("disabled", "true");
        } else {
          pasteEl.removeAttribute("disabled");
        }
      }

      const gifEl = $("gifBtn");
      if (gifEl) {
        if (hasPoll || images.length >= 4 || attachedVideo) {
          gifEl.setAttribute("disabled", "true");
        } else {
          gifEl.removeAttribute("disabled");
        }
      }

      const pollValid = !hasPoll || filledOpts.length >= 2;
      const hasContent = lenText > 0 || images.length > 0 || Boolean(attachedVideo) || (hasPoll && filledOpts.length >= 2) || Boolean(quote);

      let threadValid = true;
      let anyThreadOver = false;
      if (threadPosts.length > 0) {
        threadValid = threadPosts.every(p => {
          const pLen = [...(p.text || "")].length;
          if (pLen > limit) anyThreadOver = true;
          const cSpan = $("threadCount_" + p.id);
          if (cSpan) {
            cSpan.textContent = pLen + " / " + limit;
            cSpan.classList.toggle("over", pLen > limit);
          }
          const hasPostContent = (p.text || "").trim().length > 0 || (p.images && p.images.length > 0) || Boolean(p.video);
          return hasPostContent && pLen <= limit;
        });
      }

      const splitBtn = $("splitThreadBtn");
      if (splitBtn) {
        const overAny = effectiveLen > limit || anyThreadOver;
        const hasParas = threadPosts.length === 0 && /\n\s*\n/.test(text.trim()) && lenText > 0;
        splitBtn.hidden = !(overAny || hasParas);
        splitBtn.classList.toggle("tool--split-ready", overAny);
      }

      if (isHybridAutoThread && bskyParts) {
        $("send").innerHTML = t("composer.send_hybrid", {
          count: bskyParts.length,
          mastoIco: brandIconHtml("mastodon"),
          bskyIco: brandIconHtml("bluesky")
        });
      } else if (threadPosts.length > 0) {
        $("send").textContent = t("composer.publish_thread", { count: threadPosts.length + 1 });
      } else if (reply) {
        $("send").textContent = t("actions.reply") || "Responder";
      } else {
        $("send").textContent = t("composer.send");
      }

      const bskyActive = reply ? (reply.network === "bluesky") : targets.includes("bluesky");
      const mastoActive = reply ? (reply.network === "mastodon") : targets.includes("mastodon");
      const curVis = $("mastoVisibility") ? ($("mastoVisibility").value || "public") : "public";
      const noteEl = $("bskyNote");
      if (noteEl) {
        if (mastoActive && !reply && (curVis === "private" || curVis === "direct") && networks.includes("bluesky")) {
          noteEl.textContent = t("composer.vis_masto_only_note");
          noteEl.hidden = false;
        } else if (bskyActive && mastoActive && !reply && curVis === "unlisted") {
          noteEl.textContent = t("composer.vis_unlisted_bsky_note");
          noteEl.hidden = false;
        } else if (bskyActive && (hasCW || hasPoll)) {
          noteEl.textContent = t("composer.bsky_note");
          noteEl.hidden = false;
        } else {
          noteEl.hidden = true;
        }
      }
      const mentionNoteEl = $("mentionMapNote");
      if (mentionNoteEl) {
        const activeTargetsList = reply ? [reply.network] : targets;
        let mappedCount = countActiveMappedMentions(text, activeTargetsList);
        if (threadPosts.length > 0) {
          threadPosts.forEach(p => { mappedCount += countActiveMappedMentions(p.text || "", activeTargetsList); });
        }
        if (mappedCount > 0) {
          mentionNoteEl.textContent = t("composer.mention_mapped_note", { n: mappedCount });
          mentionNoteEl.hidden = false;
        } else {
          mentionNoteEl.hidden = true;
        }
      }
      if ($("mastoVisibility")) {
        $("mastoVisibility").hidden = true;
      }
      if ($("targetSelect")) {
        $("targetSelect").hidden = true;
      }
      updateNetToggleUI();
      updateVisToggleUI();

      const textValid = isHybridAutoThread ? bskyValid : effectiveLen <= limit;
      const sendDisabled = !hasContent || !pollValid || !textValid || !targets.length || !threadValid;
      $("send").disabled = sendDisabled;
      if ($("scheduleOpenBtn")) $("scheduleOpenBtn").disabled = sendDisabled;
      if ($("sideComposeBtn")) {
        const hasDraftState = hasContent || threadPosts.length > 0 || Boolean(reply);
        $("sideComposeBtn").classList.toggle("has-draft", hasDraftState);
      }
      updateMobileComposeTitle();
      scheduleAutoSave();
      scheduleComposerLinkPreview();
    }

    function startQuote(it, onlyNative = false) {
      closeModalsForNavigation();
      let txt = (it.text || "").trim();
      if (!txt && it.html) {
        const tmp = document.createElement("div");
        tmp.innerHTML = it.html;
        txt = (tmp.textContent || tmp.innerText || "").trim();
      }
      quote = {
        network: it.network,
        ref: it.ref,
        url: it.url,
        name: it.name,
        handle: it.handle,
        text: txt,
        avatar: it.avatar || ""
      };
      renderQuoteBox();
      const isRestrictedMastoQuote = it && it.network === "mastodon" && (it.visibility === "private" || it.visibility === "direct");
      if ((onlyNative || isRestrictedMastoQuote) && $("targetSelect")) {
        $("targetSelect").value = it.network;
      }
      if (viewMode === "deck") {
        if (!deckColumns.includes("compose")) {
          addDeckColumn("compose");
        }
        $("colComposeBody")?.scrollTo({ top: 0, behavior: "smooth" });
      }
      const ta = $("text");
      if (isMobileSingleCol()) {
        openMobileCompose(true);
      } else {
        ta.focus();
        if (viewMode !== "deck") {
          ta.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }
      update();
    }

    function cancelQuote() {
      quote = null;
      renderQuoteBox();
      update();
    }

    function renderQuoteBox() {
      const box = $("quoteBox");
      if (!quote) {
        box.hidden = true;
        $("quoteCard").innerHTML = "";
        return;
      }
      box.hidden = false;
      const qc = $("quoteCard");
      qc.innerHTML = "";
      const who = el("div", "quote-who");
      const b = el("b", null, quote.name || quote.handle);
      const s = el("span", null, " " + quote.handle + " · " + LABEL[quote.network]);
      who.append(b, s);
      const snip = el("div", "quote-snip", quote.text || t("composer.no_text"));
      qc.append(who, snip);
    }

    $("cancelQuote").onclick = cancelQuote;

    // --- SISTEMA DE RASCUNHOS (DRAFTS) ---

    let autoSaveTimer = null;
    function scheduleAutoSave() {
      if (autoSaveTimer) clearTimeout(autoSaveTimer);
      autoSaveTimer = setTimeout(() => {
        saveAutoDraft();
      }, 400);
    }

    function getComposerState() {
      const txt = ($("text") ? $("text").value : "").trim();
      const cw = ($("cwInput") ? $("cwInput").value : "").trim();
      const hasContent = txt.length > 0 ||
        images.length > 0 ||
        (hasPoll && pollOptions.some(o => o.trim().length > 0)) ||
        cw.length > 0 ||
        threadPosts.some(p => (p.text || "").trim().length > 0 || (p.images && p.images.length > 0)) ||
        Boolean(reply) ||
        Boolean(quote);

      if (!hasContent) return null;

      return {
        text: $("text") ? $("text").value : "",
        targets: selected(),
        visibility: $("mastoVisibility") ? $("mastoVisibility").value : "public",
        hasCW: Boolean(hasCW),
        cwText: $("cwInput") ? $("cwInput").value : "",
        hasPoll: Boolean(hasPoll),
        pollOptions: [...pollOptions],
        pollDuration: $("pollDuration") ? $("pollDuration").value : "86400",
        images: images.map(img => ({ data: img.data, mime: img.mime, alt: img.alt || "", aspectRatio: img.aspectRatio, is_gif: img.is_gif || undefined, gif_url: img.gif_url || undefined, thumb_data: img.thumb_data || undefined })),
        threadPosts: threadPosts.map(p => ({
          text: p.text || "",
          images: (p.images || []).map(img => ({ data: img.data, mime: img.mime, alt: img.alt || "", aspectRatio: img.aspectRatio, is_gif: img.is_gif || undefined, gif_url: img.gif_url || undefined, thumb_data: img.thumb_data || undefined }))
        })),
        reply: reply ? { ...reply } : null,
        quote: quote ? { ...quote } : null,
        updatedAt: Date.now()
      };
    }

    function saveAutoDraft() {
      const state = getComposerState();
      const ind = $("draftIndicator");
      if (!state) {
        try { localStorage.removeItem("mastosky_autosave"); } catch (_) { }
        if (ind) ind.hidden = true;
        return;
      }
      try {
        localStorage.setItem("mastosky_autosave", JSON.stringify(state));
        if (ind) {
          ind.hidden = false;
          const txt = ind.querySelector(".draft-indicator-text");
          if (txt) txt.textContent = t("drafts.draft_saved") || "Guardado";
        }
      } catch (err) {
        if (err.name === "QuotaExceededError" || err.code === 22) {
          try {
            const lightweight = {
              ...state,
              images: [],
              threadPosts: state.threadPosts.map(p => ({ ...p, images: [] }))
            };
            localStorage.setItem("mastosky_autosave", JSON.stringify(lightweight));
            if (ind) ind.hidden = false;
          } catch (_) { }
        }
      }
    }

    function checkAndRestoreAutoDraft() {
      try {
        const raw = localStorage.getItem("mastosky_autosave");
        if (!raw) return;
        const draft = JSON.parse(raw);
        if (!draft) return;

        const curText = ($("text") ? $("text").value : "").trim();
        if (!curText && !images.length && !threadPosts.length) {
          loadDraftIntoComposer(draft, false);
          const ind = $("draftIndicator");
          if (ind) {
            ind.hidden = false;
            const txt = ind.querySelector(".draft-indicator-text");
            if (txt) txt.textContent = t("drafts.autosave_restored") || "Rascunho restaurado";
          }
        }
      } catch (_) { }
    }

    function getSavedDrafts() {
      try {
        const raw = localStorage.getItem("mastosky_drafts");
        return raw ? JSON.parse(raw) : [];
      } catch (_) {
        return [];
      }
    }

    function persistSavedDrafts(drafts) {
      try {
        localStorage.setItem("mastosky_drafts", JSON.stringify(drafts));
        updateDraftsBadge();
        if (typeof scheduleServerSync === "function") {
          scheduleServerSync({ drafts });
        }
        return true;
      } catch (err) {
        if (err.name === "QuotaExceededError" || err.code === 22) {
          showAppAlert(t("drafts.quota_err") || "Limite de armazenamento atingido. Elimina rascunhos antigos.");
        }
        return false;
      }
    }

    let _serverSyncReady = false;
    let _suppressServerSync = false;
    let _serverSyncTimer = null;
    let _pendingServerSync = {};

    function getSyncPreferences() {
      const prefs = {
        theme: currentTheme,
        lang: currentLang,
        nav_mode: navMode,
        deck_columns: Array.isArray(deckColumns) ? [...deckColumns] : [],
        notif_sound: Boolean(notifSoundEnabled),
        notif_sound_pack: notifSoundPack,
        notif_types: (notifTypesEnabled && typeof notifTypesEnabled === "object") ? { ...notifTypesEnabled } : {},
        crosstalk_dedup: Boolean(crosstalkDedupEnabled),
        warn_missing_alt: Boolean(warnMissingAlt),
        boost_cluster: Boolean(boostClusterEnabled),
        handle_mappings: Array.isArray(handleMappings) ? handleMappings.map(m => ({ bluesky: m.bluesky, mastodon: m.mastodon, name: m.name || "" })) : []
      };
      if (!isCompactMobileViewport()) {
        prefs.view_mode = viewMode;
      }
      const savedAnchor = getSavedTimelineAnchor();
      if (savedAnchor && savedAnchor.key) {
        prefs.timeline_anchor = savedAnchor;
      }
      return prefs;
    }

    function scheduleServerSync(partial) {
      if (_suppressServerSync || !_serverSyncReady || !partial || typeof partial !== "object") return;
      Object.assign(_pendingServerSync, partial);
      if (_serverSyncTimer) clearTimeout(_serverSyncTimer);
      _serverSyncTimer = setTimeout(() => {
        flushServerSync(false);
      }, 250);
    }

    async function flushServerSync(keepalive = false) {
      if (_serverSyncTimer) {
        clearTimeout(_serverSyncTimer);
        _serverSyncTimer = null;
      }
      const payload = _pendingServerSync;
      if (!payload || !Object.keys(payload).length) return;
      _pendingServerSync = {};
      try {
        if (keepalive) {
          if (MastoSkyApiAdapter.isDirectMode()) {
            MastoSkyApiAdapter.request("/api/user_data", payload).catch(() => { });
            return;
          }
          const headers = { "Content-Type": "application/json" };
          const token = getCsrfToken();
          if (token) headers["X-CSRF-Token"] = token;
          MastoSkyApiAdapter.fetch("/api/user_data", {
            method: "POST",
            headers,
            body: JSON.stringify(payload),
            keepalive: true
          }).catch(() => { });
          return;
        }
        const res = await api("/api/user_data", payload);
        if (res && res.ok && res.data && res.data.updated_at) {
          try { localStorage.setItem("mastosky_server_sync_at", String(res.data.updated_at)); } catch (_) { }
        }
      } catch (_) { }
    }

    function _mergeSyncedLists(primary, secondary, keyFn) {
      const out = [];
      const seen = new Set();
      for (const item of [...(primary || []), ...(secondary || [])]) {
        const k = keyFn(item);
        if (k && !seen.has(k)) {
          seen.add(k);
          out.push(item);
        }
      }
      return out;
    }

    function applySyncedUserData(serverData, isInitialMerge = false) {
      if (!serverData || typeof serverData !== "object") return false;
      let mergedBack = false;
      _suppressServerSync = true;
      try {
        let savedChanged = false;
        if (Array.isArray(serverData.saved_collections)) {
          let nextCols = normalizeSavedCollections(serverData.saved_collections);
          if (isInitialMerge) {
            const localCols = getSavedCollections();
            if (localCols.length) {
              nextCols = _mergeSyncedLists(nextCols, localCols, c => c && c.id);
              if (nextCols.length > serverData.saved_collections.length) mergedBack = true;
            }
          }
          localStorage.setItem("mastosky_saved_collections", JSON.stringify(nextCols));
          savedChanged = true;
        }
        if (Array.isArray(serverData.saved_posts)) {
          let nextSaved = serverData.saved_posts;
          if (isInitialMerge) {
            const localSaved = getSavedPosts();
            if (localSaved.length) {
              nextSaved = _mergeSyncedLists(serverData.saved_posts, localSaved, p => p && (p.key || `${p.network || ""}:${p.id || p.uri || p.cid || ""}`));
              if (nextSaved.length > serverData.saved_posts.length) mergedBack = true;
            }
          }
          localStorage.setItem("mastosky_saved_posts", JSON.stringify(nextSaved));
          savedChanged = true;
        }
        if (savedChanged) {
          if (typeof refreshAllVisibleSaveButtons === "function") refreshAllVisibleSaveButtons();
          if (typeof renderSavedFeed === "function") renderSavedFeed();
        }

        if (Array.isArray(serverData.drafts)) {
          let nextDrafts = serverData.drafts;
          if (isInitialMerge) {
            const localDrafts = getSavedDrafts();
            if (localDrafts.length) {
              nextDrafts = _mergeSyncedLists(serverData.drafts, localDrafts, d => d && (d.id || `${d.text || ""}:${d.savedAt || ""}`));
              if (nextDrafts.length > serverData.drafts.length) mergedBack = true;
            }
          }
          localStorage.setItem("mastosky_drafts", JSON.stringify(nextDrafts));
          if (typeof updateDraftsBadge === "function") updateDraftsBadge();
          if ($("draftsModalOverlay") && !$("draftsModalOverlay").hidden && typeof renderDraftsList === "function") {
            renderDraftsList();
          }
        }

        let mutedChanged = false;
        if (Array.isArray(serverData.muted_words)) {
          let nextMuted = serverData.muted_words;
          if (isInitialMerge && mutedWords.length) {
            nextMuted = Array.from(new Set([...serverData.muted_words, ...mutedWords]));
            if (nextMuted.length > serverData.muted_words.length) mergedBack = true;
          }
          if (JSON.stringify(nextMuted) !== JSON.stringify(mutedWords)) {
            mutedWords = nextMuted;
            localStorage.setItem("mastosky_muted_words", JSON.stringify(mutedWords));
            mutedChanged = true;
          }
        }
        if (serverData.mute_mode === "warn" || serverData.mute_mode === "hide") {
          if (muteMode !== serverData.mute_mode) {
            muteMode = serverData.mute_mode;
            localStorage.setItem("mastosky_mute_mode", muteMode);
            if ($("cfgMuteModeSelect")) $("cfgMuteModeSelect").value = muteMode;
            mutedChanged = true;
          }
        }
        if (mutedChanged) {
          if (typeof renderMutedWordsChips === "function") renderMutedWordsChips();
          if (typeof refreshMutedFeeds === "function") refreshMutedFeeds();
        }

        const p = serverData.preferences;
        if (p && typeof p === "object") {
          if (p.theme && p.theme !== currentTheme) {
            applyTheme(p.theme, true);
          }
          if ((p.lang === "pt" || p.lang === "en") && p.lang !== currentLang) {
            setLang(p.lang);
          }
          if ((p.nav_mode === "sidebar" || p.nav_mode === "sticky" || p.nav_mode === "none") && p.nav_mode !== navMode) {
            setNavMode(p.nav_mode);
          }
          if (!isCompactMobileViewport() && (p.view_mode === "single" || p.view_mode === "deck") && p.view_mode !== viewMode) {
            applyViewMode(p.view_mode);
          }
          if (Array.isArray(p.deck_columns)) {
            const filtered = Array.from(new Set(p.deck_columns.filter(c => ALL_DECK_COLS.includes(c))));
            if (filtered.length && JSON.stringify(filtered) !== JSON.stringify(deckColumns)) {
              deckColumns = filtered;
              localStorage.setItem("mastosky_deck_columns", JSON.stringify(deckColumns));
              applyDeckColumnVisibility();
              syncDeckColsCheckboxes();
            }
          }
          if (typeof p.notif_sound_pack === "string" && NOTIF_SOUND_PACKS.includes(p.notif_sound_pack) && p.notif_sound_pack !== notifSoundPack) {
            notifSoundPack = p.notif_sound_pack;
            localStorage.setItem("mastosky_notif_pack", notifSoundPack);
            if ($("cfgNotifSoundPack")) $("cfgNotifSoundPack").value = notifSoundPack;
          }
          if (typeof p.notif_sound === "boolean" && p.notif_sound !== notifSoundEnabled) {
            notifSoundEnabled = p.notif_sound;
            localStorage.setItem("mastosky_notif_sound", notifSoundEnabled ? "true" : "false");
            if ($("cfgNotifSound")) $("cfgNotifSound").checked = notifSoundEnabled;
      if ($("cfgNotifSoundPack")) $("cfgNotifSoundPack").value = notifSoundPack;
      if ($("cfgNotifVolume")) {
        const pct = Math.round(notifSoundVolume * 100);
        $("cfgNotifVolume").value = String(pct);
        if ($("cfgNotifVolumeVal")) $("cfgNotifVolumeVal").textContent = pct + "%";
      }
          }
          if (typeof p.crosstalk_dedup === "boolean" && p.crosstalk_dedup !== crosstalkDedupEnabled) {
            crosstalkDedupEnabled = p.crosstalk_dedup;
            localStorage.setItem("mastosky_crosstalk_dedup", crosstalkDedupEnabled ? "true" : "false");
            if ($("cfgCrosstalkDedup")) $("cfgCrosstalkDedup").checked = crosstalkDedupEnabled;
            if (typeof renderHandleMappingsUI === "function") renderHandleMappingsUI();
            render();
            if (exploreItems && exploreItems.length) renderExplore();
          }
          if (typeof p.warn_missing_alt === "boolean" && p.warn_missing_alt !== warnMissingAlt) {
            warnMissingAlt = p.warn_missing_alt;
            localStorage.setItem("mastosky_warn_missing_alt", warnMissingAlt ? "true" : "false");
            if ($("cfgWarnMissingAlt")) $("cfgWarnMissingAlt").checked = warnMissingAlt;
          }
          if (typeof p.boost_cluster === "boolean" && p.boost_cluster !== boostClusterEnabled) {
            boostClusterEnabled = p.boost_cluster;
            localStorage.setItem("mastosky_boost_cluster", boostClusterEnabled ? "true" : "false");
            if ($("cfgBoostCluster")) $("cfgBoostCluster").checked = boostClusterEnabled;
            render();
          }
          if (Array.isArray(p.handle_mappings)) {
            const mergedMap = new Map();
            [...handleMappings, ...p.handle_mappings].forEach(m => {
              if (!m || !m.bluesky || !m.mastodon) return;
              const b = normalizeHandleToken(m.bluesky);
              const ms = normalizeHandleToken(m.mastodon);
              if (b && ms) mergedMap.set(b + "|" + ms, { bluesky: b, mastodon: ms, name: m.name || "" });
            });
            handleMappings = Array.from(mergedMap.values());
            saveHandleMappings(false);
            if (typeof renderHandleMappingsUI === "function") renderHandleMappingsUI();
          }
          if (p.notif_types && typeof p.notif_types === "object") {
            notifTypesEnabled = { ...notifTypesEnabled, ...p.notif_types };
            localStorage.setItem("mastosky_notif_types", JSON.stringify(notifTypesEnabled));
            if ($("cfgNotifTypeReplies")) $("cfgNotifTypeReplies").checked = notifTypesEnabled.replies !== false;
            if ($("cfgNotifTypeLikes")) $("cfgNotifTypeLikes").checked = notifTypesEnabled.likes !== false;
            if ($("cfgNotifTypeBoosts")) $("cfgNotifTypeBoosts").checked = notifTypesEnabled.boosts !== false;
            if ($("cfgNotifTypeFollows")) $("cfgNotifTypeFollows").checked = notifTypesEnabled.follows !== false;
          }
          if (p.timeline_anchor && typeof p.timeline_anchor === "object" && p.timeline_anchor.key) {
            applyRemoteTimelineAnchor(p.timeline_anchor, isInitialMerge);
          }
        }
      } finally {
        _suppressServerSync = false;
      }
      return mergedBack;
    }

    async function pullUserDataFromServer(isInitial = false) {
      if (!isInitial && Object.keys(_pendingServerSync).length) return;
      try {
        const res = await api("/api/user_data");
        if (!res || !res.ok || !res.data) {
          if (isInitial) _serverSyncReady = true;
          return;
        }
        const serverData = res.data;
        const serverUpdatedAt = Number(serverData.updated_at || 0);
        const lastSyncedAt = Number(localStorage.getItem("mastosky_server_sync_at") || 0);

        if (serverUpdatedAt === 0) {
          _serverSyncReady = true;
          const localSaved = getSavedPosts();
          const localCols = getSavedCollections();
          const localDrafts = getSavedDrafts();
          const hasCustomLocal = localSaved.length || localCols.length || localDrafts.length || mutedWords.length ||
            Boolean(localStorage.getItem("mastosky_theme") || localStorage.getItem("mastosky_deck_columns") ||
              localStorage.getItem("mastosky_view_mode") || localStorage.getItem("mastosky_lang"));
          if (hasCustomLocal) {
            scheduleServerSync({
              saved_posts: localSaved,
              saved_collections: localCols,
              drafts: localDrafts,
              muted_words: mutedWords,
              mute_mode: muteMode,
              preferences: getSyncPreferences()
            });
          }
          return;
        }

        if (serverUpdatedAt > lastSyncedAt) {
          const isInitialMerge = Boolean(isInitial && lastSyncedAt === 0);
          const needsPushBack = applySyncedUserData(serverData, isInitialMerge);
          try { localStorage.setItem("mastosky_server_sync_at", String(serverUpdatedAt)); } catch (_) { }
          _serverSyncReady = true;
          if (needsPushBack) {
            scheduleServerSync({
              saved_posts: getSavedPosts(),
              saved_collections: getSavedCollections(),
              drafts: getSavedDrafts(),
              muted_words: mutedWords,
              mute_mode: muteMode,
              preferences: getSyncPreferences()
            });
          }
          return;
        }
        if (isInitial) _serverSyncReady = true;
      } catch (_) {
        if (isInitial) _serverSyncReady = true;
      }
    }

    function initServerSync() {
      ALL_DECK_COLS.forEach(c => {
        const chk = $("chkCol" + c.charAt(0).toUpperCase() + c.slice(1));
        if (chk) {
          chk.addEventListener("change", () => syncPrefsToServer());
        }
      });
      window.addEventListener("focus", () => pullUserDataFromServer(false));
      window.addEventListener("beforeunload", () => {
        captureCurrentTimelineAnchor(true);
        flushServerSync(true);
      });
      window.addEventListener("pagehide", () => {
        captureCurrentTimelineAnchor(true);
        flushServerSync(true);
      });
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") {
          captureCurrentTimelineAnchor(true);
          flushServerSync(true);
        } else if (document.visibilityState === "visible") {
          pullUserDataFromServer(false);
        }
      });
      initTimelinePositionSync();
      pullUserDataFromServer(true);
    }

    let _tlAnchorTimer = null;
    let pendingResumeAnchor = null;
    let dismissedResumeAnchorTs = 0;

    function getLocalDeviceId() {
      try {
        let id = localStorage.getItem("mastosky_device_id");
        if (!id) {
          id = "dev_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
          localStorage.setItem("mastosky_device_id", id);
        }
        return id;
      } catch (_) {
        return "dev_mem";
      }
    }

    function getSavedTimelineAnchor() {
      try {
        const raw = localStorage.getItem("mastosky_timeline_anchor");
        if (!raw) return null;
        const obj = JSON.parse(raw);
        return (obj && typeof obj === "object" && obj.key) ? obj : null;
      } catch (_) {
        return null;
      }
    }

    function saveLocalTimelineAnchor(anchor) {
      try {
        if (anchor && anchor.key) {
          localStorage.setItem("mastosky_timeline_anchor", JSON.stringify(anchor));
        }
      } catch (_) { }
    }

    function getTimelineTopVisiblePost() {
      const feedEl = $("feed");
      if (!feedEl) return null;
      if (viewMode !== "deck" && (tab !== "timeline" || threadIt)) return null;
      const cards = feedEl.querySelectorAll(".post[data-post-key]");
      if (!cards.length) return null;

      let topLine = 0;
      if (viewMode === "deck") {
        const body = $("colTimelineBody");
        if (!body) return null;
        topLine = body.getBoundingClientRect().top + 8;
      } else {
        const hdr = document.querySelector(".top-nav-wrap");
        topLine = (hdr ? hdr.getBoundingClientRect().bottom : 0) + 12;
      }

      for (const card of cards) {
        const rect = card.getBoundingClientRect();
        if (rect.bottom > topLine && rect.height > 0) {
          return {
            key: card.dataset.postKey || "",
            time: card.dataset.postTime || "",
            card,
            rect,
            topLine
          };
        }
      }
      return null;
    }

    function captureCurrentTimelineAnchor(immediate = false) {
      const topPost = getTimelineTopVisiblePost();
      if (!topPost || !topPost.key) return;
      const prev = getSavedTimelineAnchor();
      if (prev && prev.key === topPost.key) return;
      const anchor = {
        key: topPost.key,
        time: topPost.time || "",
        updated_at: Date.now(),
        device_id: getLocalDeviceId()
      };
      saveLocalTimelineAnchor(anchor);
      if (immediate && _serverSyncReady) {
        Object.assign(_pendingServerSync, { preferences: getSyncPreferences() });
      } else {
        scheduleServerSync({ preferences: { timeline_anchor: anchor } });
      }
    }

    function scheduleTimelineAnchorCapture() {
      if (_tlAnchorTimer) return;
      _tlAnchorTimer = setTimeout(() => {
        _tlAnchorTimer = null;
        captureCurrentTimelineAnchor(false);
      }, 1000);
    }

    function applyRemoteTimelineAnchor(remote, isInitialMerge = false) {
      if (!remote || !remote.key) return;
      const local = getSavedTimelineAnchor();
      const remoteTs = Number(remote.updated_at) || 0;
      const localTs = Number(local && local.updated_at) || 0;
      const isOtherDevice = remote.device_id && remote.device_id !== getLocalDeviceId();
      if (!local || remoteTs > localTs) {
        saveLocalTimelineAnchor(remote);
        if (isOtherDevice || isInitialMerge) {
          pendingResumeAnchor = remote;
          updateResumeReadingBanner();
        }
      } else if (isInitialMerge && isOtherDevice && localTs === remoteTs) {
        pendingResumeAnchor = remote;
        updateResumeReadingBanner();
      }
    }

    function updateResumeReadingBanner() {
      const banner = $("resumeReadingBanner");
      const label = $("resumeReadingLabel");
      if (!banner) return;
      if (!pendingResumeAnchor || !pendingResumeAnchor.key || !items.length) {
        banner.hidden = true;
        return;
      }
      if (dismissedResumeAnchorTs && pendingResumeAnchor.updated_at === dismissedResumeAnchorTs) {
        banner.hidden = true;
        return;
      }
      const feedEl = $("feed");
      if (!feedEl) {
        banner.hidden = true;
        return;
      }
      let targetCard = null;
      try {
        targetCard = feedEl.querySelector(`.post[data-post-key="${CSS.escape(pendingResumeAnchor.key)}"]`);
      } catch (_) { }
      if (targetCard) {
        const topPost = getTimelineTopVisiblePost();
        if (topPost && topPost.key === pendingResumeAnchor.key) {
          banner.hidden = true;
          return;
        }
        const rect = targetCard.getBoundingClientRect();
        const refTop = topPost ? topPost.topLine : 80;
        if (rect.top >= refTop - 20 && rect.top <= refTop + 140) {
          banner.hidden = true;
          return;
        }
      }
      if (label) {
        const agoStr = pendingResumeAnchor.time ? ago(pendingResumeAnchor.time) : "";
        label.textContent = agoStr
          ? t("feed.resume_reading_time", { ago: agoStr })
          : t("feed.resume_reading");
      }
      banner.hidden = false;
    }

    async function jumpToResumeAnchor() {
      if (!pendingResumeAnchor || !pendingResumeAnchor.key) return;
      const banner = $("resumeReadingBanner");
      const label = $("resumeReadingLabel");
      const btn = $("resumeReadingBtn");
      const anchor = pendingResumeAnchor;
      const feedEl = $("feed");
      if (!feedEl) return;

      const findCard = () => {
        try {
          return feedEl.querySelector(`.post[data-post-key="${CSS.escape(anchor.key)}"]`);
        } catch (_) {
          return null;
        }
      };

      let targetCard = findCard();
      if (!targetCard && typeof loadMoreTimeline === "function") {
        if (btn) btn.disabled = true;
        if (label) label.textContent = t("feed.resume_loading");
        for (let attempt = 0; attempt < 3 && !targetCard; attempt++) {
          const moreBtn = feedEl.querySelector(".load-more-btn");
          if (!moreBtn || moreBtn.disabled) break;
          await loadMoreTimeline();
          targetCard = findCard();
        }
        if (btn) btn.disabled = false;
      }

      if (!targetCard && anchor.time) {
        const anchorTs = Date.parse(anchor.time) || 0;
        if (anchorTs) {
          for (const card of feedEl.querySelectorAll(".post[data-post-time]")) {
            const cardTs = Date.parse(card.dataset.postTime || "") || 0;
            if (cardTs && cardTs <= anchorTs) {
              targetCard = card;
              break;
            }
          }
        }
      }

      dismissedResumeAnchorTs = anchor.updated_at || Date.now();
      pendingResumeAnchor = null;
      if (banner) banner.hidden = true;

      if (targetCard) {
        if (viewMode === "deck") {
          const body = $("colTimelineBody");
          if (body) {
            const bodyRect = body.getBoundingClientRect();
            const cardRect = targetCard.getBoundingClientRect();
            body.scrollTo({
              top: body.scrollTop + (cardRect.top - bodyRect.top) - 12,
              behavior: "smooth"
            });
          } else {
            targetCard.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        } else {
          const hdr = document.querySelector(".top-nav-wrap");
          const hdrBottom = hdr ? hdr.getBoundingClientRect().bottom : 0;
          const cardRect = targetCard.getBoundingClientRect();
          window.scrollTo({
            top: Math.max(0, window.scrollY + cardRect.top - hdrBottom - 12),
            behavior: "smooth"
          });
        }
        targetCard.classList.add("is-resume-highlight");
        setTimeout(() => targetCard.classList.remove("is-resume-highlight"), 2600);
      } else if ($("msg")) {
        $("msg").className = "msg";
        $("msg").textContent = t("feed.resume_not_found");
        setTimeout(() => {
          if ($("msg").textContent === t("feed.resume_not_found")) $("msg").textContent = "";
        }, 3000);
      }
    }

    function initTimelinePositionSync() {
      if ($("resumeReadingBtn")) {
        $("resumeReadingBtn").onclick = jumpToResumeAnchor;
      }
      if ($("resumeReadingDismiss")) {
        $("resumeReadingDismiss").onclick = () => {
          if (pendingResumeAnchor) {
            dismissedResumeAnchorTs = pendingResumeAnchor.updated_at || Date.now();
          }
          pendingResumeAnchor = null;
          if ($("resumeReadingBanner")) $("resumeReadingBanner").hidden = true;
        };
      }
      window.addEventListener("scroll", () => {
        if (viewMode !== "deck" && tab === "timeline" && !threadIt) {
          scheduleTimelineAnchorCapture();
        }
      }, { passive: true });
      const tlBody = $("colTimelineBody");
      if (tlBody) {
        tlBody.addEventListener("scroll", () => {
          if (viewMode === "deck") scheduleTimelineAnchorCapture();
        }, { passive: true });
      }
    }

    let scheduledItemsCache = [];

    function describeComposeActivityPreview(obj) {
      if (!obj || typeof obj !== "object") return t("drafts.media_short");
      const rawText = (obj.text || (Array.isArray(obj.thread) && obj.thread[0] && obj.thread[0].text) || "").trim();
      if (rawText) return rawText;
      if (obj.video) return t("drafts.media_video");
      const imgs = Array.isArray(obj.images) ? obj.images : [];
      if (imgs.length === 1) return t("drafts.media_image_one");
      if (imgs.length > 1) return t("drafts.media_images_many", { n: imgs.length });
      if (Array.isArray(obj.thread) && obj.thread.length > 1) return t("drafts.media_thread");
      return t("drafts.media_short");
    }

    function renderDeckComposeActivity() {
      const box = $("deckComposeActivity");
      if (!box) return;
      const drafts = getSavedDrafts();
      const scheduled = (scheduledItemsCache || []).filter(it => it.status !== "published");
      box.hidden = false;
      box.replaceChildren();

      if (!drafts.length && !scheduled.length) {
        box.classList.add("is-empty");
        const hint = el("div", "deck-compose-activity-hint");
        const isMac = /Mac|iPhone|iPad/.test(navigator.platform || "");
        const mod = isMac ? "⌘" : "Ctrl";
        hint.textContent = currentLang === "en"
          ? `${mod}+Enter to post · ? for keyboard shortcuts`
          : `${mod}+Enter para publicar · ? para atalhos de teclado`;
        box.append(hint);
        return;
      }

      box.classList.remove("is-empty");

      if (drafts.length) {
        const head = el("div", "deck-compose-activity-head");
        const title = el("span", null, t("drafts.modal_title"));
        const count = el("span", null, String(drafts.length));
        head.append(title, count);
        box.append(head);

        drafts.slice(0, 3).forEach(d => {
          const btn = el("button", "deck-compose-activity-item");
          btn.type = "button";
          const ico = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          ico.setAttribute("class", "ico");
          const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
          use.setAttribute("href", "#i-draft");
          ico.append(use);

          const preview = describeComposeActivityPreview(d);
          const txt = el("span", "deck-compose-activity-txt", preview);
          const meta = el("span", "deck-compose-activity-meta", d.updatedAt ? ago(new Date(d.updatedAt).toISOString()) : "");
          btn.append(ico, txt, meta);
          btn.onclick = () => loadDraftFromLibrary(d.id);
          box.append(btn);
        });
      }

      if (scheduled.length) {
        const sHead = el("div", "deck-compose-activity-head");
        if (drafts.length) sHead.style.marginTop = "4px";
        const sTitle = el("span", null, t("scheduled.title"));
        const sCount = el("span", null, String(scheduled.length));
        sHead.append(sTitle, sCount);
        box.append(sHead);

        scheduled.slice(0, 3).forEach(it => {
          const btn = el("button", "deck-compose-activity-item");
          btn.type = "button";
          const ico = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          ico.setAttribute("class", "ico");
          const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
          use.setAttribute("href", "#i-calendar-clock");
          ico.append(use);

          const payload = it.payload || {};
          const preview = describeComposeActivityPreview(payload);
          const txt = el("span", "deck-compose-activity-txt", preview);
          const meta = el("span", "deck-compose-activity-meta", it.scheduled_at ? formatScheduledTime(it.scheduled_at) : "");
          btn.append(ico, txt, meta);
          btn.onclick = () => openScheduledModal();
          box.append(btn);
        });
      }
    }

    function initDeckScrollTopVisibility() {
      const container = $("deckContainer");
      if (!container) return;
      container.querySelectorAll(".deck-col").forEach(col => {
        const body = col.querySelector(".deck-col-body");
        if (!body || body.dataset.scrollTopInit) return;
        body.dataset.scrollTopInit = "1";
        let rafPending = false;
        body.addEventListener("scroll", () => {
          if (rafPending) return;
          rafPending = true;
          requestAnimationFrame(() => {
            rafPending = false;
            col.classList.toggle("is-scrolled", body.scrollTop > 120);
          });
        }, { passive: true });
      });
    }

    function updateDeckScrollArrows() {
      const container = $("deckContainer");
      const leftBtn = $("deckScrollLeftBtn");
      const rightBtn = $("deckScrollRightBtn");
      if (!container || !leftBtn || !rightBtn) return;
      if (viewMode !== "deck" || window.innerWidth < 768) {
        leftBtn.hidden = true;
        rightBtn.hidden = true;
        return;
      }
      const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
      if (maxScroll <= 6) {
        leftBtn.hidden = true;
        rightBtn.hidden = true;
        return;
      }
      leftBtn.hidden = container.scrollLeft <= 6;
      rightBtn.hidden = container.scrollLeft >= maxScroll - 6;
    }

    function initDeckHorizontalNav() {
      const container = $("deckContainer");
      const leftBtn = $("deckScrollLeftBtn");
      const rightBtn = $("deckScrollRightBtn");
      if (!container || !leftBtn || !rightBtn) return;
      const scrollByStep = (dir) => {
        const step = Math.max(360, Math.round(container.clientWidth * 0.72));
        container.scrollBy({ left: dir * step, behavior: "smooth" });
      };
      leftBtn.addEventListener("click", () => scrollByStep(-1));
      rightBtn.addEventListener("click", () => scrollByStep(1));
      let rafPending = false;
      const scheduleUpdate = () => {
        if (rafPending) return;
        rafPending = true;
        requestAnimationFrame(() => {
          rafPending = false;
          updateDeckScrollArrows();
        });
      };
      container.addEventListener("scroll", scheduleUpdate, { passive: true });
      window.addEventListener("resize", scheduleUpdate, { passive: true });
      if (typeof ResizeObserver === "function") {
        const ro = new ResizeObserver(scheduleUpdate);
        ro.observe(container);
      }
      scheduleUpdate();
    }

    function initMobileHeaderAutoHide() {
      const wrap = $("topNavWrap");
      if (!wrap) return;
      let lastY = window.scrollY || 0;
      let rafPending = false;
      window.addEventListener("scroll", () => {
        if (rafPending) return;
        rafPending = true;
        requestAnimationFrame(() => {
          rafPending = false;
          if (!isCompactMobileViewport() || viewMode === "deck" || document.body.classList.contains("mobile-compose-open")) {
            wrap.classList.remove("header-hidden");
            lastY = window.scrollY || 0;
            return;
          }
          const y = Math.max(0, window.scrollY || 0);
          const docH = Math.max(document.documentElement.scrollHeight || 0, document.body.scrollHeight || 0);
          const nearBottom = docH > 0 && (y + window.innerHeight >= docH - 64);
          if (y <= 36 || nearBottom) {
            wrap.classList.remove("header-hidden");
            lastY = y;
          } else if (y - lastY > 12 && y > 72) {
            wrap.classList.add("header-hidden");
            lastY = y;
          } else if (lastY - y > 8) {
            wrap.classList.remove("header-hidden");
            lastY = y;
          }
        });
      }, { passive: true });
    }

    function updateDraftsBadge() {
      const drafts = getSavedDrafts();
      const label = drafts.length > 99 ? "99+" : String(drafts.length);
      ["draftsBadge", "deckDraftsBadge", "mobileDraftsBadge"].forEach(id => {
        const badge = $(id);
        if (!badge) return;
        if (drafts.length > 0) {
          badge.textContent = label;
          badge.hidden = false;
        } else {
          badge.hidden = true;
        }
      });
      renderDeckComposeActivity();
    }

    function saveCurrentComposerToDrafts() {
      const state = getComposerState();
      const msg = $("draftsMsg");
      if (!state) {
        if (msg) {
          msg.className = "msg err";
          msg.textContent = t("drafts.save_empty_err");
          setTimeout(() => { if (msg.textContent === t("drafts.save_empty_err")) msg.textContent = ""; }, 3000);
        }
        return false;
      }
      const drafts = getSavedDrafts();
      const entry = {
        ...state,
        id: "draft_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6)
      };
      drafts.unshift(entry);
      if (persistSavedDrafts(drafts)) {
        renderDraftsList();
        if (msg) {
          msg.className = "msg";
          msg.textContent = t("drafts.saved_success");
          setTimeout(() => { if (msg.textContent === t("drafts.saved_success")) msg.textContent = ""; }, 3000);
        }
        return true;
      }
      return false;
    }

    async function loadDraftFromLibrary(id) {
      const drafts = getSavedDrafts();
      const draft = drafts.find(d => d.id === id);
      if (!draft) return;

      const curState = getComposerState();
      if (curState) {
        if (!(await askConfirm(t("drafts.load_confirm") || "Substituir o conteúdo atual do compositor por este rascunho?"))) {
          return;
        }
      }

      loadDraftIntoComposer(draft, true);
      closeDraftsModal();

      $("msg").className = "msg";
      $("msg").textContent = t("drafts.loaded") || "Rascunho carregado no compositor.";
      setTimeout(() => { if ($("msg").textContent === t("drafts.loaded")) $("msg").textContent = ""; }, 3500);
    }

    function loadDraftIntoComposer(draft, fromLibrary = false) {
      if (!draft) return;

      $("text").value = draft.text || "";

      if (draft.targets && draft.targets.length && $("targetSelect")) {
        if (draft.targets.includes("bluesky") && draft.targets.includes("mastodon")) $("targetSelect").value = "all";
        else if (draft.targets.includes("bluesky")) $("targetSelect").value = "bluesky";
        else if (draft.targets.includes("mastodon")) $("targetSelect").value = "mastodon";
        updateNetToggleUI();
      }

      images = Array.isArray(draft.images) ? draft.images.map(img => ({ ...img })) : [];
      renderPreviews();

      hasCW = Boolean(draft.hasCW);
      if ($("cwInput")) $("cwInput").value = draft.cwText || "";
      renderCW();

      hasPoll = Boolean(draft.hasPoll);
      pollOptions = Array.isArray(draft.pollOptions) && draft.pollOptions.length >= 2 ? [...draft.pollOptions] : ["", ""];
      if ($("pollDuration") && draft.pollDuration) $("pollDuration").value = draft.pollDuration;
      renderPoll();

      if ($("mastoVisibility") && draft.visibility) {
        $("mastoVisibility").value = draft.visibility;
        updateVisToggleUI();
      }

      threadPosts = Array.isArray(draft.threadPosts) ? draft.threadPosts.map(p => ({
        id: nextThreadId++,
        text: p.text || "",
        images: Array.isArray(p.images) ? [...p.images] : []
      })) : [];
      renderThreadPosts();

      reply = draft.reply || null;
      renderReplyBox();

      quote = draft.quote || null;
      renderQuoteBox();

      update();
      saveAutoDraft();
      if (fromLibrary && isMobileSingleCol()) {
        openMobileCompose(true);
      }
    }

    function deleteDraftFromLibrary(id) {
      const drafts = getSavedDrafts().filter(d => d.id !== id);
      persistSavedDrafts(drafts);
      renderDraftsList();
    }

    async function clearAllDrafts() {
      if (!(await askConfirm(t("drafts.clear_all_confirm") || "Tens a certeza que queres eliminar TODOS os rascunhos guardados?"))) {
        return;
      }
      persistSavedDrafts([]);
      renderDraftsList();
    }

    async function discardCurrentComposer() {
      const curState = getComposerState();
      if (curState) {
        if (!(await askConfirm(t("drafts.discard_confirm") || "Tens a certeza que queres descartar o texto e anexos atuais?"))) {
          return;
        }
      }
      $("text").value = "";
      images = [];
      renderPreviews();
      threadPosts = [];
      renderThreadPosts();
      hasCW = false;
      renderCW();
      hasPoll = false;
      pollOptions = ["", ""];
      renderPoll();
      reply = null;
      lastReplyAutoHandle = "";
      renderReplyBox();
      quote = null;
      renderQuoteBox();
      try {
        localStorage.removeItem("mastosky_autosave");
      } catch (_) { }
      const ind = $("draftIndicator");
      if (ind) ind.hidden = true;
      update();
    }

    function openDraftsModal() {
      const overlay = $("draftsOverlay");
      if (!overlay) return;
      rememberModalFocus();
      const msg = $("draftsMsg");
      if (msg) msg.textContent = "";
      renderDraftsList();
      overlay.hidden = false;
      document.body.style.overflow = "hidden";
    }

    function closeDraftsModal() {
      const overlay = $("draftsOverlay");
      if (!overlay) return;
      overlay.hidden = true;
      restoreModalFocus();
    }

    function renderDraftsList() {
      const list = $("draftsList");
      const countText = $("draftsCountText");
      const foot = $("draftsFoot");
      if (!list) return;

      const drafts = getSavedDrafts();
      updateDraftsBadge();

      if (countText) {
        countText.textContent = drafts.length === 1
          ? t("drafts.count_one")
          : t("drafts.count_many", { n: drafts.length });
      }

      if (foot) {
        foot.hidden = drafts.length < 2;
      }

      list.replaceChildren();

      if (!drafts.length) {
        const empty = el("div", "drafts-empty");
        empty.innerHTML = `
      <svg class="ico" style="width:36px;height:36px;opacity:0.4"><use href="#i-draft"/></svg>
      <div><b>${t("drafts.empty")}</b></div>
      <div style="font-size:12.5px;max-width:340px">${t("drafts.empty_tip")}</div>
    `;
        list.append(empty);
        return;
      }

      drafts.forEach(draft => {
        const card = el("div", "draft-card");

        const head = el("div", "draft-header");
        const time = el("span", "draft-time");
        time.textContent = draft.updatedAt ? ago(new Date(draft.updatedAt).toISOString()) : "";

        const tags = el("div", "draft-tags");

        if (draft.targets && draft.targets.length) {
          const netPill = el("span", "draft-pill pill-net");
          if (draft.targets.includes("bluesky") && draft.targets.includes("mastodon")) {
            netPill.textContent = "🌐 " + t("composer.net_badge_both");
          } else if (draft.targets.includes("bluesky")) {
            netPill.append(brandIconEl("bluesky"), " Bluesky");
          } else if (draft.targets.includes("mastodon")) {
            netPill.append(brandIconEl("mastodon"), " Mastodon");
          }
          tags.append(netPill);
        }

        if (draft.threadPosts && draft.threadPosts.length) {
          const p = el("span", "draft-pill");
          p.textContent = t("drafts.tag_thread", { n: draft.threadPosts.length + 1 });
          tags.append(p);
        }
        if (draft.images && draft.images.length) {
          const p = el("span", "draft-pill");
          p.textContent = t("drafts.tag_images", { n: draft.images.length });
          tags.append(p);
        }
        if (draft.hasPoll) {
          const p = el("span", "draft-pill");
          p.textContent = t("drafts.tag_poll");
          tags.append(p);
        }
        if (draft.hasCW) {
          const p = el("span", "draft-pill");
          p.textContent = t("drafts.tag_cw");
          tags.append(p);
        }
        if (draft.quote) {
          const p = el("span", "draft-pill");
          p.textContent = t("drafts.tag_quote");
          tags.append(p);
        }
        if (draft.reply) {
          const p = el("span", "draft-pill");
          p.textContent = t("drafts.tag_reply");
          tags.append(p);
        }

        head.append(time, tags);

        const body = el("div", "draft-body");
        const txt = (draft.text || "").trim();
        if (txt) {
          body.textContent = txt;
        } else if (draft.threadPosts && draft.threadPosts.some(p => (p.text || "").trim())) {
          const firstThreadTxt = draft.threadPosts.find(p => (p.text || "").trim())?.text || "";
          body.textContent = firstThreadTxt;
        } else {
          body.classList.add("empty-text");
          body.textContent = t("composer.no_text");
        }

        const acts = el("div", "draft-actions");
        const loadBtn = el("button", "send-sm");
        loadBtn.type = "button";
        loadBtn.textContent = t("drafts.load_btn");
        loadBtn.onclick = () => loadDraftFromLibrary(draft.id);

        const delBtn = el("button", "rm-sm");
        delBtn.type = "button";
        delBtn.title = t("drafts.del_title");
        delBtn.textContent = "🗑️";
        delBtn.onclick = async () => {
          if (await askConfirm(t("drafts.del_confirm"))) {
            deleteDraftFromLibrary(draft.id);
          }
        };

        acts.append(delBtn, loadBtn);
        card.append(head, body, acts);
        list.append(card);
      });
    }

    function exportBackupData() {
      const data = {
        app: "MastoSky",
        format_version: 1,
        exported_at: new Date().toISOString(),
        drafts: getSavedDrafts(),
        saved_posts: getSavedPosts(),
        saved_collections: getSavedCollections(),
        muted_words: (typeof mutedWords !== "undefined") ? mutedWords : [],
        deck_columns: (typeof deckColumns !== "undefined") ? deckColumns : [],
        preferences: {
          theme: currentTheme,
          lang: currentLang,
          view_mode: viewMode,
          nav_mode: (typeof navMode !== "undefined") ? navMode : "sidebar",
          notif_sound: (typeof notifSoundEnabled !== "undefined") ? notifSoundEnabled : true,
          notif_desktop: (typeof notifDesktopEnabled !== "undefined") ? notifDesktopEnabled : false,
          notif_types: (typeof notifTypesEnabled !== "undefined") ? notifTypesEnabled : {},
          mute_mode: (typeof muteMode !== "undefined") ? muteMode : "warn",
          crosstalk_dedup: (typeof crosstalkDedupEnabled !== "undefined") ? crosstalkDedupEnabled : true,
          handle_mappings: Array.isArray(handleMappings) ? handleMappings : []
        }
      };

      const jsonStr = JSON.stringify(data, null, 2);
      const blob = new Blob([jsonStr], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const dateStr = new Date().toISOString().split("T")[0];
      a.href = url;
      a.download = `mastosky-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      const fb = $("backupFeedbackMsg");
      if (fb) {
        fb.className = "msg success";
        fb.textContent = t("setup.backup_exported_ok", {
          drafts: data.drafts.length,
          saved: data.saved_posts.length
        });
      }
    }

    function importBackupData(file) {
      const fb = $("backupFeedbackMsg");
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const parsed = JSON.parse(e.target.result);
          if (!parsed || (parsed.app !== "MastoSky" && !parsed.drafts && !parsed.saved_posts)) {
            if (fb) {
              fb.className = "msg err";
              fb.textContent = t("setup.backup_invalid_err");
            }
            return;
          }

          let restoredDrafts = 0;
          let restoredSaved = 0;

          // 1. Restaurar Rascunhos (mesclar sem duplicados)
          if (Array.isArray(parsed.drafts)) {
            const existingDrafts = getSavedDrafts();
            const existingIds = new Set(existingDrafts.map(d => d.id));
            const toAdd = parsed.drafts.filter(d => d && d.id && !existingIds.has(d.id));
            if (toAdd.length) {
              const merged = existingDrafts.concat(toAdd);
              persistSavedDrafts(merged);
              restoredDrafts = toAdd.length;
              updateDraftsBadge();
              if ($("draftsOverlay") && !$("draftsOverlay").hidden) {
                renderDraftsList();
              }
            }
          }

          // 2. Restaurar Coleções e Guardados (mesclar sem duplicados)
          if (Array.isArray(parsed.saved_collections)) {
            const existingCols = getSavedCollections();
            const existingColIds = new Set(existingCols.map(c => c.id));
            const colsToAdd = normalizeSavedCollections(parsed.saved_collections).filter(c => !existingColIds.has(c.id));
            if (colsToAdd.length) {
              persistSavedCollections(existingCols.concat(colsToAdd));
            }
          }

          if (Array.isArray(parsed.saved_posts)) {
            const existingSaved = getSavedPosts();
            const existingKeys = new Set(existingSaved.map(s => getPostKey(s)).filter(Boolean));
            const toAdd = parsed.saved_posts.filter(s => {
              const k = getPostKey(s);
              return k && !existingKeys.has(k);
            });
            if (toAdd.length) {
              const merged = existingSaved.concat(toAdd);
              persistSavedPosts(merged);
              restoredSaved = toAdd.length;
              renderSavedFeed();
            } else if (Array.isArray(parsed.saved_collections)) {
              renderSavedFeed();
            }
          } else if (Array.isArray(parsed.saved_collections)) {
            renderSavedFeed();
          }

          // 3. Restaurar Colunas do Deck se fornecidas
          if (Array.isArray(parsed.deck_columns) && parsed.deck_columns.length) {
            const valid = parsed.deck_columns.filter(c => ALL_DECK_COLS.includes(c));
            if (valid.length) {
              deckColumns = Array.from(new Set(valid));
              localStorage.setItem("mastosky_deck_columns", JSON.stringify(deckColumns));
              applyDeckColumnVisibility();
              syncDeckColsCheckboxes();
            }
          }

          // 4. Restaurar Preferências
          if (parsed.preferences && typeof parsed.preferences === "object") {
            const p = parsed.preferences;
            if (p.theme && ["system", "light", "dark"].includes(p.theme)) {
              applyTheme(p.theme, true);
              if ($("cfgThemeSelect")) $("cfgThemeSelect").value = p.theme;
            }
            if (p.lang && ["pt", "en"].includes(p.lang)) {
              currentLang = p.lang;
              localStorage.setItem("mastosky_lang", p.lang);
              applyI18n();
              if ($("cfgLangSelect")) $("cfgLangSelect").value = p.lang;
            }
            if (p.nav_mode && ["sidebar", "sticky", "none"].includes(p.nav_mode)) {
              setNavMode(p.nav_mode);
            }
            if (typeof p.notif_sound === "boolean") {
              notifSoundEnabled = p.notif_sound;
              localStorage.setItem("mastosky_notif_sound", String(notifSoundEnabled));
              if ($("cfgNotifSound")) $("cfgNotifSound").checked = notifSoundEnabled;
      if ($("cfgNotifSoundPack")) $("cfgNotifSoundPack").value = notifSoundPack;
      if ($("cfgNotifVolume")) {
        const pct = Math.round(notifSoundVolume * 100);
        $("cfgNotifVolume").value = String(pct);
        if ($("cfgNotifVolumeVal")) $("cfgNotifVolumeVal").textContent = pct + "%";
      }
            }
            if (p.mute_mode === "warn" || p.mute_mode === "hide") {
              muteMode = p.mute_mode;
              if ($("cfgMuteModeSelect")) $("cfgMuteModeSelect").value = muteMode;
            }
            if (typeof p.crosstalk_dedup === "boolean") {
              crosstalkDedupEnabled = p.crosstalk_dedup;
              localStorage.setItem("mastosky_crosstalk_dedup", crosstalkDedupEnabled ? "true" : "false");
              if ($("cfgCrosstalkDedup")) $("cfgCrosstalkDedup").checked = crosstalkDedupEnabled;
              if (typeof renderHandleMappingsUI === "function") renderHandleMappingsUI();
              render();
              if (exploreItems && exploreItems.length) renderExplore();
            }
            if (Array.isArray(p.handle_mappings)) {
              const mergedMap = new Map();
              [...handleMappings, ...p.handle_mappings].forEach(m => {
                if (!m || !m.bluesky || !m.mastodon) return;
                const b = normalizeHandleToken(m.bluesky);
                const ms = normalizeHandleToken(m.mastodon);
                if (b && ms) mergedMap.set(b + "|" + ms, { bluesky: b, mastodon: ms, name: m.name || "" });
              });
              handleMappings = Array.from(mergedMap.values());
              saveHandleMappings(false);
              if (typeof renderHandleMappingsUI === "function") renderHandleMappingsUI();
            }
          }

          if (Array.isArray(parsed.muted_words)) {
            const cleaned = parsed.muted_words.map(w => String(w || "").trim().toLowerCase()).filter(Boolean);
            mutedWords = Array.from(new Set([...(mutedWords || []), ...cleaned]));
          }
          persistMutedSettings();
          renderMutedWordsChips();
          refreshMutedFeeds();

          if (fb) {
            fb.className = "msg success";
            fb.textContent = t("setup.backup_imported_ok", {
              drafts: restoredDrafts,
              saved: restoredSaved
            });
          }
        } catch (err) {
          if (fb) {
            fb.className = "msg err";
            fb.textContent = t("setup.backup_parse_err") + ": " + (err.message || err);
          }
        }
      };
      reader.readAsText(file);
    }

    if ($("exportBackupBtn")) $("exportBackupBtn").onclick = exportBackupData;
    if ($("importBackupBtn") && $("importBackupFileInput")) {
      $("importBackupBtn").onclick = () => $("importBackupFileInput").click();
      $("importBackupFileInput").onchange = (e) => {
        if (e.target.files && e.target.files[0]) {
          importBackupData(e.target.files[0]);
          e.target.value = "";
        }
      };
    }
    if ($("exportDraftsBtn")) $("exportDraftsBtn").onclick = exportBackupData;
    if ($("netStatusCloseBtn")) $("netStatusCloseBtn").onclick = hideNetStatus;

    if ($("draftsBtn")) $("draftsBtn").onclick = openDraftsModal;
    if ($("closeDrafts")) $("closeDrafts").onclick = closeDraftsModal;
    if ($("draftsOverlay")) {
      $("draftsOverlay").onclick = (e) => {
        if (e.target === $("draftsOverlay")) closeDraftsModal();
      };
    }
    if ($("closeUserProfileModal")) $("closeUserProfileModal").onclick = closeUserProfileModal;
    if ($("userProfileOverlay")) {
      $("userProfileOverlay").onclick = (e) => {
        if (e.target === $("userProfileOverlay")) closeUserProfileModal();
      };
    }
    if ($("saveCurrentDraftBtn")) $("saveCurrentDraftBtn").onclick = saveCurrentComposerToDrafts;
    if ($("clearAllDraftsBtn")) $("clearAllDraftsBtn").onclick = clearAllDrafts;
    if ($("discardComposerBtn")) $("discardComposerBtn").onclick = discardCurrentComposer;

    if ($("closePartialPost")) {
      $("closePartialPost").onclick = () => {
        closePartialPostModal();
        if (pendingPartialData) {
          const msg = $("msg");
          if (msg) {
            msg.className = "msg err";
            msg.textContent = t("composer.partial_editing_note") || "Podes rever a tua publicação e reenviar apenas para a rede em falta.";
          }
          $("text").focus();
        }
      };
    }
    if ($("partialPostOverlay")) {
      $("partialPostOverlay").onclick = (e) => {
        if (e.target === $("partialPostOverlay")) {
          closePartialPostModal();
          if (pendingPartialData) {
            const msg = $("msg");
            if (msg) {
              msg.className = "msg err";
              msg.textContent = t("composer.partial_editing_note") || "Podes rever a tua publicação e reenviar apenas para a rede em falta.";
            }
          }
        }
      };
    }
    if ($("finishPartialPostBtn")) {
      $("finishPartialPostBtn").onclick = () => {
        if (pendingPartialData) {
          clearComposer(pendingPartialData.threadPayload);
          pendingPartialData = null;
        }
        closePartialPostModal();
        const msg = $("msg");
        if (msg) {
          msg.className = "msg";
          msg.textContent = t("composer.posted");
        }
      };
    }
    if ($("editPartialPostBtn")) {
      $("editPartialPostBtn").onclick = () => {
        closePartialPostModal();
        const msg = $("msg");
        if (msg) {
          msg.className = "msg err";
          msg.textContent = t("composer.partial_editing_note") || "Podes rever a tua publicação e reenviar apenas para a rede em falta.";
        }
        $("text").focus();
      };
    }
    if ($("retryPartialPostBtn")) {
      $("retryPartialPostBtn").onclick = async () => {
        if (!pendingPartialData) return;
        const { good, bad, bodyPayload, threadPayload } = pendingPartialData;
        const retryTargets = bad.map(([n]) => n);
        const retryBtn = $("retryPartialPostBtn");
        const retryTxt = $("retryPartialPostText");

        if (retryBtn) retryBtn.disabled = true;
        if (retryTxt) retryTxt.textContent = t("composer.partial_retrying");

        const retryBody = { ...bodyPayload, targets: retryTargets };
        if (retryBody.reply && !retryTargets.includes(retryBody.reply.network)) {
          delete retryBody.reply;
        }

        try {
          const res = await api("/api/post", retryBody);
          const newBad = Object.entries(res).filter(([, v]) => v !== "ok");
          const newGood = Object.entries(res).filter(([, v]) => v === "ok");

          if (newBad.length === 0) {
            closePartialPostModal();
            clearComposer(threadPayload);
            const msg = $("msg");
            if (msg) {
              msg.className = "msg";
              msg.textContent = threadPayload ? (t("composer.thread_published") || "Fio publicado com sucesso!") : t("composer.posted");
            }
            pendingPartialData = null;
          } else {
            const combinedGood = [...good, ...newGood];
            pendingPartialData = { good: combinedGood, bad: newBad, bodyPayload, threadPayload };
            openPartialPostModal(combinedGood, newBad, bodyPayload, threadPayload);
          }
        } catch (err) {
          showAppAlert(err.message || "Erro ao reenviar.");
          if (retryBtn) retryBtn.disabled = false;
          if (retryTxt) {
            if (retryTargets.length === 1) {
              retryTxt.textContent = t("composer.partial_retry_btn", { net: LABEL[retryTargets[0]] });
            } else {
              retryTxt.textContent = t("composer.partial_retry_all_failed");
            }
          }
        }
      };
    }

    function closeBoostMenu() {
      if (activeBoostMenu) {
        activeBoostMenu.remove();
        activeBoostMenu = null;
      }
    }

    document.addEventListener("click", (e) => {
      if (activeBoostMenu && !activeBoostMenu.contains(e.target)) {
        closeBoostMenu();
      }
    });
    window.addEventListener("scroll", (e) => {
      if (activeBoostMenu && e && e.target && e.target.nodeType === 1 && activeBoostMenu.contains(e.target)) return;
      closeBoostMenu();
    }, { passive: true, capture: true });

    function openBoostMenu(it, btn) {
      if (activeBoostMenu) {
        const isSame = activeBoostMenu._btn === btn;
        closeBoostMenu();
        if (isSame) return;
      }

      const menu = el("div", "boost-popover");
      menu._btn = btn;

      // Secção: Partilhar noutra rede
      const otherNet = it.network === "bluesky" ? "mastodon" : "bluesky";
      const isRestrictedMasto = it.network === "mastodon" && (it.visibility === "private" || it.visibility === "direct");
      if (networks.length > 1 && networks.includes(otherNet)) {
        const secOut = el("div", "boost-header", t("share_menu.out_net"));
        if (isRestrictedMasto) {
          const blockedNote = el("div", "boost-private-note");
          const cleanBlockedText = t("share_menu.private_blocked").replace(/^🔒\s*/, "");
          blockedNote.innerHTML = `<svg class="ico"><use href="#i-vis-private" /></svg><span></span>`;
          blockedNote.querySelector("span").textContent = cleanBlockedText;
          menu.append(secOut, blockedNote, el("div", "boost-divider"));
        } else {
          const btnCross = el("button", "boost-btn-cross");
          btnCross.innerHTML = '<svg class="ico"><use href="#i-cross" /></svg> <span>' + t("share_menu.cross_post", { net: LABEL[otherNet] }) + '</span>';
          btnCross.onclick = (e) => {
            e.stopPropagation();
            closeBoostMenu();
            openCrossPostModal(it);
          };
          menu.append(secOut, btnCross, el("div", "boost-divider"));
        }
      }

      // Secção: Nesta rede
      const secIn = el("div", "boost-header", t("share_menu.in_net", { net: LABEL[it.network] }));
      const btnRepost = el("button", null);
      btnRepost.innerHTML = ICONS.boost + " <span>" + (it.boosted ? t("share_menu.undo_repost") : t("share_menu.repost")) + "</span>";
      btnRepost.onclick = (e) => {
        e.stopPropagation();
        closeBoostMenu();
        act(it, "boost", btn);
      };

      const btnQuote = el("button", null);
      btnQuote.innerHTML = '<svg class="ico"><use href="#i-message" /></svg> <span>' + t("share_menu.quote") + '</span>';
      btnQuote.onclick = (e) => {
        e.stopPropagation();
        closeBoostMenu();
        startQuote(it, true);
      };

      menu.append(secIn, btnRepost, btnQuote);
      document.body.append(menu);

      const rect = btn.getBoundingClientRect();
      menu.style.top = (rect.bottom + 4) + "px";
      menu.style.left = Math.max(10, Math.min(window.innerWidth - 225, rect.left - 10)) + "px";

      activeBoostMenu = menu;
    }

    function openPostMoreMenu(btn, buildItems) {
      if (activeBoostMenu) {
        const isSame = activeBoostMenu._btn === btn;
        closeBoostMenu();
        if (isSame) return;
      }

      const menu = el("div", "boost-popover");
      menu._btn = btn;
      const itemsList = buildItems();
      if (!itemsList.length) return;
      itemsList.forEach(item => menu.append(item));
      document.body.append(menu);

      const rect = btn.getBoundingClientRect();
      const mw = menu.offsetWidth || 200;
      const mh = menu.offsetHeight || 160;
      const left = Math.max(10, Math.min(window.innerWidth - mw - 10, rect.right - mw));
      const spaceBelow = window.innerHeight - rect.bottom;
      const top = spaceBelow < mh + 16 && rect.top > mh + 16
        ? (rect.top - mh - 4)
        : (rect.bottom + 4);
      menu.style.top = top + "px";
      menu.style.left = left + "px";

      activeBoostMenu = menu;
    }

    function buildPostMoreButton(it, postEl, bodyEl, actsEl, opts = {}) {
      const shareUrl = su(it && it.url);
      const vidDlHref = getDownloadableVideoHref(it && it.media);
      const trText = (typeof opts.translateText === "string"
        ? opts.translateText
        : [it && it.text, it && it.quote && it.quote.text].filter(Boolean).join("\n\n—\n")).trim();
      const canOwn = Boolean(opts.allowOwnActions && it && it.is_own);
      const authorHandle = (!it?.is_own && (it?.handle || it?.author_handle))
        ? normalizeMutedUserHandle(it.handle || it.author_handle)
        : "";

      if (!shareUrl && !vidDlHref && !trText && !canOwn && !authorHandle) return null;

      let translatedBox = null;
      let isTranslating = false;

      const bMore = el("button", "act-btn act-more");
      bMore.title = t("actions.more");
      bMore.setAttribute("aria-label", bMore.title);
      bMore.innerHTML = ICONS.more;
      bMore.onclick = (e) => {
        e.stopPropagation();
        openPostMoreMenu(bMore, () => {
          const list = [];
          const notifyAction = () => { if (typeof opts.onAction === "function") opts.onAction(); };

          if (shareUrl) {
            const bSh = el("button", "act-btn act-share");
            bSh.innerHTML = ICONS.share + " <span></span>";
            bSh.querySelector("span").textContent = t("actions.share_ext");
            bSh.onclick = (ev) => {
              ev.stopPropagation();
              notifyAction();
              closeBoostMenu();
              sharePostExternal(it, bMore);
            };
            list.push(bSh);
          }

          if (vidDlHref) {
            const bDl = el("a", "act-btn act-download");
            bDl.href = vidDlHref;
            bDl.setAttribute("download", "mastosky-video.mp4");
            bDl.innerHTML = ICONS.download + " <span></span>";
            bDl.querySelector("span").textContent = t("post.download_video");
            bDl.onclick = (ev) => {
              ev.stopPropagation();
              notifyAction();
              closeBoostMenu();
            };
            list.push(bDl);
          }

          if (trText) {
            const bTr = el("button", "act-btn act-translate");
            const isShown = Boolean(translatedBox && !translatedBox.hidden);
            if (isShown) bTr.classList.add("on");
            if (isTranslating) bTr.classList.add("loading");
            bTr.innerHTML = ICONS.translate + " <span></span>";
            bTr.querySelector("span").textContent = isShown ? t("actions.translated_with_ai") : t("actions.translate");
            bTr.onclick = async (ev) => {
              ev.stopPropagation();
              notifyAction();
              if (translatedBox) {
                translatedBox.hidden = !translatedBox.hidden;
                closeBoostMenu();
                return;
              }
              if (isTranslating) return;
              isTranslating = true;
              bTr.classList.add("loading");
              bTr.disabled = true;
              try {
                const res = await api("/api/translate", {
                  text: trText,
                  target_lang: currentLang
                });
                if (res && res.translated) {
                  translatedBox = el("div", "post-translated-box");
                  const badge = el("div", "post-translated-badge");
                  badge.innerHTML = ICONS.translate + ' <span>' + t("actions.translated_with_ai") + '</span>';
                  const content = el("div", "post-translated-text", res.translated);
                  translatedBox.append(badge, content);
                  if (bodyEl) bodyEl.insertAdjacentElement("afterend", translatedBox);
                  else actsEl.insertAdjacentElement("beforebegin", translatedBox);
                  closeBoostMenu();
                } else {
                  throw new Error(res?.error || "Falha na tradução");
                }
              } catch (err) {
                closeBoostMenu();
                showNetStatus("offline", err.message || "Erro", 3500);
              } finally {
                isTranslating = false;
                bTr.classList.remove("loading");
                bTr.disabled = false;
              }
            };
            list.push(bTr);
          }

          if (authorHandle) {
            if (list.length) list.push(el("div", "boost-divider"));
            const bMute = el("button", "act-btn act-mute-user");
            bMute.innerHTML = '<svg class="ico" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><use href="#i-volume-off"/></svg> <span></span>';
            const muted = isUserMuted(authorHandle);
            bMute.querySelector("span").textContent = muted
              ? (currentLang === "en" ? `Unmute ${authorHandle}` : `Deixar de silenciar ${authorHandle}`)
              : (currentLang === "en" ? `Mute ${authorHandle}` : `Silenciar ${authorHandle}`);
            bMute.onclick = (ev) => {
              ev.stopPropagation();
              notifyAction();
              toggleMuteUser(authorHandle);
              closeBoostMenu();
            };
            list.push(bMute);
          }

          if (canOwn) {
            if (list.length) list.push(el("div", "boost-divider"));
            const isBsky = it.network === "bluesky";
            const bskyEdit = isBsky ? getBskyEditState(it) : null;
            const useNativeBskyEdit = isBsky && bskyEdit && bskyEdit.canNativeEdit;
            const bE = el("button", "act-btn act-edit");
            bE.innerHTML = ICONS.edit + " <span></span>";
            bE.querySelector("span").textContent = useNativeBskyEdit
              ? t("actions.edit_bsky_window", { time: formatEditCountdown(bskyEdit.secondsRemaining) })
              : t(isBsky ? "actions.edit_bsky" : "actions.edit");
            bE.onclick = (ev) => {
              ev.stopPropagation();
              closeBoostMenu();
              if (isBsky && !useNativeBskyEdit) reeditBlueskyPost(it, postEl);
              else openEditPostModal(it, postEl);
            };
            list.push(bE);

            const bD = el("button", "act-btn act-del");
            bD.innerHTML = ICONS.trash + " <span></span>";
            bD.querySelector("span").textContent = t("actions.delete");
            bD.onclick = (ev) => {
              ev.stopPropagation();
              closeBoostMenu();
              deletePost(it, postEl);
            };
            list.push(bD);
          }

          return list;
        });
      };

      return bMore;
    }

    let crossPostTarget = null;
    let crossPostTheme = "cosmic";

    const FONT_SANS = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

    function getCanvasWrappedLines(ctx, text, maxWidth, maxLines = 14) {
      if (!text) return [];
      const paragraphs = text.split(/\r?\n/);
      const lines = [];

      for (let p = 0; p < paragraphs.length; p++) {
        const rawPara = paragraphs[p].trim();
        if (!rawPara) {
          if (lines.length > 0 && lines.length < maxLines) {
            lines.push("");
          }
          continue;
        }
        const words = rawPara.split(/\s+/);
        let currentLine = "";

        for (let w = 0; w < words.length; w++) {
          const testLine = currentLine ? (currentLine + " " + words[w]) : words[w];
          const metrics = ctx.measureText(testLine);
          if (metrics.width > maxWidth && currentLine) {
            lines.push(currentLine);
            currentLine = words[w];
            if (lines.length >= maxLines - 1) {
              currentLine += " …";
              break;
            }
          } else {
            currentLine = testLine;
          }
        }
        if (currentLine) {
          lines.push(currentLine);
        }
        if (lines.length >= maxLines) break;
      }
      return lines;
    }

    function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 12) {
      const words = text.split(/\s+/);
      let line = "";
      let lineCount = 0;

      for (let n = 0; n < words.length; n++) {
        const testLine = line + (line ? " " : "") + words[n];
        const metrics = ctx.measureText(testLine);
        if (metrics.width > maxWidth && n > 0) {
          ctx.fillText(line, x, y);
          line = words[n];
          y += lineHeight;
          lineCount++;
          if (lineCount >= maxLines - 1 && n < words.length - 1) {
            line += " …";
            break;
          }
        } else {
          line = testLine;
        }
      }
      ctx.fillText(line, x, y);
      return y + lineHeight;
    }

    const _crossImgCache = new Map();
    const CROSS_IMG_CACHE_MAX = 30;

    function loadImgSafe(url) {
      return new Promise((resolve) => {
        if (!url) return resolve(null);
        const cached = _crossImgCache.get(url);
        if (cached && cached.complete && cached.naturalWidth > 0) {
          _crossImgCache.delete(url);
          _crossImgCache.set(url, cached);
          return resolve(cached);
        }
        const cacheAndResolve = (loaded) => {
          if (loaded && loaded.naturalWidth > 0) {
            if (_crossImgCache.size >= CROSS_IMG_CACHE_MAX) {
              const firstKey = _crossImgCache.keys().next().value;
              if (firstKey !== undefined) _crossImgCache.delete(firstKey);
            }
            _crossImgCache.set(url, loaded);
          }
          resolve(loaded);
        };
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => cacheAndResolve(img);
        img.onerror = () => {
          // Se o proxy falhou, tenta carregar diretamente da URL com CORS anónimo
          const direct = new Image();
          direct.crossOrigin = "anonymous";
          direct.onload = () => cacheAndResolve(direct);
          direct.onerror = () => {
            // Fallback: carregar diretamente sem crossOrigin
            const noCors = new Image();
            noCors.onload = () => cacheAndResolve(noCors);
            noCors.onerror = () => resolve(null);
            noCors.src = url;
          };
          direct.src = url;
        };
        if (url.startsWith("http://") || url.startsWith("https://")) {
          img.src = MastoSkyApiAdapter.proxyImageUrl(url);
        } else {
          img.src = url;
        }
      });
    }

    function drawRoundedImage(ctx, img, x, y, w, h, r = 16, fit = "cover", isLight = false) {
      if (!img) return;
      const nw = img.naturalWidth || img.width || 1;
      const nh = img.naturalHeight || img.height || 1;
      const imgRatio = nw / nh;
      const targetRatio = w / h;
      const borderColor = isLight ? "rgba(17, 24, 39, 0.12)" : "rgba(255, 255, 255, 0.14)";

      let frameX = x, frameY = y, frameW = w, frameH = h;
      if (fit === "contain") {
        if (imgRatio > targetRatio) {
          frameW = w;
          frameH = frameW / imgRatio;
          frameX = x;
          frameY = y + (h - frameH) / 2;
        } else {
          frameH = h;
          frameW = frameH * imgRatio;
          frameX = x + (w - frameW) / 2;
          frameY = y;
        }

        // Fundo suave de moldura quando a imagem vertical/horizontal deixa margens laterais ou verticais
        if (Math.abs(frameW - w) > 8 || Math.abs(frameH - h) > 8) {
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(x, y, w, h, r);
          ctx.fillStyle = isLight ? "#EEF2F7" : "rgba(255, 255, 255, 0.045)";
          ctx.fill();
          ctx.strokeStyle = isLight ? "rgba(17, 24, 39, 0.07)" : "rgba(255, 255, 255, 0.08)";
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        }
      }

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(frameX, frameY, frameW, frameH, r);
      ctx.clip();

      if (fit === "contain") {
        ctx.drawImage(img, 0, 0, nw, nh, frameX, frameY, frameW, frameH);
      } else {
        let sx, sy, sw, sh;
        if (imgRatio > targetRatio) {
          sh = nh;
          sw = sh * targetRatio;
          sx = (nw - sw) / 2;
          sy = 0;
        } else {
          sw = nw;
          sh = sw / targetRatio;
          sx = 0;
          sy = (nh - sh) / 2;
        }
        ctx.drawImage(img, sx, sy, sw, sh, frameX, frameY, frameW, frameH);
      }
      ctx.restore();

      // Borda subtil adaptada ao tema
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(frameX, frameY, frameW, frameH, r);
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

    function drawRichLinkCard(ctx, x, y, w, h, r = 16, m = {}, isLight = false) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      if (isLight) {
        ctx.fillStyle = "#F3F5FA";
      } else {
        const bgGrad = ctx.createLinearGradient(x, y, x, y + h);
        bgGrad.addColorStop(0, "#151B38");
        bgGrad.addColorStop(1, "#0D1126");
        ctx.fillStyle = bgGrad;
      }
      ctx.fill();
      ctx.strokeStyle = isLight ? "rgba(17, 24, 39, 0.12)" : "rgba(77, 178, 255, 0.28)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const pad = 30;
      const innerW = w - pad * 2;
      const domain = (m.url || "").replace(/^https?:\/\//, "").split("/")[0] || "LINK";
      ctx.fillStyle = isLight ? "#0768BD" : "#4DB2FF";
      ctx.font = "bold 18px " + FONT_SANS;
      ctx.fillText(truncateCanvasText(ctx, "🔗 " + domain.toUpperCase(), innerW), x + pad, y + pad + 14);

      const title = m.title || domain;
      ctx.fillStyle = isLight ? "#111827" : "#FFFFFF";
      ctx.font = "bold 26px " + FONT_SANS;
      const titleEndY = wrapCanvasText(ctx, title, x + pad, y + pad + 60, innerW, 36, 3);

      if (m.description) {
        ctx.fillStyle = isLight ? "#4B5563" : "#9AA0D6";
        ctx.font = "18px " + FONT_SANS;
        wrapCanvasText(ctx, m.description, x + pad, titleEndY + 22, innerW, 26, 3);
      }
      ctx.restore();
    }

    function drawMediaFallback(ctx, x, y, w, h, r = 16, label = "🖼️ Imagem", isLight = false) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fillStyle = isLight ? "#EEF2F7" : "rgba(255,255,255,0.06)";
      ctx.fill();
      ctx.strokeStyle = isLight ? "rgba(17,24,39,0.12)" : "rgba(255,255,255,0.12)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = isLight ? "#4B5563" : "#9AA0D6";
      ctx.font = "18px " + FONT_SANS;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const displayLabel = truncateCanvasText(ctx, label, Math.max(40, w - 32));
      ctx.fillText(displayLabel, x + w / 2, y + h / 2);
      ctx.restore();
    }

    function drawExternalPreviewFrame(ctx, img, x, y, w, h, r, m, isLight = false) {
      const isCompact = h < 310;
      const padX = isCompact ? 16 : 22;
      const innerW = Math.max(80, w - padX * 2);
      const domain = (m.url || "").replace(/^https?:\/\//, "").split("/")[0] || "";
      const title = (m.title || "").trim();

      const domainFont = (isCompact ? "bold 13px " : "bold 14px ") + FONT_SANS;
      const titleFont = (isCompact ? "bold 16px " : "bold 20px ") + FONT_SANS;
      const titleLineH = isCompact ? 22 : 26;

      let titleLines = [];
      if (title) {
        ctx.font = titleFont;
        const words = title.split(/\s+/);
        let cur = "";
        for (let i = 0; i < words.length; i++) {
          const test = cur ? (cur + " " + words[i]) : words[i];
          if (ctx.measureText(test).width > innerW && cur) {
            titleLines.push(cur);
            cur = words[i];
            if (titleLines.length >= 1) {
              const rest = [cur].concat(words.slice(i + 1)).join(" ");
              cur = truncateCanvasText(ctx, rest, innerW);
              break;
            }
          } else {
            cur = test;
          }
        }
        if (cur) titleLines.push(truncateCanvasText(ctx, cur, innerW));
      }

      const barPadY = isCompact ? 11 : 15;
      const domainH = domain ? (isCompact ? 18 : 20) : 0;
      const titleGap = (domain && titleLines.length) ? 5 : 0;
      const barH = Math.min(
        Math.round(h * 0.42),
        barPadY * 2 + domainH + titleGap + titleLines.length * titleLineH
      );
      const imgH = Math.max(80, h - barH);

      const nw = img.naturalWidth || img.width || 1;
      const nh = img.naturalHeight || img.height || 1;
      const imgRatio = nw / nh;
      const targetRatio = w / imgH;
      let sx, sy, sw, sh;
      if (imgRatio > targetRatio) {
        sh = nh;
        sw = sh * targetRatio;
        sx = (nw - sw) / 2;
        sy = 0;
      } else {
        sw = nw;
        sh = sw / targetRatio;
        sx = 0;
        sy = (nh - sh) / 2;
      }

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.clip();

      // Imagem limpa sem barra sobreposta
      ctx.drawImage(img, sx, sy, sw, sh, x, y, w, imgH);

      // Faixa dedicada de metadados por baixo da imagem
      const barY = y + imgH;
      ctx.fillStyle = isLight ? "#F3F5FA" : "#0F172F";
      ctx.fillRect(x, barY, w, barH);

      ctx.strokeStyle = isLight ? "rgba(17, 24, 39, 0.08)" : "rgba(255, 255, 255, 0.10)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, barY + 0.5);
      ctx.lineTo(x + w, barY + 0.5);
      ctx.stroke();

      let curY = barY + barPadY;
      ctx.textAlign = "start";
      ctx.textBaseline = "top";
      if (domain) {
        ctx.font = domainFont;
        ctx.fillStyle = isLight ? "#0768BD" : "#4DB2FF";
        ctx.fillText(truncateCanvasText(ctx, domain.toUpperCase(), innerW), x + padX, curY);
        curY += domainH + titleGap;
      }
      if (titleLines.length) {
        ctx.font = titleFont;
        ctx.fillStyle = isLight ? "#111827" : "#EEF0FF";
        for (const ln of titleLines) {
          ctx.fillText(ln, x + padX, curY);
          curY += titleLineH;
        }
      }
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.strokeStyle = isLight ? "rgba(17, 24, 39, 0.12)" : "rgba(255, 255, 255, 0.14)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

    function isCardVideoMedia(m) {
      if (!m) return false;
      const tp = String(m.type || "").toLowerCase();
      if (tp === "video" || tp === "gifv") return true;
      return /\.(m3u8|mp4|webm|mov)(?:[?#]|$)/i.test(String(m.url || ""));
    }

    function getCardMediaImgSrc(m) {
      if (!m) return "";
      if (m.type === "external" || isCardVideoMedia(m)) {
        return m.thumb || m.poster || m.preview_url || "";
      }
      return m.url || m.thumb || "";
    }

    function drawVideoPlayOverlay(ctx, x, y, w, h) {
      const r = Math.min(44, Math.max(24, Math.round(Math.min(w, h) * 0.14)));
      const cx = x + w / 2;
      const cy = y + h / 2;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(8, 12, 24, 0.72)";
      ctx.fill();
      ctx.lineWidth = Math.max(2, Math.round(r * 0.08));
      ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
      ctx.stroke();

      const tri = r * 0.42;
      ctx.beginPath();
      ctx.moveTo(cx - tri * 0.65, cy - tri);
      ctx.lineTo(cx + tri * 1.15, cy);
      ctx.lineTo(cx - tri * 0.65, cy + tri);
      ctx.closePath();
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.restore();
    }

    async function drawMediaGrid(ctx, mediaList, boxX, boxY, boxW, boxH, preloadedImgs = null, isLight = false) {
      const count = Math.min(mediaList.length, 4);
      const gap = 12;
      const radius = 18;

      const loadedImgs = preloadedImgs || await Promise.all(
        mediaList.slice(0, count).map(m => loadImgSafe(getCardMediaImgSrc(m)))
      );

      if (count === 1) {
        const m0 = mediaList[0];
        const isVid = isCardVideoMedia(m0);
        if (loadedImgs[0]) {
          if (m0.type === "external") {
            drawExternalPreviewFrame(ctx, loadedImgs[0], boxX, boxY, boxW, boxH, radius, m0, isLight);
          } else {
            // Para imagens normais (fotografias/posters): ajusta a moldura à proporção real sem barras laterais vazias
            const img0 = loadedImgs[0];
            const nw = img0.naturalWidth || img0.width || 1;
            const nh = img0.naturalHeight || img0.height || 1;
            const ratio = nw / nh;
            let drawW = boxW;
            let drawH = boxH;
            if (nw / nh > boxW / boxH) {
              drawH = Math.round(boxW / ratio);
            } else {
              drawW = Math.round(boxH * ratio);
            }
            const drawX = Math.round(boxX + (boxW - drawW) / 2);
            const drawY = Math.round(boxY + (boxH - drawH) / 2);

            if (ratio < 0.62 && boxW - drawW > 80) {
              // Fundo desfocado muito subtil apenas para screenshots extremamente altos
              ctx.save();
              ctx.beginPath();
              ctx.roundRect(boxX, boxY, boxW, boxH, radius);
              ctx.clip();
              ctx.globalAlpha = isLight ? 0.18 : 0.26;
              try { ctx.filter = "blur(26px)"; } catch (_) { }
              const scaleCover = Math.max(boxW / nw, boxH / nh) * 1.15;
              const cw = nw * scaleCover;
              const ch = nh * scaleCover;
              ctx.drawImage(img0, boxX + (boxW - cw) / 2, boxY + (boxH - ch) / 2, cw, ch);
              ctx.restore();
            }

            ctx.save();
            ctx.shadowColor = isLight ? "rgba(15, 23, 42, 0.14)" : "rgba(0, 0, 0, 0.42)";
            ctx.shadowBlur = 22;
            ctx.shadowOffsetY = 8;
            ctx.beginPath();
            ctx.roundRect(drawX, drawY, drawW, drawH, radius);
            ctx.fillStyle = isLight ? "#FFFFFF" : "#0A0E1B";
            ctx.fill();
            ctx.restore();

            ctx.save();
            ctx.beginPath();
            ctx.roundRect(drawX, drawY, drawW, drawH, radius);
            ctx.clip();
            ctx.drawImage(img0, drawX, drawY, drawW, drawH);
            if (isVid) drawVideoPlayOverlay(ctx, drawX, drawY, drawW, drawH);
            ctx.restore();

            ctx.beginPath();
            ctx.roundRect(drawX, drawY, drawW, drawH, radius);
            ctx.strokeStyle = isLight ? "rgba(15, 23, 42, 0.12)" : "rgba(255, 255, 255, 0.14)";
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
        } else {
          if (m0.type === "external") {
            drawRichLinkCard(ctx, boxX, boxY, boxW, boxH, radius, m0, isLight);
          } else if (isVid) {
            drawMediaFallback(ctx, boxX, boxY, boxW, boxH, radius, currentLang === "en" ? "Video attached" : "Vídeo anexado", isLight);
          } else {
            drawMediaFallback(ctx, boxX, boxY, boxW, boxH, radius, currentLang === "en" ? "Image" : "Imagem", isLight);
          }
        }
      } else if (count === 2) {
        const wEach = (boxW - gap) / 2;
        for (let i = 0; i < 2; i++) {
          const x = boxX + i * (wEach + gap);
          if (loadedImgs[i]) {
            drawRoundedImage(ctx, loadedImgs[i], x, boxY, wEach, boxH, radius, "cover", isLight);
          } else {
            drawMediaFallback(ctx, x, boxY, wEach, boxH, radius, "🖼️ Imagem", isLight);
          }
        }
      } else if (count === 3) {
        const wLeft = (boxW - gap) * 0.58;
        const wRight = boxW - gap - wLeft;
        const hEach = (boxH - gap) / 2;
        if (loadedImgs[0]) {
          drawRoundedImage(ctx, loadedImgs[0], boxX, boxY, wLeft, boxH, radius, "cover", isLight);
        } else {
          drawMediaFallback(ctx, boxX, boxY, wLeft, boxH, radius, "🖼️ Imagem", isLight);
        }
        if (loadedImgs[1]) {
          drawRoundedImage(ctx, loadedImgs[1], boxX + wLeft + gap, boxY, wRight, hEach, radius, "cover", isLight);
        } else {
          drawMediaFallback(ctx, boxX + wLeft + gap, boxY, wRight, hEach, radius, "🖼️ Imagem", isLight);
        }
        if (loadedImgs[2]) {
          drawRoundedImage(ctx, loadedImgs[2], boxX + wLeft + gap, boxY + hEach + gap, wRight, hEach, radius, "cover", isLight);
        } else {
          drawMediaFallback(ctx, boxX + wLeft + gap, boxY + hEach + gap, wRight, hEach, radius, "🖼️ Imagem", isLight);
        }
      } else if (count >= 4) {
        const wEach = (boxW - gap) / 2;
        const hEach = (boxH - gap) / 2;
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 2; c++) {
            const idx = r * 2 + c;
            const x = boxX + c * (wEach + gap);
            const y = boxY + r * (hEach + gap);
            if (loadedImgs[idx]) {
              drawRoundedImage(ctx, loadedImgs[idx], x, y, wEach, hEach, radius, "cover", isLight);
            } else {
              drawMediaFallback(ctx, x, y, wEach, hEach, radius, "🖼️ Imagem", isLight);
            }
            if (idx === 3 && mediaList.length > 4) {
              ctx.save();
              ctx.beginPath();
              ctx.roundRect(x, y, wEach, hEach, radius);
              ctx.fillStyle = "rgba(0,0,0,0.65)";
              ctx.fill();
              ctx.fillStyle = "#ffffff";
              ctx.font = "bold 32px " + FONT_SANS;
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(`+${mediaList.length - 3}`, x + wEach / 2, y + hEach / 2);
              ctx.restore();
            }
          }
        }
      }
    }

    function extractCleanCardText(item, stripRe = false) {
      if (!item) return "";
      let txt = "";
      if (item.html) {
        const tmp = document.createElement("div");
        tmp.innerHTML = item.html.replace(/<br\s*\/?>/gi, "\n");
        if (item.cw && tmp.firstElementChild && tmp.firstElementChild.tagName === "STRONG") {
          tmp.firstElementChild.remove();
        }
        txt = tmp.textContent || "";
      } else {
        txt = item.text || "";
      }
      if (stripRe || item.quote) {
        txt = txt.replace(/^\s*RE:\s*(?:https?:\/\/)?\S+(?:\s*\n+\s*|\s+)?/i, "");
        txt = txt.replace(/(?:\s*\n+\s*|\s+)RE:\s*(?:https?:\/\/)?\S+\s*$/i, "");
      }
      return txt
        .split(/\r?\n/)
        .map(ln => ln.replace(/[ \t]+/g, " ").trim())
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    }

    function getValidCardMedia(item) {
      return (item && Array.isArray(item.media) ? item.media : []).filter(m => {
        if (!m) return false;
        if (m.type === "external") return Boolean(m.thumb || m.url);
        return Boolean(m.url || m.thumb);
      });
    }

    function extractCrossPostExternalUrl(it) {
      if (!it) return "";
      const isPostOrProfileUrl = (u) => {
        if (!u) return false;
        const cleanU = u.replace(/\/+$/, "");
        if (it.url && cleanU === it.url.replace(/\/+$/, "")) return true;
        if (it.quote && it.quote.url && cleanU === it.quote.url.replace(/\/+$/, "")) return true;
        if (/\/(?:@[^/?#]+|profile\/[^/?#]+)\/?$/i.test(cleanU)) return true;
        return false;
      };
      for (const m of (it.media || [])) {
        if (m && m.type === "external" && m.url && !isPostOrProfileUrl(m.url)) return m.url;
      }
      if (it.quote) {
        for (const m of (it.quote.media || [])) {
          if (m && m.type === "external" && m.url && !isPostOrProfileUrl(m.url)) return m.url;
        }
      }
      for (const htmlStr of [it.html, it.quote && it.quote.html]) {
        if (!htmlStr) continue;
        const tmp = document.createElement("div");
        tmp.innerHTML = htmlStr;
        for (const a of tmp.querySelectorAll("a[href]")) {
          const href = (a.getAttribute("href") || "").trim();
          if (!/^https?:\/\//i.test(href)) continue;
          const cls = a.className || "";
          const txt = (a.textContent || "").trim();
          if (cls.includes("mention") || cls.includes("hashtag") || cls.includes("u-url")) continue;
          if (txt.startsWith("@") || txt.startsWith("#")) continue;
          if (/\/(?:tags|hashtag)\//i.test(href)) continue;
          if (isPostOrProfileUrl(href)) continue;
          return href;
        }
      }
      return "";
    }

    async function preloadCardMediaImgs(mediaList) {
      if (!mediaList || !mediaList.length) return [];
      return Promise.all(
        mediaList.slice(0, 4).map(m => loadImgSafe(getCardMediaImgSrc(m)))
      );
    }

    function truncateCanvasText(ctx, text, maxW) {
      const s = String(text || "");
      if (!s || maxW <= 0) return "";
      if (ctx.measureText(s).width <= maxW) return s;
      let lo = 0, hi = s.length;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (ctx.measureText(s.slice(0, mid) + "…").width <= maxW) lo = mid;
        else hi = mid - 1;
      }
      return lo > 0 ? s.slice(0, lo).trimEnd() + "…" : "…";
    }

    function measureQuotedCard(ctx, quote, w, qImgs = null) {
      const pad = 22;
      const innerW = w - pad * 2;
      const qTxt = extractCleanCardText(quote, true);
      ctx.font = "24px " + FONT_SANS;
      const qLines = qTxt ? getCanvasWrappedLines(ctx, qTxt, innerW, 12) : [];
      const textH = qLines.length > 0 ? (qLines.length * 34 + 6) : 0;
      const headH = 38;
      const qMediaList = getValidCardMedia(quote);
      let qMediaH = 0;
      if (qMediaList.length) {
        if (qMediaList.length === 1 && qMediaList[0].type === "external") {
          qMediaH = (qImgs && qImgs[0]) ? 290 : 155;
        } else if (qMediaList.length === 1 && qImgs && qImgs[0]) {
          const img0 = qImgs[0];
          const nw = img0.naturalWidth || img0.width || 1;
          const nh = img0.naturalHeight || img0.height || 1;
          const ratio = nw / nh;
          if (ratio >= 1.6) {
            qMediaH = Math.min(440, Math.max(240, Math.round(innerW / ratio)));
          } else if (ratio >= 1.15) {
            qMediaH = Math.min(520, Math.round(innerW / ratio));
          } else if (ratio >= 0.85) {
            qMediaH = Math.min(640, Math.round(innerW / ratio));
          } else {
            qMediaH = Math.min(820, Math.max(420, Math.round(innerW / Math.max(0.75, ratio))));
          }
        } else {
          qMediaH = 340;
        }
      }
      const quoteH = pad * 2 + headH + 10 + textH + (qMediaH > 0 ? 12 + qMediaH : 0);
      return { pad, innerW, headH, qLines, textH, qMediaList, qMediaH, quoteH };
    }

    async function drawQuotedCard(ctx, quote, x, y, w, r = 16, preloadedQuoteImgs = null, isLight = false) {
      if (!quote) return 0;
      const qMediaRaw = getValidCardMedia(quote);
      const qImgs = preloadedQuoteImgs || (qMediaRaw.length ? await preloadCardMediaImgs(qMediaRaw) : []);
      const { pad, innerW, headH, qLines, textH, qMediaList, qMediaH, quoteH } = measureQuotedCard(ctx, quote, w, qImgs);

      // Fundo e contorno do cartão citado
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, quoteH, r);
      ctx.fillStyle = isLight ? "#F3F5FC" : "rgba(10, 16, 36, 0.72)";
      ctx.fill();
      ctx.strokeStyle = isLight ? "rgba(17, 24, 39, 0.12)" : "rgba(77, 178, 255, 0.28)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Avatar circular do autor citado
      const qAvR = 17;
      const qAvX = x + pad;
      const qAvY = y + pad;
      const qAvImg = await loadImgSafe(quote.avatar);
      if (qAvImg) {
        try {
          ctx.save();
          ctx.beginPath();
          ctx.arc(qAvX + qAvR, qAvY + qAvR, qAvR, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(qAvImg, qAvX, qAvY, qAvR * 2, qAvR * 2);
          ctx.restore();
        } catch (_) {
          ctx.beginPath();
          ctx.arc(qAvX + qAvR, qAvY + qAvR, qAvR, 0, Math.PI * 2);
          ctx.fillStyle = isLight ? "rgba(10, 120, 214, 0.22)" : "rgba(77, 178, 255, 0.4)";
          ctx.fill();
        }
      } else {
        ctx.beginPath();
        ctx.arc(qAvX + qAvR, qAvY + qAvR, qAvR, 0, Math.PI * 2);
        ctx.fillStyle = isLight ? "rgba(10, 120, 214, 0.22)" : "rgba(77, 178, 255, 0.4)";
        ctx.fill();
      }

      // Nome e handle do autor citado (truncados antes da seta ↗)
      const qTextLeft = qAvX + qAvR * 2 + 12;
      const qArrowSpace = 30;
      const qHeaderMaxW = Math.max(80, (x + w - pad - qArrowSpace) - qTextLeft);
      const qRawName = quote.name || quote.handle || "Autor";
      ctx.fillStyle = isLight ? "#111827" : "#EEF0FF";
      ctx.font = "bold 24px " + FONT_SANS;
      const qNameMaxW = quote.handle ? Math.min(qHeaderMaxW, Math.max(120, qHeaderMaxW * 0.56)) : qHeaderMaxW;
      const qDispName = truncateCanvasText(ctx, qRawName, qNameMaxW);
      ctx.fillText(qDispName, qTextLeft, qAvY + 24);

      const nameW = ctx.measureText(qDispName).width;
      if (quote.handle) {
        const handleLeft = qTextLeft + nameW + 10;
        const handleMaxW = (x + w - pad - qArrowSpace) - handleLeft;
        if (handleMaxW > 30) {
          ctx.fillStyle = isLight ? "#4B5563" : "#8E96C8";
          ctx.font = "18px " + FONT_SANS;
          const qDate = quote.time ? fullDateStr(quote.time) : "";
          const handleStr = quote.handle + (qDate ? " · " + qDate : "");
          ctx.fillText(truncateCanvasText(ctx, handleStr, handleMaxW), handleLeft, qAvY + 24);
        }
      }

      // Indicador de link / citação
      ctx.fillStyle = isLight ? "#0768BD" : "#4DB2FF";
      ctx.font = "bold 20px " + FONT_SANS;
      ctx.textAlign = "right";
      ctx.fillText("↗", x + w - pad, qAvY + 24);
      ctx.textAlign = "start";

      // Texto da publicação citada
      ctx.fillStyle = isLight ? "#1F2937" : "#DDE2FF";
      ctx.font = "24px " + FONT_SANS;
      let lineY = qAvY + qAvR * 2 + 28;
      for (const line of qLines) {
        if (line) ctx.fillText(line, x + pad, lineY);
        lineY += 34;
      }

      // Media ou cartão de ligação dentro da citação
      if (qMediaList.length && qMediaH > 0) {
        const qMediaY = y + pad + headH + 10 + textH + 4;
        await drawMediaGrid(ctx, qMediaList, x + pad, qMediaY, innerW, qMediaH, qImgs, isLight);
      }

      ctx.restore();
      return quoteH;
    }

    async function renderCrossCanvas(it, theme = "cosmic") {
      const canvas = $("crossCanvas");
      const ctx = canvas.getContext("2d");
      const W = 1080;

      // 1. Processa e mede o texto da publicação principal
      const postTxt = extractCleanCardText(it, Boolean(it.quote));

      const cardX = 44;
      const cardW = W - cardX * 2; // 992px
      const pad = 40;
      const availW = cardW - pad * 2; // 912px

      const postFontSize = 38;
      const textLineH = 54;
      ctx.font = postFontSize + "px " + FONT_SANS;
      const postLines = postTxt ? getCanvasWrappedLines(ctx, postTxt, availW, 14) : [];
      const textH = postLines.length > 0 ? (postLines.length * textLineH) : 0;

      // 2. Processa e mede o post citado (incluindo cartão de ligação / media interna)
      let quoteH = 0;
      let qImgs = [];
      if (it.quote) {
        const qMediaList = getValidCardMedia(it.quote);
        if (qMediaList.length) {
          qImgs = await preloadCardMediaImgs(qMediaList);
        }
        quoteH = measureQuotedCard(ctx, it.quote, availW, qImgs).quoteH;
      }

      // 3. Processa e mede anexos de media (se existirem)
      const mediaList = getValidCardMedia(it);
      const hasMedia = mediaList.length > 0;
      let mediaH = 0;
      let preloadedImgs = null;
      if (hasMedia) {
        // Pré-carrega as imagens para calcularmos a altura ideal proporcional sem cortes
        preloadedImgs = await preloadCardMediaImgs(mediaList);

        if (mediaList.length === 1 && mediaList[0].type === "external") {
          mediaH = mediaList[0].thumb ? 400 : 170;
        } else if (mediaList.length === 1 && preloadedImgs[0]) {
          const img0 = preloadedImgs[0];
          const nw = img0.naturalWidth || img0.width || 1;
          const nh = img0.naturalHeight || img0.height || 1;
          const ratio = nw / nh;

          if (ratio >= 1.6) {
            // Paisagem panorâmica (ex: 16:9)
            mediaH = Math.min(520, Math.max(300, Math.round(availW / ratio)));
          } else if (ratio >= 1.15) {
            // Paisagem clássica (ex: 4:3, 3:2)
            mediaH = Math.min(580, Math.round(availW / ratio));
          } else if (ratio >= 0.85) {
            // Quase quadrado (1:1)
            mediaH = 620;
          } else {
            // Retrato / Cartaz vertical (ex: 4:5, 2:3, 9:16) — teto maior para manter boa leitura sem cortar
            mediaH = Math.min(1050, Math.max(560, Math.round(availW / Math.max(0.72, ratio))));
          }
        } else if (mediaList.length === 1 && isCardVideoMedia(mediaList[0]) && !preloadedImgs[0]) {
          mediaH = 120;
        } else {
          mediaH = 430;
        }
      }

      // 4. Altura dinâmica do cartão ajustada ao conteúdo real (sem espaço vazio nem métricas congeladas)
      const cardPadTop = 36;
      const headerH = 74; // Avatar (72px) + margem
      const dividerH = postLines.length > 0 ? 26 : 42;
      const cardPadBottom = 38;

      let innerH = textH;
      if (quoteH > 0) innerH += (innerH > 0 ? 22 : 0) + quoteH;
      if (mediaH > 0) innerH += (innerH > 0 ? 22 : 0) + mediaH;
      if (innerH === 0) innerH = 60;

      const cardH = cardPadTop + headerH + dividerH + innerH + cardPadBottom;
      const cardY = 40;
      const footerH = 44;
      // Limites proporcionais: abraça posts curtos (~380px) até cartazes verticais e citações (1850px)
      const H = Math.max(380, Math.min(1850, cardY + cardH + 16 + footerH + 18));

      canvas.width = W;
      canvas.height = H;

      const isLight = theme === "light";

      // 5. Fundo com gradiente temático
      let grad;
      if (theme === "night") {
        grad = ctx.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, "#080C18");
        grad.addColorStop(1, "#121936");
      } else if (theme === "aurora") {
        grad = ctx.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, "#0B1020");
        grad.addColorStop(0.5, "#0A3D66");
        grad.addColorStop(1, "#1C1448");
      } else if (theme === "gold") {
        grad = ctx.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, "#191228");
        grad.addColorStop(0.6, "#3D2B0F");
        grad.addColorStop(1, "#0B1020");
      } else if (theme === "emerald") {
        grad = ctx.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, "#071A19");
        grad.addColorStop(0.55, "#0E4F46");
        grad.addColorStop(1, "#08121E");
      } else if (theme === "sunset") {
        grad = ctx.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, "#24112E");
        grad.addColorStop(0.55, "#7C2D4E");
        grad.addColorStop(1, "#181028");
      } else if (theme === "crimson") {
        grad = ctx.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, "#1B0D16");
        grad.addColorStop(0.55, "#5E1D2E");
        grad.addColorStop(1, "#0F0B19");
      } else if (isLight) {
        grad = ctx.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, "#E2E8F5");
        grad.addColorStop(1, "#D5DDF0");
      } else {
        // cosmic (padrão MastoSky)
        grad = ctx.createRadialGradient(W * 0.75, H * 0.25, 60, W * 0.5, H * 0.5, W * 0.9);
        grad.addColorStop(0, "#2F1E72");
        grad.addColorStop(0.45, "#151B47");
        grad.addColorStop(1, "#080C1A");
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // 6. Céu estrelado no fundo (apenas em temas escuros)
      if (!isLight) {
        const starCoords = [
          [85, 24, 2.2, "rgba(77,178,255,0.75)"],
          [195, 18, 2.8, "rgba(255,214,107,0.85)"],
          [340, 32, 1.4, "rgba(255,255,255,0.65)"],
          [520, 16, 2.0, "rgba(195,175,255,0.7)"],
          [690, 28, 1.6, "rgba(77,178,255,0.8)"],
          [850, 20, 3.2, "rgba(255,214,107,0.9)"],
          [980, 30, 1.8, "rgba(255,255,255,0.7)"],
          [1040, 22, 2.2, "rgba(77,178,255,0.65)"],
          [20, 110, 1.8, "rgba(255,214,107,0.7)"],
          [28, 230, 1.5, "rgba(77,178,255,0.6)"],
          [16, 350, 2.6, "rgba(255,255,255,0.75)"],
          [26, 480, 1.4, "rgba(195,175,255,0.6)"],
          [18, 620, 2.2, "rgba(77,178,255,0.7)"],
          [28, 760, 1.8, "rgba(255,214,107,0.65)"],
          [16, 910, 2.5, "rgba(255,255,255,0.8)"],
          [26, 1060, 1.6, "rgba(77,178,255,0.7)"],
          [20, 1200, 2.0, "rgba(255,214,107,0.6)"],
          [1058, 120, 2.2, "rgba(77,178,255,0.75)"],
          [1050, 250, 1.6, "rgba(255,214,107,0.65)"],
          [1062, 380, 3.0, "rgba(255,255,255,0.85)"],
          [1052, 510, 1.5, "rgba(195,175,255,0.6)"],
          [1060, 650, 2.4, "rgba(77,178,255,0.7)"],
          [1048, 790, 1.7, "rgba(255,214,107,0.6)"],
          [1058, 930, 2.5, "rgba(255,255,255,0.8)"],
          [1050, 1070, 1.8, "rgba(77,178,255,0.7)"],
          [1060, 1210, 2.2, "rgba(255,214,107,0.65)"],
          [22, H - 24, 2.2, "rgba(77,178,255,0.65)"],
          [1058, H - 24, 2.0, "rgba(255,214,107,0.75)"]
        ];
        for (const [sx, sy, sr, sc] of starCoords) {
          if (sy > H - 5) continue;
          if (sy >= H - 56 && sx >= cardX - 10 && sx <= cardX + cardW + 10) continue;
          ctx.beginPath();
          ctx.arc(sx, sy, sr, 0, Math.PI * 2);
          ctx.fillStyle = sc;
          ctx.fill();

          // Brilho delicado em cruz (+) nas estrelas principais
          if (sr >= 2.6) {
            ctx.save();
            ctx.strokeStyle = sc;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(sx - sr * 2.2, sy);
            ctx.lineTo(sx + sr * 2.2, sy);
            ctx.moveTo(sx, sy - sr * 2.2);
            ctx.lineTo(sx, sy + sr * 2.2);
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // 7. Cartão central proporcional
      const radius = 26;
      const actualCardH = H - cardY - 16 - footerH - 18;

      // Sombra suave do cartão
      ctx.save();
      ctx.shadowColor = isLight ? "rgba(30,41,82,0.14)" : "rgba(0,0,0,0.55)";
      ctx.shadowBlur = isLight ? 28 : 36;
      ctx.shadowOffsetY = isLight ? 12 : 16;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, actualCardH, radius);
      ctx.fillStyle = isLight ? "#FFFFFF" : "#121936";
      ctx.fill();
      ctx.restore();

      // Borda subtil do cartão
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, actualCardH, radius);
      ctx.strokeStyle = isLight ? "rgba(15,23,42,0.12)" : "rgba(255,255,255,0.14)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // 8. Cabeçalho do post dentro do cartão (Avatar, Nome, Handle + data absoluta, Badge)
      const avX = cardX + pad;
      const avY = cardY + cardPadTop;
      const avR = 36;

      const avImg = await loadImgSafe(it.avatar);
      if (avImg) {
        try {
          ctx.save();
          ctx.beginPath();
          ctx.arc(avX + avR, avY + avR, avR, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(avImg, avX, avY, avR * 2, avR * 2);
          ctx.restore();
        } catch (_) {
          ctx.beginPath();
          ctx.arc(avX + avR, avY + avR, avR, 0, Math.PI * 2);
          ctx.fillStyle = it.network === "bluesky" ? "#0A78D6" : "#5B4BDB";
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 30px " + FONT_SANS;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText((it.name || "U")[0].toUpperCase(), avX + avR, avY + avR);
        }
      } else {
        ctx.beginPath();
        ctx.arc(avX + avR, avY + avR, avR, 0, Math.PI * 2);
        ctx.fillStyle = it.network === "bluesky" ? "#0A78D6" : "#5B4BDB";
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 30px " + FONT_SANS;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText((it.name || "U")[0].toUpperCase(), avX + avR, avY + avR);
      }
      ctx.textAlign = "start";
      ctx.textBaseline = "alphabetic";

      // Distintivo da rede de origem (alinhado à direita)
      const badgeW = 114;
      const badgeH = 36;
      const badgeNetX = cardX + cardW - pad - badgeW;
      const badgeNetY = avY + 18;
      if (isLight) {
        ctx.fillStyle = it.network === "bluesky" ? "rgba(10,120,214,0.12)" : "rgba(91,75,219,0.12)";
      } else {
        ctx.fillStyle = it.network === "bluesky" ? "rgba(14,130,230,0.28)" : "rgba(107,108,255,0.32)";
      }
      ctx.beginPath();
      ctx.roundRect(badgeNetX, badgeNetY, badgeW, badgeH, 10);
      ctx.fill();
      if (isLight) {
        ctx.fillStyle = it.network === "bluesky" ? "#0662B2" : "#4538B8";
      } else {
        ctx.fillStyle = it.network === "bluesky" ? "#6BC0FF" : "#C7CBFF";
      }
      ctx.font = "bold 16px " + FONT_SANS;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(it.network === "bluesky" ? "Bluesky" : "Mastodon", badgeNetX + badgeW / 2, badgeNetY + badgeH / 2);
      ctx.textAlign = "start";
      ctx.textBaseline = "alphabetic";

      // Nome e handle + data absoluta (sem repetir a rede já visível no badge)
      const textLeft = avX + avR * 2 + 20;
      const headerMaxW = Math.max(120, badgeNetX - 20 - textLeft);
      ctx.fillStyle = isLight ? "#111827" : "#EEF0FF";
      ctx.font = "bold 32px " + FONT_SANS;
      ctx.fillText(truncateCanvasText(ctx, it.name || it.handle, headerMaxW), textLeft, avY + 31);

      ctx.fillStyle = isLight ? "#4B5563" : "#9AA0D6";
      ctx.font = "20px " + FONT_SANS;
      const absDate = it.time ? fullDateStr(it.time) : "";
      const subHeaderStr = it.handle + (absDate ? " · " + absDate : "");
      ctx.fillText(truncateCanvasText(ctx, subHeaderStr, headerMaxW), textLeft, avY + 62);

      // 9. Linha divisória
      const dividerY = avY + avR * 2 + 20;
      ctx.strokeStyle = isLight ? "rgba(17,24,39,0.08)" : "rgba(255,255,255,0.08)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cardX + pad, dividerY);
      ctx.lineTo(cardX + cardW - pad, dividerY);
      ctx.stroke();

      // 10. Conteúdo (Texto, Quote e/ou Media)
      let curY = dividerY + (postLines.length > 0 ? 42 : 24);
      const contentLeft = cardX + pad;

      if (postLines.length > 0) {
        ctx.fillStyle = isLight ? "#111827" : "#FFFFFF";
        ctx.font = postFontSize + "px " + FONT_SANS;
        for (const line of postLines) {
          if (line) ctx.fillText(line, contentLeft, curY);
          curY += textLineH;
        }
        curY += 10;
      }

      // Renderiza o post citado (se existir)
      if (it.quote) {
        const renderedQuoteH = await drawQuotedCard(ctx, it.quote, contentLeft, curY, availW, 16, qImgs, isLight);
        curY += renderedQuoteH + 22;
      }

      // Renderiza a grelha de media (se existir)
      if (hasMedia) {
        await drawMediaGrid(ctx, mediaList, contentLeft, curY, availW, mediaH, preloadedImgs, isLight);
      }

      // 11. Rodapé com a marca MastoSky à direita (canto inferior esquerdo livre para o badge ALT)
      const logoImg = await loadImgSafe(isLight ? "/brand/logo-lockup-light.svg?v=3" : "/brand/logo-lockup-dark.svg?v=3");
      const logoW = 146;
      const logoH = 33;
      const logoX = cardX + cardW - logoW;
      const logoY = H - 16 - logoH;
      const logoCenterY = logoY + logoH / 2;

      ctx.fillStyle = isLight ? "#374151" : "rgba(238, 240, 255, 0.78)";
      ctx.font = "15px " + FONT_SANS;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(t("cross_post.branding_tagline"), logoX - 14, logoCenterY);
      ctx.textAlign = "start";
      ctx.textBaseline = "alphabetic";

      if (logoImg) {
        ctx.drawImage(logoImg, logoX, logoY, logoW, logoH);
      } else {
        ctx.fillStyle = isLight ? "#D97706" : "#FFD66B";
        ctx.beginPath();
        const starX = logoX + 12;
        const starY = logoCenterY;
        ctx.moveTo(starX, starY - 9);
        ctx.lineTo(starX + 3, starY - 3);
        ctx.lineTo(starX + 9, starY);
        ctx.lineTo(starX + 3, starY + 3);
        ctx.lineTo(starX, starY + 9);
        ctx.lineTo(starX - 3, starY + 3);
        ctx.lineTo(starX - 9, starY);
        ctx.lineTo(starX - 3, starY - 3);
        ctx.closePath();
        ctx.fill();

        ctx.textBaseline = "middle";
        ctx.fillStyle = isLight ? "#111827" : "#EEF0FF";
        ctx.font = "bold 22px " + FONT_SANS;
        ctx.fillText("Masto", starX + 18, logoCenterY);
        const mw = ctx.measureText("Masto").width;
        ctx.fillStyle = isLight ? "#0768BD" : "#4DB2FF";
        ctx.fillText("Sky", starX + 18 + mw, logoCenterY);
        ctx.textBaseline = "alphabetic";
      }

      let dataUrl = "";
      try {
        dataUrl = canvas.toDataURL("image/jpeg", 0.95);
      } catch (e) {
        console.error("Canvas toDataURL falhou:", e);
      }
      $("crossImgPreview").src = dataUrl;
      return dataUrl;
    }

