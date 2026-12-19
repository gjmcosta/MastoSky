/* MastoSky Direct API — cliente autónomo (Bluesky AT Protocol + Mastodon REST API).
 *
 * Permite ao MastoSky correr sem app.py (ex.: app iOS/Android com Capacitor).
 * Mantém-se inativo em modo "server" (Desktop/CasaOS/Web).
 *
 * Cobertura desta fase (MVP Auth + Leitura + Estado Local):
 *   - /api/status, /api/auth/bluesky/login, /api/auth/disconnect
 *   - /api/timeline, /api/explore, /api/notifications
 *   - /api/profile, /api/profile/feed, /api/user_profile, /api/user_feed
 *   - /api/thread, /api/user_data
 */
const MastoSkyDirectApi = (function (global) {
  "use strict";

  const CREDS_KEY = "mastosky_direct_creds_v1";
  const USER_DATA_KEY = "mastosky_direct_user_data_v1";
  const PENDING_OAUTH_KEY = "mastosky_direct_masto_oauth_v1";
  const MASTO_REDIRECT_URI = "mastosky://oauth/mastodon";
  const BSKY_PUBLIC_API = "https://public.api.bsky.app";
  const BSKY_DEFAULT_PDS = "https://bsky.social";

  let _storageAdapter = null;

  function setStorageAdapter(adapter) {
    _storageAdapter = adapter || null;
  }

  function _readLocal(key, fallback) {
    try {
      const raw = global.localStorage ? global.localStorage.getItem(key) : null;
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function _writeLocal(key, val) {
    try {
      if (global.localStorage) global.localStorage.setItem(key, JSON.stringify(val));
    } catch (_) { }
  }

  async function _loadCreds() {
    if (_storageAdapter && typeof _storageAdapter.get === "function") {
      try {
        const raw = await _storageAdapter.get(CREDS_KEY);
        if (raw) return typeof raw === "string" ? JSON.parse(raw) : raw;
      } catch (_) { }
    }
    return _readLocal(CREDS_KEY, { bluesky: null, mastodon: null });
  }

  async function _saveCreds(creds) {
    _writeLocal(CREDS_KEY, creds);
    if (_storageAdapter && typeof _storageAdapter.set === "function") {
      try { await _storageAdapter.set(CREDS_KEY, JSON.stringify(creds)); } catch (_) { }
    }
  }

  function sanitizeMastoInstance(raw) {
    if (!raw || typeof raw !== "string") return "";
    let s = raw.trim().replace(/\/+$/, "");
    if (!/^https?:\/\//i.test(s)) s = "https://" + s;
    try {
      const u = new URL(s);
      return u.protocol + "//" + u.host;
    } catch (_) {
      return "";
    }
  }

  function decodeDid(raw) {
    if (!raw || typeof raw !== "string") return "";
    let s = raw.trim();
    for (let i = 0; i < 2; i++) {
      try {
        const next = decodeURIComponent(s);
        if (next === s) break;
        s = next;
      } catch (_) {
        break;
      }
    }
    return s;
  }

  function parseQuery(path) {
    const idx = path.indexOf("?");
    if (idx === -1) return { pathname: path, params: new URLSearchParams() };
    return {
      pathname: path.slice(0, idx),
      params: new URLSearchParams(path.slice(idx + 1))
    };
  }

  function stripHtml(html) {
    if (!html || typeof html !== "string") return "";
    const withNewlines = html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>\s*<p[^>]*>/gi, "\n\n");
    const div = document.createElement("div");
    div.innerHTML = withNewlines;
    return (div.textContent || div.innerText || "").trim();
  }

  function sortItems(items) {
    return (items || []).slice().sort((a, b) => {
      const ta = Date.parse((a && a.created_at) || "") || 0;
      const tb = Date.parse((b && b.created_at) || "") || 0;
      return tb - ta;
    });
  }

  function bskyWebUrl(uri, handle) {
    if (!uri || !uri.startsWith("at://")) return "";
    const parts = uri.replace("at://", "").split("/");
    if (parts.length < 3) return "";
    const actor = handle || parts[0];
    return "https://bsky.app/profile/" + encodeURIComponent(actor) + "/post/" + encodeURIComponent(parts[2]);
  }

  function bskyExtractMedia(embed) {
    const out = [];
    if (!embed || typeof embed !== "object") return out;
    const t = embed.$type || "";
    if (t.includes("images")) {
      const imgs = embed.images || [];
      for (let i = 0; i < imgs.length; i++) {
        const im = imgs[i];
        out.push({
          type: "image",
          url: im.fullsize || im.thumb || "",
          thumb: im.thumb || im.fullsize || "",
          alt: im.alt || ""
        });
      }
    } else if (t.includes("video")) {
      out.push({
        type: "video",
        url: embed.playlist || "",
        thumb: embed.thumbnail || "",
        alt: embed.alt || "",
        cid: embed.cid || ""
      });
    } else if (t.includes("recordWithMedia") && embed.media) {
      return bskyExtractMedia(embed.media);
    }
    return out;
  }

  function bskyExtractCard(embed) {
    if (!embed || typeof embed !== "object") return null;
    const t = embed.$type || "";
    const ext = t.includes("external") ? embed.external : (t.includes("recordWithMedia") && embed.media && embed.media.external ? embed.media.external : null);
    if (!ext || !ext.uri) return null;
    return {
      url: ext.uri,
      title: ext.title || "",
      description: ext.description || "",
      image: ext.thumb || ""
    };
  }

  function bskyExtractQuote(embed) {
    if (!embed || typeof embed !== "object") return null;
    const rec = embed.record && embed.record.record ? embed.record.record : (embed.record || null);
    if (!rec || !rec.uri || !rec.author) return null;
    const val = rec.value || {};
    return {
      network: "bluesky",
      uri: rec.uri,
      id: rec.uri,
      url: bskyWebUrl(rec.uri, rec.author.handle),
      author: rec.author.displayName || rec.author.handle || "",
      handle: rec.author.handle ? "@" + rec.author.handle : "",
      avatar: rec.author.avatar || "",
      text: val.text || "",
      created_at: val.createdAt || rec.indexedAt || "",
      media: bskyExtractMedia(rec.embeds && rec.embeds[0] ? rec.embeds[0] : null)
    };
  }

  function normBskyPost(feedItem) {
    const post = (feedItem && feedItem.post) ? feedItem.post : feedItem;
    if (!post || !post.uri) return null;
    const author = post.author || {};
    const record = post.record || {};
    const viewer = post.viewer || {};
    const reason = feedItem && feedItem.reason ? feedItem.reason : null;
    const isRepost = !!(reason && reason.$type && reason.$type.includes("reasonRepost"));
    const repostBy = isRepost && reason.by ? (reason.by.displayName || reason.by.handle || "") : "";

    return {
      network: "bluesky",
      id: post.uri,
      uri: post.uri,
      cid: post.cid || "",
      url: bskyWebUrl(post.uri, author.handle),
      author: author.displayName || author.handle || "",
      handle: author.handle ? "@" + author.handle : "",
      did: author.did || "",
      avatar: author.avatar || "",
      text: record.text || "",
      created_at: record.createdAt || post.indexedAt || "",
      likes: post.likeCount || 0,
      reposts: post.repostCount || 0,
      replies: post.replyCount || 0,
      liked: !!viewer.like,
      reposted: !!viewer.repost,
      like_uri: viewer.like || "",
      repost_uri: viewer.repost || "",
      repost_by: repostBy,
      media: bskyExtractMedia(post.embed),
      card: bskyExtractCard(post.embed),
      quote: bskyExtractQuote(post.embed),
      cw: ""
    };
  }

  function normBskyProfile(p) {
    if (!p) return null;
    return {
      network: "bluesky",
      id: p.did || "",
      did: p.did || "",
      handle: p.handle ? "@" + p.handle : "",
      raw_handle: p.handle || "",
      display_name: p.displayName || p.handle || "",
      avatar: p.avatar || "",
      banner: p.banner || "",
      bio: p.description || "",
      followers: p.followersCount || 0,
      following: p.followsCount || 0,
      posts: p.postsCount || 0,
      url: p.handle ? "https://bsky.app/profile/" + encodeURIComponent(p.handle) : "",
      is_following: !!(p.viewer && p.viewer.following),
      follow_uri: (p.viewer && p.viewer.following) || ""
    };
  }

  function normBskyNotif(n) {
    const author = n.author || {};
    const rec = n.record || {};
    const reason = n.reason || "";
    let kind = reason;
    if (reason === "reply" || reason === "mention" || reason === "quote") kind = reason;
    else if (reason === "like") kind = "like";
    else if (reason === "repost") kind = "repost";
    else if (reason === "follow") kind = "follow";
    return {
      network: "bluesky",
      id: n.uri || (reason + ":" + (n.indexedAt || "")),
      reason: kind,
      read: !!n.isRead,
      created_at: n.indexedAt || rec.createdAt || "",
      author: author.displayName || author.handle || "",
      handle: author.handle ? "@" + author.handle : "",
      did: author.did || "",
      avatar: author.avatar || "",
      text: rec.text || "",
      uri: n.uri || "",
      target_uri: n.reasonSubject || n.uri || "",
      url: bskyWebUrl(n.reasonSubject || n.uri, author.handle)
    };
  }

  function normMastoMedia(status) {
    const atts = (status && status.media_attachments) || [];
    const out = [];
    for (let i = 0; i < atts.length; i++) {
      const a = atts[i];
      out.push({
        type: (a.type === "video" || a.type === "gifv") ? "video" : "image",
        url: a.url || a.preview_url || "",
        thumb: a.preview_url || a.url || "",
        alt: a.description || ""
      });
    }
    return out;
  }

  function normMastoPoll(poll) {
    if (!poll || !poll.id) return null;
    return {
      id: poll.id,
      expired: !!poll.expired,
      multiple: !!poll.multiple,
      voted: !!poll.voted,
      own_votes: poll.own_votes || [],
      votes_count: poll.votes_count || 0,
      expires_at: poll.expires_at || "",
      options: (poll.options || []).map(o => ({ title: o.title || "", votes_count: o.votes_count || 0 }))
    };
  }

  function normMastoPost(s) {
    if (!s || !s.id) return null;
    const isReblog = !!s.reblog;
    const core = isReblog ? s.reblog : s;
    const acct = core.account || {};
    const booster = isReblog && s.account ? (s.account.display_name || s.account.acct || "") : "";
    const card = core.card && core.card.url ? {
      url: core.card.url,
      title: core.card.title || "",
      description: core.card.description || "",
      image: core.card.image || ""
    } : null;

    return {
      network: "mastodon",
      id: core.id,
      uri: core.uri || core.url || core.id,
      url: core.url || "",
      author: acct.display_name || acct.username || acct.acct || "",
      handle: acct.acct ? "@" + acct.acct : "",
      account_id: acct.id || "",
      avatar: acct.avatar || "",
      text: stripHtml(core.content || ""),
      html: core.content || "",
      created_at: core.created_at || s.created_at || "",
      likes: core.favourites_count || 0,
      reposts: core.reblogs_count || 0,
      replies: core.replies_count || 0,
      liked: !!core.favourited,
      reposted: !!core.reblogged,
      repost_by: booster,
      media: normMastoMedia(core),
      card: card,
      poll: normMastoPoll(core.poll),
      cw: core.spoiler_text || ""
    };
  }

  function normMastoProfile(a, rel) {
    if (!a) return null;
    return {
      network: "mastodon",
      id: a.id || "",
      account_id: a.id || "",
      handle: a.acct ? "@" + a.acct : "",
      raw_handle: a.acct || "",
      display_name: a.display_name || a.username || a.acct || "",
      avatar: a.avatar || "",
      banner: a.header || "",
      bio: stripHtml(a.note || ""),
      followers: a.followers_count || 0,
      following: a.following_count || 0,
      posts: a.statuses_count || 0,
      url: a.url || "",
      is_following: !!(rel && rel.following)
    };
  }

  function normMastoNotif(n) {
    const a = n.account || {};
    const status = n.status ? normMastoPost(n.status) : null;
    let kind = n.type || "";
    if (kind === "favourite") kind = "like";
    if (kind === "reblog") kind = "repost";
    if (kind === "mention" && status && status.text) kind = "reply";
    return {
      network: "mastodon",
      id: n.id,
      reason: kind,
      read: false,
      created_at: n.created_at || "",
      author: a.display_name || a.username || a.acct || "",
      handle: a.acct ? "@" + a.acct : "",
      account_id: a.id || "",
      avatar: a.avatar || "",
      text: status ? status.text : "",
      uri: status ? status.uri : "",
      target_uri: status ? status.id : "",
      url: status ? status.url : (a.url || ""),
      post: status
    };
  }

  async function bskyFetch(creds, xrpcPath, params, opts) {
    const bsky = creds.bluesky;
    const base = (opts && opts.publicApi) ? BSKY_PUBLIC_API : ((bsky && bsky.pdsUrl) || BSKY_DEFAULT_PDS);
    const qs = params ? ("?" + new URLSearchParams(params).toString()) : "";
    const headers = {};
    if (bsky && bsky.accessJwt && !(opts && opts.noAuth)) {
      headers.Authorization = "Bearer " + bsky.accessJwt;
    }
    if (opts && opts.body) {
      headers["Content-Type"] = "application/json";
    }
    const res = await fetch(base + "/xrpc/" + xrpcPath + qs, {
      method: (opts && opts.method) || "GET",
      headers,
      body: (opts && opts.body) ? JSON.stringify(opts.body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && data && data.error === "ExpiredToken" && bsky && bsky.refreshJwt && !(opts && opts._retried)) {
      const refRes = await fetch(base + "/xrpc/com.atproto.server.refreshSession", {
        method: "POST",
        headers: { Authorization: "Bearer " + bsky.refreshJwt }
      });
      if (refRes.ok) {
        const refData = await refRes.json();
        bsky.accessJwt = refData.accessJwt;
        bsky.refreshJwt = refData.refreshJwt;
        creds.bluesky = bsky;
        await _saveCreds(creds);
        return bskyFetch(creds, xrpcPath, params, Object.assign({}, opts, { _retried: true }));
      }
    }
    if (!res.ok) {
      throw new Error((data && (data.message || data.error)) || ("Bluesky HTTP " + res.status));
    }
    return data;
  }

  async function mastoFetch(creds, apiPath, params, opts) {
    const masto = creds.mastodon;
    if (!masto || !masto.instance || !masto.token) {
      throw new Error("Conta Mastodon não configurada.");
    }
    const qs = params ? ("?" + new URLSearchParams(params).toString()) : "";
    const headers = { Authorization: "Bearer " + masto.token };
    if (opts && opts.body) headers["Content-Type"] = "application/json";
    const res = await fetch(masto.instance + apiPath + qs, {
      method: (opts && opts.method) || "GET",
      headers,
      body: (opts && opts.body) ? JSON.stringify(opts.body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data && data.error) || ("Mastodon HTTP " + res.status));
    }
    return { data, headers: res.headers };
  }

  function parseMastoNextCursor(linkHeader) {
    if (!linkHeader) return null;
    const m = linkHeader.match(/<[^>]*[?&]max_id=([^&>]+)[^>]*>;\s*rel="next"/i);
    return m ? decodeURIComponent(m[1]) : null;
  }

  async function handleStatus(creds) {
    const nets = [];
    if (creds.bluesky && creds.bluesky.accessJwt) nets.push("bluesky");
    if (creds.mastodon && creds.mastodon.token) nets.push("mastodon");
    return {
      configured: nets.length > 0,
      networks: nets,
      mode: "direct",
      bluesky: {
        configured: nets.indexOf("bluesky") !== -1,
        handle: (creds.bluesky && creds.bluesky.handle) || "",
        auto_app_password: !!(creds.bluesky && creds.bluesky.auto_app_password)
      },
      mastodon: {
        configured: nets.indexOf("mastodon") !== -1,
        instance: (creds.mastodon && creds.mastodon.instance) || "",
        handle: (creds.mastodon && creds.mastodon.handle) || ""
      },
      ai: { provider: "none", lang: "pt-pt", auto: false, has_gemini_key: false, has_openai_key: false }
    };
  }

  async function handleBskyLogin(creds, body) {
    const identifier = ((body && (body.handle || body.identifier)) || "").trim().replace(/^@/, "");
    const password = (body && body.password) || "";
    const authFactorToken = ((body && body.auth_factor_token) || "").trim();
    if (!identifier || !password) return { error: "Preenche o handle/e-mail e a palavra-passe." };

    const payload = { identifier, password };
    if (authFactorToken) payload.authFactorToken = authFactorToken;
    const res = await fetch(BSKY_DEFAULT_PDS + "/xrpc/com.atproto.server.createSession", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const session = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (session && session.error === "AuthFactorTokenRequired") {
        return { error: session.message || "Código de verificação em 2 passos necessário.", need_2fa: true };
      }
      return { error: (session && (session.message || session.error)) || "Falha no login Bluesky." };
    }
    let pdsUrl = BSKY_DEFAULT_PDS;
    if (session.didDoc && Array.isArray(session.didDoc.service)) {
      const pdsSvc = session.didDoc.service.find(s => s.id === "#atproto_pds" && s.serviceEndpoint);
      if (pdsSvc) pdsUrl = pdsSvc.serviceEndpoint.replace(/\/+$/, "");
    }
    creds.bluesky = {
      handle: session.handle || identifier,
      did: session.did || "",
      accessJwt: session.accessJwt,
      refreshJwt: session.refreshJwt,
      pdsUrl,
      auto_app_password: false
    };
    await _saveCreds(creds);
    return { ok: true, handle: creds.bluesky.handle, did: creds.bluesky.did };
  }

  async function handleDisconnect(creds, body) {
    const net = body && body.network;
    if (net === "bluesky") creds.bluesky = null;
    else if (net === "mastodon") creds.mastodon = null;
    else { creds.bluesky = null; creds.mastodon = null; }
    await _saveCreds(creds);
    return { ok: true };
  }

  function _makeOAuthState() {
    if (global.crypto && typeof global.crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      global.crypto.getRandomValues(bytes);
      return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
    }
    return String(Date.now()) + "_" + Math.random().toString(36).slice(2);
  }

  async function handleMastoOAuthStart(body) {
    const instance = sanitizeMastoInstance((body && body.instance) || "");
    if (!instance) return { ok: false, error: "URL de instância Mastodon inválido." };
    const redirectUri = ((body && body.redirect_uri) || MASTO_REDIRECT_URI).trim();
    const scopes = "read write follow push";

    const regRes = await fetch(instance + "/api/v1/apps", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_name: "MastoSky",
        redirect_uris: redirectUri,
        scopes,
        website: "https://github.com/gjmcosta/MastoSky"
      })
    });
    const appData = await regRes.json().catch(() => ({}));
    if (!regRes.ok || !appData.client_id || !appData.client_secret) {
      return { ok: false, error: (appData && appData.error) || "Não foi possível registar a app na instância Mastodon." };
    }

    const state = _makeOAuthState();
    _writeLocal(PENDING_OAUTH_KEY, {
      instance,
      client_id: appData.client_id,
      client_secret: appData.client_secret,
      redirect_uri: redirectUri,
      scopes,
      state,
      ts: Date.now()
    });

    const qs = new URLSearchParams({
      client_id: appData.client_id,
      scope: scopes,
      redirect_uri: redirectUri,
      response_type: "code",
      state
    });
    return {
      ok: true,
      authorize_url: instance + "/oauth/authorize?" + qs.toString(),
      redirect_uri: redirectUri,
      state
    };
  }

  async function handleMastoOAuthCallback(callbackUrlOrBody) {
    const pending = _readLocal(PENDING_OAUTH_KEY, null);
    if (!pending || !pending.instance || !pending.client_id) {
      return { ok: false, error: "Nenhum pedido de autorização Mastodon pendente." };
    }

    let code = "";
    let state = "";
    let err = "";
    if (typeof callbackUrlOrBody === "string") {
      try {
        const u = new URL(callbackUrlOrBody);
        code = u.searchParams.get("code") || "";
        state = u.searchParams.get("state") || "";
        err = u.searchParams.get("error_description") || u.searchParams.get("error") || "";
      } catch (_) {
        return { ok: false, error: "URL de retorno OAuth inválido." };
      }
    } else if (callbackUrlOrBody && typeof callbackUrlOrBody === "object") {
      code = (callbackUrlOrBody.code || "").trim();
      state = (callbackUrlOrBody.state || "").trim();
      err = (callbackUrlOrBody.error_description || callbackUrlOrBody.error || "").trim();
    }

    if (err) {
      _writeLocal(PENDING_OAUTH_KEY, null);
      return { ok: false, error: err };
    }
    if (!code) return { ok: false, error: "Código de autorização em falta." };
    if (pending.state && state && pending.state !== state) {
      _writeLocal(PENDING_OAUTH_KEY, null);
      return { ok: false, error: "Estado OAuth inválido (possível mismatch)." };
    }

    const tokRes = await fetch(pending.instance + "/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: pending.client_id,
        client_secret: pending.client_secret,
        redirect_uri: pending.redirect_uri,
        grant_type: "authorization_code",
        code,
        scope: pending.scopes || "read write follow push"
      })
    });
    const tokData = await tokRes.json().catch(() => ({}));
    if (!tokRes.ok || !tokData.access_token) {
      return { ok: false, error: (tokData && (tokData.error_description || tokData.error)) || "Falha ao obter token Mastodon." };
    }

    const verifyRes = await fetch(pending.instance + "/api/v1/accounts/verify_credentials", {
      headers: { Authorization: "Bearer " + tokData.access_token }
    });
    const acct = await verifyRes.json().catch(() => ({}));
    if (!verifyRes.ok || !acct.id) {
      return { ok: false, error: "Token obtido, mas falhou a verificação da conta Mastodon." };
    }

    const creds = await _loadCreds();
    creds.mastodon = {
      instance: pending.instance,
      token: tokData.access_token,
      accountId: acct.id,
      handle: acct.acct || acct.username || ""
    };
    await _saveCreds(creds);
    _writeLocal(PENDING_OAUTH_KEY, null);
    return {
      ok: true,
      instance: creds.mastodon.instance,
      handle: creds.mastodon.handle,
      accountId: creds.mastodon.accountId
    };
  }

  async function handleSetup(creds, body) {
    const out = { ok: true, errors: {} };
    if (body && body.bluesky && typeof body.bluesky === "object") {
      const h = (body.bluesky.handle || "").trim().replace(/^@/, "");
      const p = (body.bluesky.app_password || body.bluesky.password || "").trim();
      if (h && p) {
        const res = await handleBskyLogin(creds, { handle: h, password: p });
        if (res.error) out.errors.bluesky = res.error;
      } else if (!h && !p) {
        creds.bluesky = null;
      }
    }
    if (body && body.mastodon && typeof body.mastodon === "object") {
      const inst = sanitizeMastoInstance(body.mastodon.instance || "");
      const tok = (body.mastodon.token || "").trim();
      if (inst && tok) {
        try {
          const vr = await fetch(inst + "/api/v1/accounts/verify_credentials", {
            headers: { Authorization: "Bearer " + tok }
          });
          const acct = await vr.json().catch(() => ({}));
          if (!vr.ok || !acct.id) {
            out.errors.mastodon = (acct && acct.error) || "Token Mastodon inválido.";
          } else {
            creds.mastodon = {
              instance: inst,
              token: tok,
              accountId: acct.id,
              handle: acct.acct || acct.username || ""
            };
          }
        } catch (e) {
          out.errors.mastodon = e.message || "Falha ao validar conta Mastodon.";
        }
      } else if (!inst && !tok) {
        creds.mastodon = null;
      }
    }
    await _saveCreds(creds);
    out.ok = Object.keys(out.errors).length === 0;
    return out;
  }

  async function handleFeed(creds, what, params) {
    const targetNet = params.get("network") || "";
    const active = [];
    if (creds.bluesky && creds.bluesky.accessJwt && (!targetNet || targetNet === "bluesky")) active.push("bluesky");
    if (creds.mastodon && creds.mastodon.token && (!targetNet || targetNet === "mastodon")) active.push("mastodon");

    const perNet = {};
    const errors = {};
    const cursors = {};

    await Promise.all(active.map(async net => {
      try {
        const cur = params.get("cursor_" + net) || "";
        if (net === "bluesky") {
          const qp = { limit: "30" };
          if (cur) qp.cursor = cur;
          if (what === "timeline") {
            const d = await bskyFetch(creds, "app.bsky.feed.getTimeline", qp);
            perNet.bluesky = (d.feed || []).map(normBskyPost).filter(Boolean);
            if (d.cursor) cursors.bluesky = d.cursor;
          } else if (what === "explore") {
            qp.feed = "at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot";
            const d = await bskyFetch(creds, "app.bsky.feed.getFeed", qp);
            perNet.bluesky = (d.feed || []).map(normBskyPost).filter(Boolean);
            if (d.cursor) cursors.bluesky = d.cursor;
          } else if (what === "notifications") {
            const d = await bskyFetch(creds, "app.bsky.notification.listNotifications", qp);
            perNet.bluesky = (d.notifications || []).map(normBskyNotif).filter(Boolean);
            if (d.cursor) cursors.bluesky = d.cursor;
          } else if (what === "author_feed") {
            qp.actor = creds.bluesky.did || creds.bluesky.handle;
            const d = await bskyFetch(creds, "app.bsky.feed.getAuthorFeed", qp);
            perNet.bluesky = (d.feed || []).map(normBskyPost).filter(Boolean);
            if (d.cursor) cursors.bluesky = d.cursor;
          }
        } else if (net === "mastodon") {
          const qp = { limit: "30" };
          if (cur) qp.max_id = cur;
          if (what === "timeline") {
            const r = await mastoFetch(creds, "/api/v1/timelines/home", qp);
            perNet.mastodon = (r.data || []).map(normMastoPost).filter(Boolean);
            const nxt = parseMastoNextCursor(r.headers.get("Link"));
            if (nxt) cursors.mastodon = nxt;
          } else if (what === "explore") {
            const r = await mastoFetch(creds, "/api/v1/trends/statuses", { limit: "20" });
            perNet.mastodon = (r.data || []).map(normMastoPost).filter(Boolean);
          } else if (what === "notifications") {
            const r = await mastoFetch(creds, "/api/v1/notifications", qp);
            perNet.mastodon = (r.data || []).map(normMastoNotif).filter(Boolean);
            const nxt = parseMastoNextCursor(r.headers.get("Link"));
            if (nxt) cursors.mastodon = nxt;
          } else if (what === "author_feed") {
            const id = creds.mastodon.accountId;
            if (!id) throw new Error("ID da conta Mastodon em falta.");
            const r = await mastoFetch(creds, "/api/v1/accounts/" + encodeURIComponent(id) + "/statuses", qp);
            perNet.mastodon = (r.data || []).map(normMastoPost).filter(Boolean);
            const nxt = parseMastoNextCursor(r.headers.get("Link"));
            if (nxt) cursors.mastodon = nxt;
          }
        }
      } catch (err) {
        perNet[net] = [];
        errors[net] = (err && err.message) ? err.message : String(err);
      }
    }));

    let items = [];
    if (what === "explore") {
      const lists = Object.keys(perNet).map(k => perNet[k]);
      let idx = 0;
      while (lists.some(l => idx < l.length)) {
        for (let i = 0; i < lists.length; i++) {
          if (idx < lists[i].length) items.push(lists[i][idx]);
        }
        idx++;
      }
    } else {
      Object.keys(perNet).forEach(k => { items = items.concat(perNet[k]); });
      items = sortItems(items);
    }

    const networks = [];
    if (creds.bluesky && creds.bluesky.accessJwt) networks.push("bluesky");
    if (creds.mastodon && creds.mastodon.token) networks.push("mastodon");
    return { items, errors, networks, cursors };
  }

  async function handleProfile(creds) {
    const profiles = {};
    const errors = {};
    const networks = [];
    if (creds.bluesky && creds.bluesky.accessJwt) {
      networks.push("bluesky");
      try {
        const d = await bskyFetch(creds, "app.bsky.actor.getProfile", { actor: creds.bluesky.did || creds.bluesky.handle });
        profiles.bluesky = normBskyProfile(d);
      } catch (e) { errors.bluesky = e.message; }
    }
    if (creds.mastodon && creds.mastodon.token) {
      networks.push("mastodon");
      try {
        const r = await mastoFetch(creds, "/api/v1/accounts/verify_credentials");
        creds.mastodon.accountId = r.data.id;
        creds.mastodon.handle = r.data.acct;
        await _saveCreds(creds);
        profiles.mastodon = normMastoProfile(r.data, null);
      } catch (e) { errors.mastodon = e.message; }
    }
    return { profiles, errors, networks };
  }

  async function handleUserProfile(creds, params) {
    const net = params.get("network") || "";
    const actor = decodeDid(params.get("actor") || "");
    if (!actor) return { error: "Autor em falta." };
    if (net === "bluesky") {
      const d = await bskyFetch(creds, "app.bsky.actor.getProfile", { actor: actor.replace(/^@/, "") });
      return { profile: normBskyProfile(d) };
    }
    if (net === "mastodon") {
      const r = await mastoFetch(creds, "/api/v1/accounts/lookup", { acct: actor.replace(/^@/, "") });
      let rel = null;
      try {
        const rr = await mastoFetch(creds, "/api/v1/accounts/relationships", { "id[]": r.data.id });
        if (Array.isArray(rr.data) && rr.data[0]) rel = rr.data[0];
      } catch (_) { }
      return { profile: normMastoProfile(r.data, rel) };
    }
    return { error: "Rede inválida." };
  }

  async function handleUserFeed(creds, params) {
    const net = params.get("network") || "";
    const actor = decodeDid(params.get("actor") || "");
    const cursor = params.get("cursor") || "";
    if (!actor) return { error: "Autor em falta." };
    if (net === "bluesky") {
      const qp = { actor: actor.replace(/^@/, ""), limit: "30" };
      if (cursor) qp.cursor = cursor;
      const d = await bskyFetch(creds, "app.bsky.feed.getAuthorFeed", qp);
      return { items: (d.feed || []).map(normBskyPost).filter(Boolean), cursor: d.cursor || null };
    }
    if (net === "mastodon") {
      const qp = { limit: "30" };
      if (cursor) qp.max_id = cursor;
      const r = await mastoFetch(creds, "/api/v1/accounts/" + encodeURIComponent(actor) + "/statuses", qp);
      return { items: (r.data || []).map(normMastoPost).filter(Boolean), cursor: parseMastoNextCursor(r.headers.get("Link")) };
    }
    return { error: "Rede inválida." };
  }

  async function handleThread(creds, body) {
    const net = body && body.network;
    const rawRef = body && (body.ref || body.uri || body.id || "");
    const ref = (rawRef && typeof rawRef === "object") ? (rawRef.uri || rawRef.id || "") : rawRef;
    if (!net || !ref) return { error: "Referência de conversa inválida." };
    if (net === "bluesky") {
      const d = await bskyFetch(creds, "app.bsky.feed.getPostThread", { uri: ref, depth: "6", parentHeight: "6" });
      const node = d.thread || {};
      const parents = [];
      let p = node.parent;
      while (p && p.post) {
        const np = normBskyPost({ post: p.post });
        if (np) parents.unshift(np);
        p = p.parent;
      }
      const post = node.post ? normBskyPost({ post: node.post }) : null;
      const replies = [];
      const stack = (node.replies || []).slice();
      while (stack.length) {
        const cur = stack.shift();
        if (cur && cur.post) {
          const nr = normBskyPost({ post: cur.post });
          if (nr) replies.push(nr);
          if (Array.isArray(cur.replies)) {
            for (let i = 0; i < cur.replies.length; i++) stack.push(cur.replies[i]);
          }
        }
      }
      return { post, parents, replies };
    }
    if (net === "mastodon") {
      const sr = await mastoFetch(creds, "/api/v1/statuses/" + encodeURIComponent(ref));
      const cr = await mastoFetch(creds, "/api/v1/statuses/" + encodeURIComponent(ref) + "/context");
      return {
        post: normMastoPost(sr.data),
        parents: ((cr.data && cr.data.ancestors) || []).map(normMastoPost).filter(Boolean),
        replies: ((cr.data && cr.data.descendants) || []).map(normMastoPost).filter(Boolean)
      };
    }
    return { error: "Rede inválida." };
  }

  function bskyParseRkey(uri) {
    if (!uri || typeof uri !== "string") return "";
    const parts = uri.split("/");
    return parts.length ? parts[parts.length - 1] : "";
  }

  function dataUriToBlobLocal(dataUri) {
    if (!dataUri || typeof dataUri !== "string") return null;
    const m = dataUri.match(/^data:([^;]+);base64,(.+)$/);
    if (!m) return null;
    const mime = m[1];
    const bin = atob(m[2]);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  async function bskyChatFetch(creds, xrpcPath, params, opts) {
    const bsky = creds.bluesky;
    if (!bsky || !bsky.accessJwt) throw new Error("Conta Bluesky não configurada.");
    const base = bsky.pdsUrl || BSKY_DEFAULT_PDS;
    const qs = params ? ("?" + new URLSearchParams(params).toString()) : "";
    const headers = {
      Authorization: "Bearer " + bsky.accessJwt,
      "Atproto-Proxy": "did:web:api.bsky.chat#bsky_chat"
    };
    if (opts && opts.body) headers["Content-Type"] = "application/json";
    const res = await fetch(base + "/xrpc/" + xrpcPath + qs, {
      method: (opts && opts.method) || "GET",
      headers,
      body: (opts && opts.body) ? JSON.stringify(opts.body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data && (data.message || data.error)) || ("Bluesky Chat HTTP " + res.status));
    }
    return data;
  }

  async function handleAction(creds, body) {
    const net = body && body.network;
    const action = body && body.action;
    const ref = (body && body.ref) || {};
    if (!net || !action) return { ok: false, error: "Parâmetros de ação em falta." };

    if (net === "bluesky") {
      const did = creds.bluesky && creds.bluesky.did;
      if (!did) return { ok: false, error: "Conta Bluesky não configurada." };
      if (action === "like" || action === "boost") {
        const col = action === "like" ? "app.bsky.feed.like" : "app.bsky.feed.repost";
        let cid = ref.cid || "";
        const uri = ref.uri || "";
        if (!cid && uri) {
          const gp = await bskyFetch(creds, "app.bsky.feed.getPosts", { uris: uri });
          if (gp.posts && gp.posts[0]) cid = gp.posts[0].cid || "";
        }
        if (!uri || !cid) return { ok: false, error: "Referência de post Bluesky incompleta." };
        const res = await bskyFetch(creds, "com.atproto.repo.createRecord", null, {
          method: "POST",
          body: {
            repo: did,
            collection: col,
            record: { $type: col, subject: { uri, cid }, createdAt: new Date().toISOString() }
          }
        });
        return { ok: true, uri: res.uri || "" };
      }
      if (action === "unlike" || action === "unboost" || action === "delete") {
        const col = action === "unlike" ? "app.bsky.feed.like" : (action === "unboost" ? "app.bsky.feed.repost" : "app.bsky.feed.post");
        const targetUri = action === "unlike" ? (ref.like_uri || ref.uri) : (action === "unboost" ? (ref.repost_uri || ref.uri) : ref.uri);
        const rkey = bskyParseRkey(targetUri);
        if (!rkey) return { ok: false, error: "Referência de registo em falta." };
        await bskyFetch(creds, "com.atproto.repo.deleteRecord", null, {
          method: "POST",
          body: { repo: did, collection: col, rkey }
        });
        return { ok: true };
      }
      return { ok: false, error: "Ação desconhecida: " + action };
    }

    if (net === "mastodon") {
      const sid = ref.id || "";
      if (!sid) return { ok: false, error: "ID Mastodon em falta." };
      if (action === "delete") {
        await mastoFetch(creds, "/api/v1/statuses/" + encodeURIComponent(sid), null, { method: "DELETE" });
        return { ok: true };
      }
      const map = {
        like: "favourite",
        unlike: "unfavourite",
        boost: "reblog",
        unboost: "unreblog"
      };
      if (!map[action]) return { ok: false, error: "Ação desconhecida: " + action };
      await mastoFetch(creds, "/api/v1/statuses/" + encodeURIComponent(sid) + "/" + map[action], null, { method: "POST" });
      return { ok: true };
    }
    return { ok: false, error: "Rede inválida." };
  }

  async function handleFollow(creds, body) {
    const net = body && body.network;
    const action = body && body.action;
    const actor = decodeDid((body && body.actor) || "");
    const followUri = (body && body.follow_uri) || "";
    if (!net || !actor || (action !== "follow" && action !== "unfollow")) {
      return { error: "Parâmetros inválidos para seguir/deixar de seguir." };
    }
    if (net === "bluesky") {
      const did = creds.bluesky && creds.bluesky.did;
      if (!did) return { error: "Conta Bluesky não configurada." };
      if (action === "follow") {
        let subjectDid = actor;
        if (!subjectDid.startsWith("did:")) {
          const prof = await bskyFetch(creds, "app.bsky.actor.getProfile", { actor: subjectDid.replace(/^@/, "") });
          subjectDid = prof.did || subjectDid;
        }
        const res = await bskyFetch(creds, "com.atproto.repo.createRecord", null, {
          method: "POST",
          body: {
            repo: did,
            collection: "app.bsky.graph.follow",
            record: { $type: "app.bsky.graph.follow", subject: subjectDid, createdAt: new Date().toISOString() }
          }
        });
        return { ok: true, following: true, follow_uri: res.uri || "" };
      }
      let uriToDel = followUri;
      if (!uriToDel) {
        const prof = await bskyFetch(creds, "app.bsky.actor.getProfile", { actor: actor.replace(/^@/, "") });
        uriToDel = (prof.viewer && prof.viewer.following) || "";
      }
      const rkey = bskyParseRkey(uriToDel);
      if (!rkey) return { error: "Registo de follow não encontrado." };
      await bskyFetch(creds, "com.atproto.repo.deleteRecord", null, {
        method: "POST",
        body: { repo: did, collection: "app.bsky.graph.follow", rkey }
      });
      return { ok: true, following: false };
    }
    if (net === "mastodon") {
      const ep = "/api/v1/accounts/" + encodeURIComponent(actor) + "/" + action;
      await mastoFetch(creds, ep, null, { method: "POST" });
      return { ok: true, following: action === "follow" };
    }
    return { error: "Rede inválida." };
  }

  async function handlePollVote(creds, body) {
    const pollId = body && body.poll_id;
    const choices = (body && body.choices) || [];
    if (!pollId || !choices.length) return { ok: false, error: "Sondagem ou opção inválida." };
    const res = await mastoFetch(creds, "/api/v1/polls/" + encodeURIComponent(pollId) + "/votes", null, {
      method: "POST",
      body: { choices }
    });
    return { ok: true, poll: normMastoPoll(res.data) };
  }

  async function bskyUploadImage(creds, imgObj) {
    const blob = dataUriToBlobLocal(imgObj && (imgObj.data || imgObj.url));
    if (!blob) return null;
    const bsky = creds.bluesky;
    const base = bsky.pdsUrl || BSKY_DEFAULT_PDS;
    const res = await fetch(base + "/xrpc/com.atproto.repo.uploadBlob", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + bsky.accessJwt,
        "Content-Type": blob.type || "image/jpeg"
      },
      body: blob
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.blob) throw new Error((data && data.message) || "Falha no upload de imagem Bluesky.");
    return { image: data.blob, alt: (imgObj && imgObj.alt) || "" };
  }

  async function mastoUploadImage(creds, imgObj) {
    const blob = dataUriToBlobLocal(imgObj && (imgObj.data || imgObj.url));
    if (!blob) return null;
    const masto = creds.mastodon;
    const fd = new FormData();
    fd.append("file", blob, "image." + ((blob.type || "image/jpeg").split("/")[1] || "jpg"));
    if (imgObj && imgObj.alt) fd.append("description", imgObj.alt);
    const res = await fetch(masto.instance + "/api/v2/media", {
      method: "POST",
      headers: { Authorization: "Bearer " + masto.token },
      body: fd
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.id) throw new Error((data && data.error) || "Falha no upload de imagem Mastodon.");
    return data.id;
  }

  async function handlePost(creds, body) {
    const text = ((body && body.text) || "").trim();
    const targets = (body && Array.isArray(body.targets) && body.targets.length)
      ? body.targets
      : (body && body.network ? [body.network] : []);
    const images = (body && Array.isArray(body.images)) ? body.images : [];
    const cw = (body && body.cw) || "";
    const visibility = (body && body.visibility) || "public";
    const replyTo = (body && body.reply_to) || null;
    const quote = (body && body.quote) || null;
    const poll = (body && body.poll) || null;

    if (!text && !images.length) return { error: "O texto ou imagem é obrigatório." };
    const results = {};
    const errors = {};

    await Promise.all(targets.map(async net => {
      try {
        if (net === "bluesky") {
          const rec = {
            $type: "app.bsky.feed.post",
            text,
            createdAt: new Date().toISOString()
          };
          if (replyTo && replyTo.uri && replyTo.cid) {
            rec.reply = {
              root: replyTo.root || { uri: replyTo.uri, cid: replyTo.cid },
              parent: { uri: replyTo.uri, cid: replyTo.cid }
            };
          }
          if (images.length) {
            const uploaded = [];
            for (let i = 0; i < Math.min(images.length, 4); i++) {
              const up = await bskyUploadImage(creds, images[i]);
              if (up) uploaded.push(up);
            }
            if (uploaded.length) {
              rec.embed = { $type: "app.bsky.embed.images", images: uploaded };
            }
          } else if (quote && quote.uri && quote.cid) {
            rec.embed = { $type: "app.bsky.embed.record", record: { uri: quote.uri, cid: quote.cid } };
          }
          const res = await bskyFetch(creds, "com.atproto.repo.createRecord", null, {
            method: "POST",
            body: { repo: creds.bluesky.did, collection: "app.bsky.feed.post", record: rec }
          });
          results.bluesky = { ok: true, uri: res.uri, cid: res.cid };
        } else if (net === "mastodon") {
          const payload = { status: text, visibility };
          if (cw) payload.spoiler_text = cw;
          if (replyTo && replyTo.id) payload.in_reply_to_id = replyTo.id;
          if (images.length) {
            const ids = [];
            for (let i = 0; i < Math.min(images.length, 4); i++) {
              const mid = await mastoUploadImage(creds, images[i]);
              if (mid) ids.push(mid);
            }
            if (ids.length) payload.media_ids = ids;
          } else if (poll && Array.isArray(poll.options) && poll.options.length >= 2) {
            payload.poll = {
              options: poll.options,
              expires_in: poll.expires_in || 86400,
              multiple: !!poll.multiple
            };
          }
          const res = await mastoFetch(creds, "/api/v1/statuses", null, { method: "POST", body: payload });
          results.mastodon = { ok: true, id: res.data.id, url: res.data.url };
        }
      } catch (e) {
        errors[net] = e.message;
      }
    }));

    return { ok: Object.keys(results).length > 0, results, errors };
  }

  async function handleSearch(creds, params) {
    const q = (params.get("q") || "").trim();
    if (!q) return { posts: [], actors: [], hashtags: [], errors: {} };
    const type = (params.get("type") || "all").toLowerCase();
    const targetNet = params.get("network") || "";
    const limit = String(Math.max(1, Math.min(parseInt(params.get("limit") || "25", 10) || 25, 50)));

    let posts = [];
    let actors = [];
    let hashtags = [];
    const errors = {};
    const jobs = [];

    if (creds.bluesky && creds.bluesky.accessJwt && (!targetNet || targetNet === "bluesky")) {
      jobs.push((async () => {
        try {
          if (type === "all" || type === "posts" || type === "hashtags") {
            const d = await bskyFetch(creds, "app.bsky.feed.searchPosts", { q, limit });
            posts = posts.concat((d.posts || []).map(p => normBskyPost({ post: p })).filter(Boolean));
          }
          if (type === "all" || type === "actors") {
            const d = await bskyFetch(creds, "app.bsky.actor.searchActors", { q, limit });
            actors = actors.concat((d.actors || []).map(normBskyProfile).filter(Boolean));
          }
        } catch (e) { errors.bluesky = e.message; }
      })());
    }

    if (creds.mastodon && creds.mastodon.token && (!targetNet || targetNet === "mastodon")) {
      jobs.push((async () => {
        try {
          const qp = { q, limit, resolve: "true" };
          if (type === "posts") qp.type = "statuses";
          else if (type === "actors") qp.type = "accounts";
          else if (type === "hashtags") qp.type = "hashtags";
          const r = await mastoFetch(creds, "/api/v2/search", qp);
          const d = r.data || {};
          if (Array.isArray(d.statuses)) posts = posts.concat(d.statuses.map(normMastoPost).filter(Boolean));
          if (Array.isArray(d.accounts)) actors = actors.concat(d.accounts.map(a => normMastoProfile(a, null)).filter(Boolean));
          if (Array.isArray(d.hashtags)) {
            hashtags = hashtags.concat(d.hashtags.map(h => ({ network: "mastodon", name: h.name, url: h.url || "" })));
          }
        } catch (e) { errors.mastodon = e.message; }
      })());
    }

    await Promise.all(jobs);
    return { posts: sortItems(posts), actors, hashtags, errors };
  }

  async function handleLists(creds, params) {
    const targetNet = params.get("network") || "";
    const items = [];
    const errors = {};
    const networks = [];
    if (creds.bluesky && creds.bluesky.accessJwt) {
      networks.push("bluesky");
      if (!targetNet || targetNet === "bluesky") {
        try {
          const d = await bskyFetch(creds, "app.bsky.feed.getSuggestedFeeds", { limit: "25" });
          (d.feeds || []).forEach(f => items.push({
            network: "bluesky",
            id: f.uri,
            title: f.displayName || f.uri,
            description: f.description || "",
            avatar: f.avatar || ""
          }));
        } catch (e) { errors.bluesky = e.message; }
      }
    }
    if (creds.mastodon && creds.mastodon.token) {
      networks.push("mastodon");
      if (!targetNet || targetNet === "mastodon") {
        try {
          const r = await mastoFetch(creds, "/api/v1/lists");
          (r.data || []).forEach(l => items.push({
            network: "mastodon",
            id: l.id,
            title: l.title || l.id,
            description: ""
          }));
        } catch (e) { errors.mastodon = e.message; }
      }
    }
    return { items, errors, networks };
  }

  async function handleListFeed(creds, params) {
    const net = params.get("network") || "";
    const id = params.get("id") || "";
    const cursor = params.get("cursor") || "";
    if (!net || !id) return { error: "Parâmetros inválidos." };
    if (net === "bluesky") {
      const qp = { feed: id, limit: "30" };
      if (cursor) qp.cursor = cursor;
      const d = await bskyFetch(creds, "app.bsky.feed.getFeed", qp);
      return { items: (d.feed || []).map(normBskyPost).filter(Boolean), cursor: d.cursor || null, network: net, id };
    }
    if (net === "mastodon") {
      const qp = { limit: "30" };
      if (cursor) qp.max_id = cursor;
      const r = await mastoFetch(creds, "/api/v1/timelines/list/" + encodeURIComponent(id), qp);
      return { items: (r.data || []).map(normMastoPost).filter(Boolean), cursor: parseMastoNextCursor(r.headers.get("Link")), network: net, id };
    }
    return { error: "Rede inválida." };
  }

  async function handleConversations(creds, params) {
    const targetNet = params.get("network") || "";
    let convos = [];
    const errors = {};
    const networks = [];
    const jobs = [];

    if (creds.bluesky && creds.bluesky.accessJwt) {
      networks.push("bluesky");
      if (!targetNet || targetNet === "bluesky") {
        jobs.push((async () => {
          try {
            const d = await bskyChatFetch(creds, "chat.bsky.convo.listConvos", { limit: "30" });
            const myDid = creds.bluesky.did;
            (d.convos || []).forEach(c => {
              const peer = (c.members || []).find(m => m.did !== myDid) || (c.members && c.members[0]) || {};
              const last = c.lastMessage || {};
              convos.push({
                network: "bluesky",
                id: c.id,
                peer_name: peer.displayName || peer.handle || "",
                peer_handle: peer.handle ? "@" + peer.handle : "",
                peer_id: peer.did || "",
                peer_avatar: peer.avatar || "",
                last_text: last.text || "",
                last_time: last.sentAt || "",
                unread: (c.unreadCount || 0) > 0
              });
            });
          } catch (e) { errors.bluesky = e.message; }
        })());
      }
    }

    if (creds.mastodon && creds.mastodon.token) {
      networks.push("mastodon");
      if (!targetNet || targetNet === "mastodon") {
        jobs.push((async () => {
          try {
            const r = await mastoFetch(creds, "/api/v1/conversations", { limit: "30" });
            (r.data || []).forEach(c => {
              const peer = (c.accounts && c.accounts[0]) || {};
              const last = c.last_status || {};
              convos.push({
                network: "mastodon",
                id: last.id || c.id,
                convo_id: c.id,
                peer_name: peer.display_name || peer.username || peer.acct || "",
                peer_handle: peer.acct ? "@" + peer.acct : "",
                peer_id: peer.id || "",
                peer_avatar: peer.avatar || "",
                last_text: stripHtml(last.content || ""),
                last_time: last.created_at || "",
                unread: !!c.unread
              });
            });
          } catch (e) { errors.mastodon = e.message; }
        })());
      }
    }

    await Promise.all(jobs);
    convos.sort((a, b) => (Date.parse(b.last_time || "") || 0) - (Date.parse(a.last_time || "") || 0));
    return {
      conversations: convos,
      total_unread: convos.filter(c => c.unread).length,
      errors,
      networks
    };
  }

  async function handleConversation(creds, params) {
    const net = params.get("network") || "";
    const id = params.get("id") || "";
    if (!net || !id) return { error: "Parâmetros inválidos." };
    if (net === "bluesky") {
      const d = await bskyChatFetch(creds, "chat.bsky.convo.getMessages", { convoId: id, limit: "50" });
      const myDid = creds.bluesky.did;
      const msgs = (d.messages || []).slice().reverse().map(m => ({
        id: m.id,
        text: m.text || "",
        sent_at: m.sentAt || "",
        from_me: !!(m.sender && m.sender.did === myDid),
        sender_did: (m.sender && m.sender.did) || ""
      }));
      return { messages: msgs, network: net, convo_id: id };
    }
    if (net === "mastodon") {
      const sr = await mastoFetch(creds, "/api/v1/statuses/" + encodeURIComponent(id));
      const cr = await mastoFetch(creds, "/api/v1/statuses/" + encodeURIComponent(id) + "/context");
      const all = []
        .concat((cr.data && cr.data.ancestors) || [])
        .concat([sr.data])
        .concat((cr.data && cr.data.descendants) || []);
      const myId = creds.mastodon.accountId || "";
      const msgs = all.map(s => ({
        id: s.id,
        text: stripHtml(s.content || ""),
        sent_at: s.created_at || "",
        from_me: !!(myId && s.account && s.account.id === myId),
        sender_handle: s.account ? "@" + s.account.acct : ""
      }));
      return { messages: msgs, network: net, convo_id: id };
    }
    return { error: "Rede inválida." };
  }

  async function handleConversationSend(creds, body) {
    const net = body && body.network;
    const cid = body && body.convo_id;
    const text = ((body && body.text) || "").trim();
    if (!net || !text) return { ok: false, error: "Mensagem vazia ou rede inválida." };
    if (net === "bluesky") {
      const d = await bskyChatFetch(creds, "chat.bsky.convo.sendMessage", null, {
        method: "POST",
        body: { convoId: cid, message: { text } }
      });
      return { ok: true, message: { id: d.id, text: d.text || text, sent_at: d.sentAt || new Date().toISOString(), from_me: true } };
    }
    if (net === "mastodon") {
      const recipient = (body && body.recipient) || "";
      const mention = recipient ? ("@" + recipient.replace(/^@/, "") + " ") : "";
      const statusText = (mention && !text.includes("@" + recipient.replace(/^@/, ""))) ? (mention + text) : text;
      const payload = { status: statusText, visibility: "direct" };
      if (body && body.last_msg_id) payload.in_reply_to_id = body.last_msg_id;
      const r = await mastoFetch(creds, "/api/v1/statuses", null, { method: "POST", body: payload });
      return { ok: true, message: { id: r.data.id, text: stripHtml(r.data.content || text), sent_at: r.data.created_at || new Date().toISOString(), from_me: true } };
    }
    return { ok: false, error: "Rede inválida." };
  }

  async function handleConversationRead(creds, body) {
    const net = body && body.network;
    const cid = body && body.convo_id;
    if (!net || !cid) return { ok: false, error: "Parâmetros em falta." };
    if (net === "bluesky") {
      await bskyChatFetch(creds, "chat.bsky.convo.updateRead", null, { method: "POST", body: { convoId: cid } });
      return { ok: true };
    }
    if (net === "mastodon") {
      await mastoFetch(creds, "/api/v1/conversations/" + encodeURIComponent(cid) + "/read", null, { method: "POST" });
      return { ok: true };
    }
    return { ok: false, error: "Rede inválida." };
  }

  async function handleUserData(body) {
    const existing = _readLocal(USER_DATA_KEY, { updated_at: 0 });
    if (!body) return { ok: true, data: existing };
    const next = Object.assign({}, existing, body, { updated_at: Date.now() });
    _writeLocal(USER_DATA_KEY, next);
    return { ok: true, data: next };
  }

  async function handleRequest(path, body) {
    const parsed = parseQuery(path);
    const pathname = parsed.pathname;
    const params = parsed.params;
    const creds = await _loadCreds();

    if (pathname === "/api/status") return handleStatus(creds);
    if (pathname === "/api/auth/bluesky/login") return handleBskyLogin(creds, body);
    if (pathname === "/api/auth/mastodon/start") return handleMastoOAuthStart(body);
    if (pathname === "/api/auth/mastodon/callback") return handleMastoOAuthCallback(body || params.toString());
    if (pathname === "/api/auth/disconnect") return handleDisconnect(creds, body);
    if (pathname === "/api/setup") return handleSetup(creds, body);
    if (pathname === "/api/user_data") return handleUserData(body);
    if (pathname === "/api/timeline") return handleFeed(creds, "timeline", params);
    if (pathname === "/api/explore") return handleFeed(creds, "explore", params);
    if (pathname === "/api/notifications") return handleFeed(creds, "notifications", params);
    if (pathname === "/api/profile/feed") return handleFeed(creds, "author_feed", params);
    if (pathname === "/api/profile") return handleProfile(creds);
    if (pathname === "/api/user_profile") return handleUserProfile(creds, params);
    if (pathname === "/api/user_feed") return handleUserFeed(creds, params);
    if (pathname === "/api/thread") return handleThread(creds, body);
    if (pathname === "/api/action") return handleAction(creds, body);
    if (pathname === "/api/follow") return handleFollow(creds, body);
    if (pathname === "/api/poll/vote") return handlePollVote(creds, body);
    if (pathname === "/api/post") return handlePost(creds, body);
    if (pathname === "/api/search") return handleSearch(creds, params);
    if (pathname === "/api/lists") return handleLists(creds, params);
    if (pathname === "/api/list_feed") return handleListFeed(creds, params);
    if (pathname === "/api/conversations") return handleConversations(creds, params);
    if (pathname === "/api/conversation") return handleConversation(creds, params);
    if (pathname === "/api/conversation/send") return handleConversationSend(creds, body);
    if (pathname === "/api/conversation/read") return handleConversationRead(creds, body);
    if (pathname === "/api/csrf") return { token: "" };

    return { error: "Endpoint ainda não portado para modo autónomo: " + pathname };
  }

  const api = {
    handleRequest,
    handleMastoOAuthCallback,
    setStorageAdapter,
    sanitizeMastoInstance,
    loadCreds: _loadCreds,
    saveCreds: _saveCreds,
    MASTO_REDIRECT_URI
  };
  global.MastoSkyDirectApi = api;
  if (global.MastoSkyApiAdapter && typeof global.MastoSkyApiAdapter.setDirectHandler === "function") {
    global.MastoSkyApiAdapter.setDirectHandler(handleRequest);
  }
  return api;
})(window);
