/* MastoSky API Adapter — desacopla o frontend do transporte HTTP (server vs. direct).
 *
 * Modos suportados:
 *   - "server" (omissão): comunica com app.py via /api/* (Desktop, CasaOS, Web, LAN).
 *   - "direct": prepara a app autónoma (Capacitor) para usar js/direct-api.js.
 */
const MastoSkyApiAdapter = (function (global) {
  "use strict";

  const STORAGE_BASE_URL_KEY = "mastosky_api_base_url";
  let _directHandler = null;
  let _mode = (global.MASTOSKY_API_MODE === "direct") ? "direct" : "server";

  function _normalizeBaseUrl(url) {
    if (!url || typeof url !== "string") return "";
    return url.trim().replace(/\/+$/, "");
  }

  let _baseUrl = _normalizeBaseUrl(
    global.MASTOSKY_API_BASE ||
    (function () {
      try { return global.localStorage ? global.localStorage.getItem(STORAGE_BASE_URL_KEY) : ""; }
      catch (_) { return ""; }
    })()
  );

  function getMode() {
    return _mode;
  }

  function setMode(mode) {
    _mode = (mode === "direct") ? "direct" : "server";
    global.MASTOSKY_API_MODE = _mode;
    return _mode;
  }

  function isDirectMode() {
    return _mode === "direct" && typeof _directHandler === "function";
  }

  function setDirectHandler(handler) {
    _directHandler = (typeof handler === "function") ? handler : null;
  }

  function getBaseUrl() {
    return _baseUrl;
  }

  function setBaseUrl(url) {
    _baseUrl = _normalizeBaseUrl(url);
    try {
      if (global.localStorage) {
        if (_baseUrl) global.localStorage.setItem(STORAGE_BASE_URL_KEY, _baseUrl);
        else global.localStorage.removeItem(STORAGE_BASE_URL_KEY);
      }
    } catch (_) { }
    return _baseUrl;
  }

  function resolveUrl(path) {
    if (!path || typeof path !== "string") return "";
    if (/^https?:\/\//i.test(path) || path.startsWith("data:") || path.startsWith("blob:")) {
      return path;
    }
    if (!_baseUrl) return path;
    return _baseUrl + (path.startsWith("/") ? path : "/" + path);
  }

  function proxyImageUrl(remoteUrl) {
    if (!remoteUrl || typeof remoteUrl !== "string") return "";
    if (isDirectMode()) return remoteUrl;
    return resolveUrl("/api/proxy_image?url=" + encodeURIComponent(remoteUrl));
  }

  async function apiFetch(path, options) {
    return fetch(resolveUrl(path), options);
  }

  async function fetchImageBlob(remoteUrl) {
    if (!remoteUrl) return null;
    const res = await fetch(proxyImageUrl(remoteUrl));
    if (!res.ok) return null;
    const blob = await res.blob();
    return (blob && blob.size > 0) ? blob : null;
  }

  async function fetchLocalImageBlob(cleanPath) {
    if (!cleanPath || isDirectMode()) return null;
    const res = await apiFetch("/api/local_image?path=" + encodeURIComponent(cleanPath));
    if (!res.ok) return null;
    const blob = await res.blob();
    return (blob && blob.size > 0) ? blob : null;
  }

  async function fetchCsrfToken() {
    if (isDirectMode()) return "";
    const res = await apiFetch("/api/csrf");
    if (!res.ok) return "";
    const data = await res.json().catch(() => ({}));
    return (data && data.token) ? data.token : "";
  }

  async function request(path, body, hooks) {
    const h = hooks || {};
    if (isDirectMode()) {
      try {
        return await _directHandler(path, body);
      } catch (err) {
        const msg = (err && err.message) ? err.message : String(err || "Erro");
        return { error: msg };
      }
    }

    const token = typeof h.getCsrfToken === "function" ? h.getCsrfToken() : "";
    const headers = { "Content-Type": "application/json" };
    if (token) headers["X-CSRF-Token"] = token;

    let r;
    try {
      r = await apiFetch(path, body ? { method: "POST", headers, body: JSON.stringify(body) } : {});
    } catch (_) {
      if (typeof h.onDisconnect === "function") h.onDisconnect();
      return { error: typeof h.disconnectedMessage === "function" ? h.disconnectedMessage() : "Servidor desligado" };
    }

    if (typeof h.isOffline === "function" && h.isOffline() && typeof h.onReconnect === "function") {
      h.onReconnect();
    }

    let data = await r.json().catch(() => ({}));

    if (r.status === 429 || (data && data.error && (data.error.includes("limite de pedidos") || data.error.toLowerCase().includes("rate limit")))) {
      if (typeof h.onRateLimit === "function") h.onRateLimit(data && data.error);
    }

    // Se o serviço foi reiniciado com a página aberta, o token mudou.
    // Recarrega o token fresco do servidor e tenta novamente 1 vez.
    if (r.status === 403 && data && data.error && data.error.includes("Token de sessão")) {
      try {
        const freshToken = await fetchCsrfToken();
        if (freshToken) {
          if (typeof h.setCsrfToken === "function") h.setCsrfToken(freshToken);
          headers["X-CSRF-Token"] = freshToken;
          r = await apiFetch(path, body ? { method: "POST", headers, body: JSON.stringify(body) } : {});
          data = await r.json().catch(() => ({}));
        }
      } catch (_) { }
    }
    return data;
  }

  const adapter = {
    getMode,
    setMode,
    isDirectMode,
    setDirectHandler,
    getBaseUrl,
    setBaseUrl,
    resolveUrl,
    proxyImageUrl,
    fetch: apiFetch,
    fetchImageBlob,
    fetchLocalImageBlob,
    fetchCsrfToken,
    request
  };
  global.MastoSkyApiAdapter = adapter;
  return adapter;
})(window);
