"""Testes unitários dos parsers do MastoSky. Sem rede e sem config.json."""
import base64
import io
import json
import os
import stat
import sys
import unittest
from unittest import mock
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import app  # noqa: E402


JS_MODULES = ("i18n.js", "api-adapter.js", "direct-api.js", "core.js", "feeds.js", "composer.js", "features.js")


def _read_js(root=None):
    base = Path(root) if root is not None else Path(__file__).resolve().parent.parent
    js_dir = base / "js"
    if js_dir.is_dir():
        return "".join((js_dir / name).read_text(encoding="utf-8") for name in JS_MODULES if (js_dir / name).is_file())
    if (base / "app.js").is_file():
        return (base / "app.js").read_text(encoding="utf-8")
    return ""


def _read_frontend():
    root = Path(__file__).resolve().parent.parent
    parts = [
        (root / "index.html").read_text(encoding="utf-8"),
        (root / "app.css").read_text(encoding="utf-8") if (root / "app.css").is_file() else "",
        _read_js(root),
    ]
    return "\n".join(parts)


class CleanTests(unittest.TestCase):
    def test_removes_invisible_spans(self):
        h = '<p>olá <span class="invisible">https://</span>exemplo</p>'
        self.assertEqual(app.clean(h), "olá exemplo")

    def test_keeps_br(self):
        self.assertEqual(app.clean("a<br>b"), "a<br>b")

    def test_only_http_links(self):
        out = app.clean('<a href="javascript:alert(1)">x</a><a href="https://ok.pt">y</a>')
        self.assertNotIn("javascript:", out)
        self.assertIn('href="https://ok.pt"', out)

    def test_escapes_html(self):
        self.assertEqual(app.clean("<p>&lt;script&gt;</p>"), "&lt;script&gt;")

    def test_strip_quote_inline(self):
        h = '<p class="quote-inline">RE: <a href="https://x.pt">x</a></p><p>texto</p>'
        self.assertEqual(app.clean(h, strip_quote_inline=True), "texto")


class LinkifyTests(unittest.TestCase):
    def test_escapes_and_links(self):
        out = app.linkify("<b> https://a.pt/x\nfim")
        self.assertIn("&lt;b&gt;", out)
        self.assertIn('<a href="https://a.pt/x"', out)
        self.assertIn("<br>", out)


class BskyEmbedTests(unittest.TestCase):
    def test_images(self):
        m, q = app.extract_bsky_embed({
            "$type": "app.bsky.embed.images#view",
            "images": [{"fullsize": "https://f/1", "thumb": "https://t/1", "alt": "a"}]})
        self.assertEqual(m, [{"type": "image", "url": "https://f/1", "thumb": "https://t/1", "alt": "a"}])
        self.assertIsNone(q)

    def test_video(self):
        m, _ = app.extract_bsky_embed({
            "$type": "app.bsky.embed.video#view",
            "playlist": "https://v/p.m3u8", "thumbnail": "https://v/t.jpg"})
        self.assertEqual(m[0]["type"], "video")
        self.assertEqual(m[0]["url"], "https://v/p.m3u8")

    def test_external(self):
        m, _ = app.extract_bsky_embed({
            "$type": "app.bsky.embed.external#view",
            "external": {"uri": "https://e.pt", "title": "T", "description": "D", "thumb": None}})
        self.assertEqual(m[0]["type"], "external")
        self.assertEqual(m[0]["title"], "T")

    def _record(self):
        return {
            "$type": "app.bsky.embed.record#viewRecord",
            "uri": "at://did:plc:x/app.bsky.feed.post/abc",
            "author": {"handle": "a.bsky.social", "displayName": "A"},
            "value": {"text": "citado"},
            "embeds": [{"$type": "app.bsky.embed.images#view",
                        "images": [{"fullsize": "https://f/2", "thumb": "https://t/2"}]}]}

    def test_record(self):
        m, q = app.extract_bsky_embed({"$type": "app.bsky.embed.record#view", "record": self._record()})
        self.assertEqual(m, [])
        self.assertEqual(q["name"], "A")
        self.assertEqual(q["media"][0]["url"], "https://f/2")
        self.assertEqual(q["ref"]["uri"], "at://did:plc:x/app.bsky.feed.post/abc")
        self.assertEqual(q["author_handle"], "a.bsky.social")

    def test_record_with_media(self):
        m, q = app.extract_bsky_embed({
            "$type": "app.bsky.embed.recordWithMedia#view",
            "media": {"$type": "app.bsky.embed.images#view",
                      "images": [{"fullsize": "https://f/3", "thumb": "https://t/3"}]},
            "record": {"record": self._record()}})
        self.assertEqual(m[0]["url"], "https://f/3")
        self.assertEqual(q["handle"], "@a.bsky.social")

    def test_quote_not_found_and_blocked(self):
        self.assertIn("indispon", app.parse_bsky_quote({"$type": "app.bsky.embed.record#viewNotFound"})["name"])
        self.assertIn("bloqueada", app.parse_bsky_quote({"$type": "app.bsky.embed.record#viewBlocked"})["name"])

    def test_quote_wrapped(self):
        q = app.parse_bsky_quote({"record": self._record()})
        self.assertEqual(q["name"], "A")

    def test_quote_none(self):
        self.assertIsNone(app.parse_bsky_quote(None))
        self.assertIsNone(app.parse_bsky_quote({"$type": "outro"}))


class MastoQuoteTests(unittest.TestCase):
    def _status(self, **kw):
        s = {"account": {"display_name": "M", "username": "m", "acct": "m@x.pt", "avatar": "https://a"},
             "content": '<p class="quote-inline">RE: <a href="https://x">x</a></p><p>citado</p>',
             "created_at": "2026-01-01T00:00:00.000Z", "url": "https://x/1", "media_attachments": []}
        s.update(kw)
        return s

    def test_accepted(self):
        q = app.parse_masto_quote({"quote": {"state": "accepted", "quoted_status": self._status(id="789")}})
        self.assertEqual(q["handle"], "@m@x.pt")
        self.assertEqual(q["html"], "citado")
        self.assertEqual(q["ref"], {"id": "789"})

    def test_pending_ok_rejected_none(self):
        self.assertIsNotNone(app.parse_masto_quote({"quote": {"state": "pending", "quoted_status": self._status()}}))
        self.assertIsNone(app.parse_masto_quote({"quote": {"state": "rejected", "quoted_status": self._status()}}))

    def test_direct_quoted_status(self):
        self.assertIsNotNone(app.parse_masto_quote({"quoted_status": self._status()}))

    def test_re_prefix_removed(self):
        q = app.parse_masto_quote({"quote": {"state": "accepted", "quoted_status": self._status(
            content='<p>RE: <a href="https://x">x</a></p><p>corpo</p>')}})
        self.assertEqual(q["html"], "corpo")

    def test_no_quote(self):
        self.assertIsNone(app.parse_masto_quote({"content": "x"}))


class MultipartTests(unittest.TestCase):
    def test_body(self):
        body, ctype = app.multipart_encode({"description": "d"}, {"file": ("a.png", b"\x89PNG", "image/png")})
        boundary = ctype.split("boundary=")[1].encode()
        self.assertTrue(body.startswith(b"--" + boundary))
        self.assertTrue(body.rstrip().endswith(b"--" + boundary + b"--"))
        self.assertIn(b'name="description"', body)
        self.assertIn(b'filename="a.png"', body)
        self.assertIn(b"\x89PNG", body)


class ItemTests(unittest.TestCase):
    KEYS = {"network", "name", "handle", "avatar", "html", "time", "boosted_by", "reply_to", "media",
            "quote", "replies", "boosts", "likes", "url", "ref", "is_reply"}

    def test_bsky_item(self):
        p = {"uri": "at://did:plc:x/app.bsky.feed.post/abc", "cid": "c",
             "author": {"handle": "a.bsky.social", "displayName": "A", "avatar": "https://av"},
             "record": {"text": "olá", "createdAt": "2026-01-01T00:00:00.000Z"},
             "replyCount": 1, "repostCount": 2, "likeCount": 3}
        it = app.Bsky({"handle": "h", "app_password": "p"}).item(p)
        self.assertTrue(self.KEYS <= set(it))
        self.assertEqual(it["network"], "bluesky")
        self.assertEqual(it["ref"]["uri"], p["uri"])
        self.assertEqual(it["likes"], 3)

    def test_masto_item(self):
        st = {"id": "1", "account": {"display_name": "M", "username": "m", "acct": "m", "avatar": "https://a"},
              "content": "<p>olá</p>", "created_at": "2026-01-01T00:00:00.000Z", "url": "https://x/1",
              "media_attachments": [{"type": "image", "url": "https://i", "preview_url": "https://p"}],
              "replies_count": 1, "reblogs_count": 2, "favourites_count": 3}
        it = app.Masto({"instance": "https://x", "token": "t"}).item(st)
        self.assertTrue(self.KEYS <= set(it))
        self.assertEqual(it["ref"], {"id": "1"})
        self.assertEqual(it["media"][0]["type"], "image")


class SafeUrlTests(unittest.TestCase):
    BAD = ["javascript:alert(1)", "data:text/html,<script>1</script>", "//evil.example/x", "", None, 5, "https://"]

    def test_safe_url(self):
        for b in self.BAD:
            self.assertIsNone(app.safe_url(b), b)
        self.assertEqual(app.safe_url(" https://ok.pt/a "), "https://ok.pt/a")
        self.assertEqual(app.safe_url("http://ok.pt"), "http://ok.pt")

    def test_media_sanitised(self):
        self.assertIsNone(app.safe_media({"type": "image", "url": "javascript:1", "thumb": None}))
        self.assertIsNone(app.safe_media({"type": "external", "url": "data:x", "thumb": "https://t"}))
        m = app.safe_media({"type": "image", "url": "javascript:1", "thumb": "https://t"})
        self.assertEqual(m["url"], "https://t")
        m = app.safe_media({"type": "external", "url": "https://e", "thumb": "javascript:1"})
        self.assertIsNone(m["thumb"])

    def test_masto_item_fields(self):
        evil = "javascript:alert(1)"
        st = {"id": "1", "account": {"display_name": "M", "username": "m", "acct": "m", "avatar": evil},
              "content": "x", "created_at": "2026-01-01T00:00:00.000Z", "url": evil,
              "media_attachments": [{"type": "image", "url": evil, "preview_url": evil}],
              "card": {"url": evil, "image": evil}}
        it = app.Masto({"instance": "https://x", "token": "t"}).item(st)
        self.assertIsNone(it["avatar"])
        self.assertIsNone(it["url"])
        self.assertEqual(it["media"], [])
        self.assertEqual(it["visibility"], "public")
        st_priv = dict(st, visibility="private")
        self.assertEqual(app.Masto({"instance": "https://x", "token": "t"}).item(st_priv)["visibility"], "private")

    def test_bsky_item_fields(self):
        evil = "javascript:alert(1)"
        p = {"uri": "at://did:plc:x/app.bsky.feed.post/abc", "cid": "c",
             "author": {"handle": "a.bsky.social", "avatar": evil},
             "record": {"text": "x", "createdAt": "2026-01-01T00:00:00.000Z"},
             "embed": {"$type": "app.bsky.embed.external#view",
                       "external": {"uri": evil, "thumb": evil, "title": "t"}}}
        it = app.Bsky({"handle": "h", "app_password": "p"}).item(p)
        self.assertIsNone(it["avatar"])
        self.assertEqual(it["media"], [])
        self.assertEqual(it["text"], "x")

    def test_masto_item_text(self):
        st = {"id": "1", "account": {"username": "u", "acct": "u@inst"},
              "content": "<p>Olá mundo <b>fediverso</b></p>",
              "spoiler_text": "Aviso",
              "created_at": "2026-01-01T00:00:00Z"}
        it = app.Masto({"instance": "https://x", "token": "t"}).item(st)
        self.assertIn("Olá mundo fediverso", it["text"])
        self.assertIn("[Aviso]", it["text"])
        self.assertEqual(it["cw"], "Aviso")


class ConfigPermsTests(unittest.TestCase):
    @unittest.skipIf(os.name == "nt", "permissões POSIX")
    def test_write_config_is_0600(self):
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "config.json"
            path.write_text("{}")
            os.chmod(path, 0o644)
            app.write_config({"a": 1}, path)
            self.assertEqual(stat.S_IMODE(os.stat(path).st_mode), 0o600)
            os.chmod(path, 0o666)
            app.secure_config_perms(path)
            self.assertEqual(stat.S_IMODE(os.stat(path).st_mode), 0o600)


class SecurityHeadersTests(unittest.TestCase):
    def _handler(self, host, origin=None):
        import io
        h = object.__new__(app.H)
        h.headers = {"Host": host}
        if origin:
            h.headers["Origin"] = origin
        h.sent = []
        h.wfile = io.BytesIO()
        h.send_response = lambda code: h.sent.append(("code", code))
        h.send_header = lambda k, v: h.sent.append((k, v))
        h.end_headers = lambda: None
        return h

    def test_send_adds_security_headers(self):
        h = self._handler("127.0.0.1:%d" % app.PORT)
        h.send(200, {"ok": True})
        names = dict(h.sent)
        self.assertEqual(names["X-Content-Type-Options"], "nosniff")
        self.assertEqual(names["Referrer-Policy"], "no-referrer")
        self.assertEqual(names["X-Frame-Options"], "DENY")
        self.assertIn("frame-ancestors 'none'", names["Content-Security-Policy"])
        self.assertNotIn("0.0.0.0", names["Content-Security-Policy"])

    def test_allowed_checks_host_and_origin(self):
        p = app.PORT
        self.assertTrue(self._handler("127.0.0.1:%d" % p).allowed())
        self.assertTrue(self._handler("localhost:%d" % p, "http://localhost:%d" % p).allowed())
        self.assertFalse(self._handler("evil.example").allowed())
        self.assertFalse(self._handler("127.0.0.1:%d" % p, "http://evil.example").allowed())

    def test_hls_is_vendored(self):
        self.assertTrue((app.DIR / "vendor" / "hls.min.js").exists())
        self.assertNotIn("cdn.jsdelivr", (app.DIR / "index.html").read_text())

    def test_index_serves_session_token(self):
        h = self._handler("127.0.0.1:%d" % app.PORT)
        h.path = "/"
        h.do_GET()
        body = h.wfile.getvalue().decode("utf-8")
        self.assertIn(f'<meta name="csrf-token" content="{app.SESSION_TOKEN}">', body)

    def test_csrf_endpoint(self):
        h = self._handler("127.0.0.1:%d" % app.PORT)
        h.path = "/api/csrf"
        h.do_GET()
        body = json.loads(h.wfile.getvalue())
        self.assertEqual(body.get("token"), app.SESSION_TOKEN)

    def test_options_allowed(self):
        h = self._handler("127.0.0.1:%d" % app.PORT, "http://127.0.0.1:%d" % app.PORT)
        h.do_OPTIONS()
        code = [v for k, v in h.sent if k == "code"][0]
        self.assertEqual(code, 204)

    def test_options_rejected_for_foreign_origin(self):
        h = self._handler("127.0.0.1:%d" % app.PORT, "https://evil.example")
        h.do_OPTIONS()
        code = [v for k, v in h.sent if k == "code"][0]
        self.assertEqual(code, 403)


class PostHandlerTests(unittest.TestCase):
    def _post(self, path, body, length=None, token=None):
        import io
        raw = body if isinstance(body, bytes) else json.dumps(body).encode()
        h = object.__new__(app.H)
        h.path = path
        tok = app.SESSION_TOKEN if token is None else token
        h.headers = {"Host": "127.0.0.1:%d" % app.PORT,
                     "Content-Length": str(len(raw)) if length is None else length}
        if tok:
            h.headers["X-CSRF-Token"] = tok
        h.rfile = io.BytesIO(raw)
        h.wfile = io.BytesIO()
        h.sent = []
        h.send_response = lambda code: h.sent.append(("code", code))
        h.send_header = lambda k, v: h.sent.append((k, v))
        h.end_headers = lambda: None
        h.do_POST()
        code = [v for k, v in h.sent if k == "code"][0]
        return code, json.loads(h.wfile.getvalue())

    def setUp(self):
        from unittest import mock
        self.client = mock.Mock()
        p = mock.patch.dict(app.CLIENTS, {"bluesky": self.client}, clear=True)
        p.start()
        self.addCleanup(p.stop)

    def test_csrf_token_required(self):
        code, r = self._post("/api/post", b"{}", token="")
        self.assertEqual(code, 403)
        self.assertIn("Token de sessão", r["error"])

    def test_csrf_token_invalid_rejected(self):
        code, r = self._post("/api/post", b"{}", token="token-falso-123")
        self.assertEqual(code, 403)
        self.assertIn("Token de sessão", r["error"])

    def test_invalid_json(self):
        code, r = self._post("/api/post", b"{nao e json")
        self.assertEqual(code, 400)
        self.assertEqual(r["error"], "JSON inválido")

    def test_json_not_dict(self):
        self.assertEqual(self._post("/api/post", b"[1,2]")[0], 400)

    def test_body_too_large(self):
        code, _ = self._post("/api/post", b"{}", length=str(app.MAX_BODY + 1))
        self.assertEqual(code, 413)

    def test_bad_content_length(self):
        self.assertEqual(self._post("/api/post", b"{}", length="abc")[0], 400)

    def test_unknown_target(self):
        code, r = self._post("/api/post", {"text": "x", "targets": ["mastodon"]})
        self.assertEqual(code, 400)
        self.assertIn("mastodon", r["error"])

    def test_no_targets(self):
        self.assertEqual(self._post("/api/post", {"text": "x", "targets": []})[0], 400)
        self.assertEqual(self._post("/api/post", {"text": "x", "targets": "bluesky"})[0], 400)

    def test_invalid_base64(self):
        code, _ = self._post("/api/post", {"text": "x", "targets": ["bluesky"],
                                           "images": [{"data": "data:image/png;base64,@@@"}]})
        self.assertEqual(code, 400)
        self.client.post.assert_not_called()

    def test_bad_images_shape(self):
        self.assertEqual(self._post("/api/post", {"targets": ["bluesky"], "images": "x"})[0], 400)
        self.assertEqual(self._post("/api/post", {"targets": ["bluesky"], "images": [5]})[0], 400)

    def test_valid_post(self):
        code, r = self._post("/api/post", {"text": " olá ", "targets": ["bluesky"]})
        self.assertEqual((code, r), (200, {"bluesky": "ok"}))
        self.assertEqual(self.client.post.call_args[0][0], "olá")

    def test_partial_success_post(self):
        from unittest import mock
        masto_client = mock.Mock()
        masto_client.post.side_effect = RuntimeError("Mastodon timeout")
        with mock.patch.dict(app.CLIENTS, {"bluesky": self.client, "mastodon": masto_client}):
            code, r = self._post("/api/post", {"text": "Olá", "targets": ["bluesky", "mastodon"]})
            self.assertEqual(code, 200)
            self.assertEqual(r["bluesky"], "ok")
            self.assertEqual(r["mastodon"], "Mastodon timeout")

    def test_unexpected_error_is_generic_500(self):
        from unittest import mock
        with mock.patch.object(app.H, "_read_json", side_effect=RuntimeError("segredo-token")):
            code, r = self._post("/api/post", {})
        self.assertEqual(code, 500)
        self.assertNotIn("segredo", json.dumps(r))

    def test_invalid_lang(self):
        self.assertEqual(self._post("/api/post", {"text": "x", "targets": ["bluesky"], "lang": "invalid-long"})[0], 400)
        self.assertEqual(self._post("/api/post", {"text": "x", "targets": ["bluesky"], "lang": 123})[0], 400)

    def test_invalid_visibility(self):
        self.assertEqual(self._post("/api/post", {"text": "x", "targets": ["bluesky"], "visibility": "secret"})[0], 400)

    def test_valid_lang_and_visibility(self):
        code, r = self._post("/api/post", {"text": "x", "targets": ["bluesky"], "lang": "pt", "visibility": "unlisted"})
        self.assertEqual(code, 200)
        self.assertEqual(self.client.post.call_args[1].get("lang"), "pt")

    def test_thread_validation(self):
        # Empty thread
        self.assertEqual(self._post("/api/post", {"thread": [], "targets": ["bluesky"]})[0], 400)
        # Not a list
        self.assertEqual(self._post("/api/post", {"thread": "invalid", "targets": ["bluesky"]})[0], 400)
        # Thread too long
        self.assertEqual(self._post("/api/post", {"thread": [{"text": str(i)} for i in range(26)], "targets": ["bluesky"]})[0], 400)
        # Thread post with empty content
        self.assertEqual(self._post("/api/post", {"thread": [{"text": "ok"}, {"text": ""}], "targets": ["bluesky"]})[0], 400)

    def test_thread_publishing_chain_bsky(self):
        self.client.post.side_effect = [
            {"uri": "at://did:plc:123/app.bsky.feed.post/1", "cid": "cid1"},
            {"uri": "at://did:plc:123/app.bsky.feed.post/2", "cid": "cid2"},
            {"uri": "at://did:plc:123/app.bsky.feed.post/3", "cid": "cid3"}
        ]
        payload = {
            "targets": ["bluesky"],
            "thread": [
                {"text": "Primeiro post do fio"},
                {"text": "Segundo post do fio"},
                {"text": "Terceiro post do fio"}
            ]
        }
        code, r = self._post("/api/post", payload)
        self.assertEqual(code, 200)
        self.assertEqual(r, {"bluesky": "ok"})
        self.assertEqual(self.client.post.call_count, 3)

        # Call 1: root post
        args1, kwargs1 = self.client.post.call_args_list[0]
        self.assertEqual(args1[0], "Primeiro post do fio")
        self.assertIsNone(args1[1])

        # Call 2: replies to post 1
        args2, kwargs2 = self.client.post.call_args_list[1]
        self.assertEqual(args2[0], "Segundo post do fio")
        self.assertEqual(args2[1]["root"], {"uri": "at://did:plc:123/app.bsky.feed.post/1", "cid": "cid1"})
        self.assertEqual(args2[1]["uri"], "at://did:plc:123/app.bsky.feed.post/1")
        self.assertEqual(args2[1]["cid"], "cid1")

        # Call 3: root is post 1, parent is post 2
        args3, kwargs3 = self.client.post.call_args_list[2]
        self.assertEqual(args3[0], "Terceiro post do fio")
        self.assertEqual(args3[1]["root"], {"uri": "at://did:plc:123/app.bsky.feed.post/1", "cid": "cid1"})
        self.assertEqual(args3[1]["uri"], "at://did:plc:123/app.bsky.feed.post/2")
        self.assertEqual(args3[1]["cid"], "cid2")

    def test_thread_publishing_chain_mastodon(self):
        from unittest import mock
        masto_client = mock.Mock()
        masto_client.post.side_effect = [
            {"id": "1001"},
            {"id": "1002"},
            {"id": "1003"}
        ]
        with mock.patch.dict(app.CLIENTS, {"mastodon": masto_client}):
            payload = {
                "targets": ["mastodon"],
                "thread": [
                    {"text": "Masto 1"},
                    {"text": "Masto 2"},
                    {"text": "Masto 3"}
                ]
            }
            code, r = self._post("/api/post", payload)
            self.assertEqual(code, 200)
            self.assertEqual(r, {"mastodon": "ok"})
            self.assertEqual(masto_client.post.call_count, 3)

            # Call 1: root
            self.assertIsNone(masto_client.post.call_args_list[0][0][1])

            # Call 2: in_reply_to 1001
            self.assertEqual(masto_client.post.call_args_list[1][0][1], {"id": "1001"})

            # Call 3: in_reply_to 1002
            self.assertEqual(masto_client.post.call_args_list[2][0][1], {"id": "1002"})

    def test_thread_by_network_hybrid_post(self):
        from unittest import mock
        masto_client = mock.Mock()
        masto_client.post.return_value = {"id": "5001"}
        self.client.post.side_effect = [
            {"uri": "at://did:plc:123/app.bsky.feed.post/h1", "cid": "cid_h1"},
            {"uri": "at://did:plc:123/app.bsky.feed.post/h2", "cid": "cid_h2"},
        ]
        full_420_text = "A" * 420
        part1 = "A" * 290 + " 1/2"
        part2 = "A" * 130 + " 2/2"
        with mock.patch.dict(app.CLIENTS, {"mastodon": masto_client}):
            payload = {
                "text": full_420_text,
                "targets": ["mastodon", "bluesky"],
                "thread_by_network": {
                    "mastodon": [{"text": full_420_text}],
                    "bluesky": [{"text": part1}, {"text": part2}],
                },
            }
            code, r = self._post("/api/post", payload)
            self.assertEqual(code, 200)
            self.assertEqual(r, {"mastodon": "ok", "bluesky": "ok"})
            self.assertEqual(masto_client.post.call_count, 1)
            self.assertEqual(masto_client.post.call_args[0][0], full_420_text)
            self.assertEqual(self.client.post.call_count, 2)
            self.assertEqual(self.client.post.call_args_list[0][0][0], part1)
            self.assertIsNone(self.client.post.call_args_list[0][0][1])
            self.assertEqual(self.client.post.call_args_list[1][0][0], part2)
            self.assertEqual(
                self.client.post.call_args_list[1][0][1],
                {
                    "root": {"uri": "at://did:plc:123/app.bsky.feed.post/h1", "cid": "cid_h1"},
                    "uri": "at://did:plc:123/app.bsky.feed.post/h1",
                    "cid": "cid_h1",
                },
            )

        # Invalid thread_by_network payload returns 400
        bad_code, _ = self._post("/api/post", {"targets": ["bluesky"], "thread_by_network": "bad"})
        self.assertEqual(bad_code, 400)

    def test_reply_post_endpoint(self):
        from unittest import mock
        masto_client = mock.Mock()
        masto_client.post.return_value = {"id": "9999"}
        with mock.patch.dict(app.CLIENTS, {"mastodon": masto_client}):
            payload = {
                "text": "@user olá resposta",
                "reply": {
                    "network": "mastodon",
                    "ref": {"id": "12345"}
                }
            }
            code, r = self._post("/api/post", payload)
            self.assertEqual(code, 200)
            self.assertEqual(r, {"mastodon": "ok"})
            self.assertEqual(masto_client.post.call_count, 1)
            # Verifica se foi chamado com in_reply_to_id correto
            args, kwargs = masto_client.post.call_args
            self.assertEqual(args[0], "@user olá resposta")
            self.assertEqual(args[1], {"id": "12345"})

    def test_follow_endpoint_validation_and_actions(self):
        # Missing network
        code, r = self._post("/api/follow", {"action": "follow", "actor": "alice"})
        self.assertEqual(code, 400)
        self.assertIn("Rede inválida", r["error"])

        # Invalid action
        code, r = self._post("/api/follow", {"network": "bluesky", "action": "fly", "actor": "alice"})
        self.assertEqual(code, 400)
        self.assertIn("Ação inválida", r["error"])

        # Missing actor
        code, r = self._post("/api/follow", {"network": "bluesky", "action": "follow"})
        self.assertEqual(code, 400)
        self.assertIn("Identificador", r["error"])

        # Successful follow
        self.client.follow.return_value = {"uri": "at://did:plc:me/app.bsky.graph.follow/3k1"}
        code, r = self._post("/api/follow", {"network": "bluesky", "action": "follow", "actor": "alice"})
        self.assertEqual(code, 200)
        self.assertTrue(r["ok"])
        self.assertTrue(r["following"])
        self.assertEqual(r["follow_uri"], "at://did:plc:me/app.bsky.graph.follow/3k1")
        self.client.follow.assert_called_with("alice")

        # Successful unfollow
        self.client.unfollow.return_value = {}
        code, r = self._post("/api/follow", {"network": "bluesky", "action": "unfollow", "actor": "alice", "follow_uri": "at://did:plc:me/app.bsky.graph.follow/3k1"})
        self.assertEqual(code, 200)
        self.assertTrue(r["ok"])
        self.assertFalse(r["following"])
        self.client.unfollow.assert_called_with("alice", follow_uri="at://did:plc:me/app.bsky.graph.follow/3k1")

        # CSRF failure
        code, r = self._post("/api/follow", {"network": "bluesky", "action": "follow", "actor": "alice"}, token="BAD_TOKEN")
        self.assertEqual(code, 403)


class HttpErrorTests(unittest.TestCase):
    def _http_error(self, code, retry_after=None, body=b"x"):
        import io
        import urllib.error
        from email.message import Message
        hdrs = Message()
        if retry_after is not None:
            hdrs["Retry-After"] = str(retry_after)
        return urllib.error.HTTPError("https://x.pt/a", code, "err", hdrs, io.BytesIO(body))

    def test_http_error_keeps_code_prefix(self):
        from unittest import mock
        with mock.patch("app.urllib.request.urlopen", side_effect=self._http_error(401, body=b"ExpiredToken")):
            with self.assertRaises(app.ApiError) as cm:
                app.http("GET", "https://x.pt/a", token="SEGREDO")
        self.assertTrue(str(cm.exception).startswith("401"))
        self.assertIn("ExpiredToken", str(cm.exception))
        self.assertEqual(cm.exception.status, 401)
        self.assertNotIn("SEGREDO", str(cm.exception))
        self.assertIsInstance(cm.exception, RuntimeError)

    def test_http_error_sanitizes_html_502(self):
        from unittest import mock
        html_body = b"<html>\r\n<head><title>502 Bad Gateway</title></head>\r\n<body><center><h1>502 Bad Gateway</h1></center></body></html>"
        with mock.patch("app.urllib.request.urlopen", side_effect=self._http_error(502, body=html_body)):
            with self.assertRaises(app.ApiError) as cm:
                app.http("GET", "https://x.pt/a")
        msg = str(cm.exception)
        self.assertIn("502 Bad Gateway", msg)
        self.assertNotIn("<html", msg.lower())
        self.assertNotIn("<title", msg.lower())
        self.assertEqual(cm.exception.status, 502)

    def test_429_short_retry_after_retries_get(self):
        from unittest import mock
        ok = mock.MagicMock()
        ok.__enter__.return_value.read.return_value = b'{"a": 1}'
        with mock.patch("app.urllib.request.urlopen", side_effect=[self._http_error(429, 2), ok]) as u, \
                mock.patch("app.time.sleep") as sl:
            self.assertEqual(app.http("GET", "https://x.pt/a"), {"a": 1})
        sl.assert_called_once_with(2)
        self.assertEqual(u.call_count, 2)

    def test_429_long_retry_after_propagates(self):
        from unittest import mock
        with mock.patch("app.urllib.request.urlopen", side_effect=self._http_error(429, 120)), \
                mock.patch("app.time.sleep") as sl:
            with self.assertRaises(app.ApiError) as cm:
                app.http("GET", "https://x.pt/a")
        sl.assert_not_called()
        self.assertEqual(cm.exception.retry_after, 120)
        self.assertIn("120", str(cm.exception))

    def test_429_without_retry_after_and_post_not_retried(self):
        from unittest import mock
        with mock.patch("app.urllib.request.urlopen", side_effect=self._http_error(429)) as u:
            with self.assertRaises(app.ApiError) as cm:
                app.http("GET", "https://x.pt/a")
        self.assertIsNone(cm.exception.retry_after)
        self.assertEqual(u.call_count, 1)
        with mock.patch("app.urllib.request.urlopen", side_effect=self._http_error(429, 1)) as u:
            with self.assertRaises(app.ApiError):
                app.http("POST", "https://x.pt/a", data={})
        self.assertEqual(u.call_count, 1)

    def test_url_error_and_timeout(self):
        import socket
        import urllib.error
        from unittest import mock
        with mock.patch("app.urllib.request.urlopen", side_effect=urllib.error.URLError("dns")):
            with self.assertRaises(app.ApiError) as cm:
                app.http("GET", "https://bsky.social/x")
        self.assertIn("Sem ligação a bsky.social", str(cm.exception))
        with mock.patch("app.urllib.request.urlopen", side_effect=socket.timeout("timed out")):
            with self.assertRaises(app.ApiError) as cm:
                app.http("GET", "https://bsky.social/x")
        self.assertIn("Sem ligação a bsky.social", str(cm.exception))

    def test_http_html_response_raises_friendly_error(self):
        from unittest import mock
        resp = mock.MagicMock()
        resp.read.return_value = b"<!DOCTYPE html><html><body>Error</body></html>"
        resp.headers = {"Content-Type": "text/html; charset=utf-8"}
        resp.__enter__.return_value = resp
        with mock.patch("app.urllib.request.urlopen", return_value=resp):
            with self.assertRaises(app.ApiError) as cm:
                app.http("GET", "https://mastodon.social/api/v1/accounts/verify_credentials")
        self.assertIn("O servidor devolveu uma página Web (HTML)", str(cm.exception))
        self.assertIn("mastodon.social", str(cm.exception))


class MastoSanitizeTests(unittest.TestCase):
    def test_sanitize_masto_instance(self):
        self.assertEqual(app.sanitize_masto_instance("mastodon.social"), "https://mastodon.social")
        self.assertEqual(app.sanitize_masto_instance("https://mastodon.social/"), "https://mastodon.social")
        self.assertEqual(app.sanitize_masto_instance("https://mastodon.social/@user"), "https://mastodon.social")
        self.assertEqual(app.sanitize_masto_instance("mastodon.social/@user/12345"), "https://mastodon.social")
        self.assertEqual(app.sanitize_masto_instance("https://mastodon.social/settings/applications/123"), "https://mastodon.social")
        self.assertEqual(app.sanitize_masto_instance("http://localhost:3000/web"), "http://localhost:3000")
        self.assertEqual(app.sanitize_masto_instance(""), "")
        self.assertEqual(app.sanitize_masto_instance(None), "")


class BskySessionTests(unittest.TestCase):
    def _client(self):
        return app.Bsky({"handle": "h.bsky.social", "app_password": "pw"})

    def _fake_http(self, calls, refresh_ok=True, expire_first=True):
        state = {"expired": expire_first}

        def fake(method, url, data=None, token=None, headers=None):
            calls.append((url.rsplit("/", 1)[-1].rsplit(".", 1)[-1], token))
            if url.endswith("createSession"):
                return {"accessJwt": "access-%d" % len(calls), "refreshJwt": "refresh-1", "did": "did:plc:me"}
            if url.endswith("refreshSession"):
                if not refresh_ok:
                    raise app.ApiError("400: bad refresh", status=400)
                return {"accessJwt": "renewed", "refreshJwt": "refresh-2", "did": "did:plc:me"}
            if state["expired"] and token != "renewed" and not token.startswith("access-new"):
                state["expired"] = False
                raise app.ApiError('400: {"error":"ExpiredToken"}', status=400)
            return {"ok": True, "token": token}
        return fake

    def test_refresh_used_instead_of_create_session(self):
        from unittest import mock
        calls = []
        c = self._client()
        with mock.patch("app.http", side_effect=self._fake_http(calls)):
            r = c.call("GET", "app.bsky.feed.getTimeline")
        names = [n for n, _ in calls]
        self.assertEqual(names, ["createSession", "getTimeline", "refreshSession", "getTimeline"])
        self.assertEqual(names.count("createSession"), 1)
        self.assertEqual(calls[2][1], "refresh-1")  # refreshJwt usado como bearer
        self.assertEqual(r["token"], "renewed")
        self.assertEqual(c.refresh_jwt, "refresh-2")

    def test_falls_back_to_create_session_if_refresh_fails(self):
        from unittest import mock
        calls = []
        c = self._client()
        with mock.patch("app.http", side_effect=self._fake_http(calls, refresh_ok=False)):
            c.call("GET", "app.bsky.feed.getTimeline")
        names = [n for n, _ in calls]
        self.assertEqual(names, ["createSession", "getTimeline", "refreshSession", "createSession", "getTimeline"])

    def test_upload_blob_also_renews(self):
        from unittest import mock
        calls = []
        c = self._client()
        fake = self._fake_http(calls)
        with mock.patch("app.http", side_effect=lambda *a, **k: dict(fake(*a, **k), blob={"ref": "b"})):
            self.assertEqual(c.upload_blob(b"x", "image/png"), {"ref": "b"})
        self.assertIn("refreshSession", [n for n, _ in calls])

    def test_non_auth_errors_propagate(self):
        from unittest import mock
        c = self._client()
        c.jwt, c.did = "tok", "did:plc:me"
        with mock.patch("app.http", side_effect=app.ApiError("500: boom", status=500)) as h:
            with self.assertRaises(app.ApiError):
                c.call("GET", "x")
        self.assertEqual(h.call_count, 1)


class ParseTimeTests(unittest.TestCase):
    def test_formats(self):
        from datetime import datetime, timezone
        ref = datetime(2026, 1, 2, 3, 4, 5, tzinfo=timezone.utc)
        for s in ("2026-01-02T03:04:05Z", "2026-01-02T03:04:05+00:00", "2026-01-02T03:04:05.000Z",
                  "2026-01-02T03:04:05.000000+00:00", "2026-01-02T04:04:05+01:00", "2026-01-02T03:04:05"):
            self.assertEqual(app.parse_time(s), ref, s)

    def test_fractions(self):
        a = app.parse_time("2026-01-02T03:04:05.5Z")
        b = app.parse_time("2026-01-02T03:04:05.123456789Z")
        self.assertEqual(a.microsecond, 500000)
        self.assertEqual(b.microsecond, 123456)

    def test_invalid_is_epoch(self):
        for s in ("", "ontem", None, 5, "2026-13-45T99:99:99Z"):
            self.assertEqual(app.parse_time(s).year, 1970, s)

    def test_sort_mixed_networks(self):
        items = [
            {"id": "bsky-z", "time": "2026-01-02T03:04:06Z"},
            {"id": "masto-frac", "time": "2026-01-02T03:04:05.900Z"},
            {"id": "bsky-offset", "time": "2026-01-02T05:00:00+01:00"},  # = 04:00:00Z
            {"id": "bad", "time": "lixo"},
            {"id": "masto-old", "time": "2026-01-01T00:00:00.000Z"},
        ]
        self.assertEqual([i["id"] for i in app.sort_items(items)],
                         ["bsky-offset", "bsky-z", "masto-frac", "masto-old", "bad"])

    def test_bsky_item_prefers_indexed_at(self):
        p = {"uri": "at://did:plc:x/app.bsky.feed.post/abc", "cid": "c",
             "author": {"handle": "a.bsky.social"}, "indexedAt": "2026-01-02T00:00:00Z",
             "record": {"text": "x", "createdAt": "2099-01-01T00:00:00Z"}}
        it = app.Bsky({"handle": "h", "app_password": "p"}).item(p)
        self.assertEqual(it["time"], "2026-01-02T00:00:00Z")


class ThreadSafetyTests(unittest.TestCase):
    def test_concurrent_requests_login_once(self):
        import threading
        import time as _time
        from unittest import mock
        calls = []

        def fake(method, url, data=None, token=None, headers=None):
            calls.append(url.rsplit(".", 1)[-1])
            if url.endswith("createSession"):
                _time.sleep(0.05)  # alarga a janela de corrida
                return {"accessJwt": "a", "refreshJwt": "r", "did": "did:plc:me"}
            return {"ok": True}
        c = app.Bsky({"handle": "h", "app_password": "p"})
        with mock.patch("app.http", side_effect=fake):
            ts = [threading.Thread(target=c.call, args=("GET", "x")) for _ in range(8)]
            [t.start() for t in ts]
            [t.join() for t in ts]
        self.assertEqual(calls.count("createSession"), 1)

    def test_concurrent_renew_refreshes_once(self):
        import threading
        import time as _time
        from unittest import mock
        calls = []

        def fake(method, url, data=None, token=None, headers=None):
            calls.append(url.rsplit(".", 1)[-1])
            if url.endswith("refreshSession"):
                _time.sleep(0.05)
                return {"accessJwt": "new", "refreshJwt": "r2", "did": "did:plc:me"}
            if token == "old":
                raise app.ApiError('400: {"error":"ExpiredToken"}', status=400)
            return {"ok": True}
        c = app.Bsky({"handle": "h", "app_password": "p"})
        c.jwt, c.refresh_jwt, c.did = "old", "r1", "did:plc:me"
        with mock.patch("app.http", side_effect=fake):
            ts = [threading.Thread(target=c.call, args=("GET", "x")) for _ in range(8)]
            [t.start() for t in ts]
            [t.join() for t in ts]
        self.assertEqual(calls.count("refreshSession"), 1)
        self.assertNotIn("createSession", calls)

    def test_masto_parent_cache_concurrent(self):
        import threading
        from unittest import mock
        m = app.Masto({"instance": "https://x.pt", "token": "t"})
        with mock.patch.object(app.Masto, "call", side_effect=lambda *a, **k: {"id": "1"}):
            ts = [threading.Thread(target=m.parent, args=(str(i % 700),)) for i in range(1400)]
            [t.start() for t in ts]
            [t.join() for t in ts]
        self.assertLessEqual(len(m.cache), 501)


class CleanQuoteInlineTests(unittest.TestCase):
    def test_self_closed_br_inside_quote_inline(self):
        h = '<p class="quote-inline">RE: <a href="https://x">x</a><br/></p><p>texto</p>'
        self.assertEqual(app.clean(h, strip_quote_inline=True), "texto")

    def test_unclosed_br_inside_quote_inline(self):
        h = '<p class="quote-inline">RE: <a href="https://x">x</a><br></p><p>texto</p>'
        self.assertEqual(app.clean(h, strip_quote_inline=True), "texto")

    def test_nested_tags_inside_quote_inline(self):
        h = '<p class="quote-inline"><span>RE:</span> <a href="https://x"><span>x</span></a></p><p>depois</p>'
        self.assertEqual(app.clean(h, strip_quote_inline=True), "depois")

    def test_br_self_closed_outside_is_kept(self):
        self.assertEqual(app.clean("a<br/>b", strip_quote_inline=True), "a<br>b")
        self.assertEqual(app.clean("a<br/>b"), "a<br>b")

    def test_content_after_block_not_swallowed_and_stray_end_tags(self):
        h = '<p class="quote-inline">RE: x</p></span><p>um</p><p>dois</p>'
        self.assertEqual(app.clean(h, strip_quote_inline=True), "um<br><br>dois")

    def test_without_flag_quote_inline_is_kept(self):
        h = '<p class="quote-inline">RE: x</p><p>y</p>'
        self.assertIn("RE: x", app.clean(h))


class FacetsAndRichtextTests(unittest.TestCase):
    def test_byte_span_with_emojis_and_accents(self):
        text = "é 😀 @alice.bsky.social #olá"
        # "é" is 2 bytes (0..2), " " is 1 byte (2..3), "😀" is 4 bytes (3..7), " " is 1 byte (7..8)
        # "@alice.bsky.social" starts at char index 5 -> byte offset 8
        handle_start = text.index("@alice.bsky.social")
        handle_end = handle_start + len("@alice.bsky.social")
        b_start, b_end = app.byte_span(text, handle_start, handle_end)
        self.assertEqual(b_start, 8)
        self.assertEqual(b_end, 8 + len("@alice.bsky.social".encode("utf-8")))
        self.assertEqual(text.encode("utf-8")[b_start:b_end].decode("utf-8"), "@alice.bsky.social")

    def test_linkify_strips_trailing_punctuation(self):
        res = app.linkify("Vê https://exemplo.pt/x., por favor (https://y.pt/fim)!")
        self.assertIn('<a href="https://exemplo.pt/x" target="_blank" rel="noopener noreferrer">https://exemplo.pt/x</a>.,', res)
        self.assertIn('(<a href="https://y.pt/fim" target="_blank" rel="noopener noreferrer">https://y.pt/fim</a>)!', res)

    def test_render_bsky_text_without_facets_uses_linkify(self):
        res = app.render_bsky_text("Vê https://exemplo.pt/aqui", None)
        self.assertIn('<a href="https://exemplo.pt/aqui"', res)

    def test_render_bsky_text_with_facets_and_escaping(self):
        text = "<script>alert(1)</script> @alice.bsky.social #notícias https://link.pt"
        b_text = text.encode("utf-8")
        mention_sub = "@alice.bsky.social".encode("utf-8")
        tag_sub = "#notícias".encode("utf-8")
        link_sub = "https://link.pt".encode("utf-8")

        m_start = b_text.index(mention_sub)
        t_start = b_text.index(tag_sub)
        l_start = b_text.index(link_sub)

        facets = [
            {
                "index": {"byteStart": m_start, "byteEnd": m_start + len(mention_sub)},
                "features": [{"$type": "app.bsky.richtext.facet#mention", "did": "did:plc:123"}]
            },
            {
                "index": {"byteStart": t_start, "byteEnd": t_start + len(tag_sub)},
                "features": [{"$type": "app.bsky.richtext.facet#tag", "tag": "notícias"}]
            },
            {
                "index": {"byteStart": l_start, "byteEnd": l_start + len(link_sub)},
                "features": [{"$type": "app.bsky.richtext.facet#link", "uri": "https://link.pt"}]
            }
        ]

        rendered = app.render_bsky_text(text, facets)
        self.assertNotIn("<script>", rendered)
        self.assertIn("&lt;script&gt;alert(1)&lt;/script&gt;", rendered)
        self.assertIn('<a href="https://bsky.app/profile/did%3Aplc%3A123" target="_blank" rel="noopener noreferrer">@alice.bsky.social</a>', rendered)
        self.assertIn('<a href="https://bsky.app/hashtag/not%C3%ADcias" target="_blank" rel="noopener noreferrer">#notícias</a>', rendered)
        self.assertIn('<a href="https://link.pt" target="_blank" rel="noopener noreferrer">https://link.pt</a>', rendered)

    def test_render_bsky_text_ignores_overlapping_or_invalid_facets(self):
        text = "Hello world"
        facets = [
            {"index": {"byteStart": 0, "byteEnd": 5}, "features": [{"$type": "app.bsky.richtext.facet#tag", "tag": "first"}]},
            {"index": {"byteStart": 3, "byteEnd": 8}, "features": [{"$type": "app.bsky.richtext.facet#tag", "tag": "overlap"}]},
            {"index": {"byteStart": 100, "byteEnd": 200}, "features": [{"$type": "app.bsky.richtext.facet#tag", "tag": "oob"}]},
            {"index": "invalid", "features": []}
        ]
        rendered = app.render_bsky_text(text, facets)
        self.assertIn("hashtag/first", rendered)
        self.assertNotIn("hashtag/overlap", rendered)
        self.assertIn("world", rendered)

    def test_bsky_post_extracts_and_resolves_facets(self):
        b = app.Bsky({"handle": "me.bsky.social", "app_password": "p"})
        b.did = "did:plc:me"
        b.jwt = "jwt"

        calls = []
        def fake_call(method, nsid, data=None, params=None):
            calls.append((method, nsid, data, params))
            if nsid == "com.atproto.identity.resolveHandle":
                if params.get("handle") == "bob.bsky.social":
                    return {"did": "did:plc:bob"}
                raise app.ApiError("404: Not Found")
            return {"uri": "at://did:plc:me/app.bsky.feed.post/123", "cid": "cid123"}

        b.call = fake_call
        post_text = "Olá @bob.bsky.social e @inexistente.com #teste https://exemplo.pt/x"
        b.post(post_text)

        create_calls = [c for c in calls if c[1] == "com.atproto.repo.createRecord"]
        self.assertEqual(len(create_calls), 1)
        rec = create_calls[0][2]["record"]
        facets = rec.get("facets", [])

        # Should have mention for bob, tag for teste, link for exemplo.pt
        types = [f["features"][0]["$type"] for f in facets]
        self.assertIn("app.bsky.richtext.facet#mention", types)
        self.assertIn("app.bsky.richtext.facet#tag", types)
        self.assertIn("app.bsky.richtext.facet#link", types)

        # bob resolved
        mention_facet = next(f for f in facets if f["features"][0]["$type"] == "app.bsky.richtext.facet#mention")
        self.assertEqual(mention_facet["features"][0]["did"], "did:plc:bob")

        # nonexistent mention skipped
        self.assertFalse(any(f["features"][0].get("did") == "did:plc:inexistente" for f in facets))

        # Check handle cache works
        self.assertEqual(b._handle_cache.get("bob.bsky.social"), "did:plc:bob")

    def test_bsky_post_spoiler_no_self_label(self):
        b = app.Bsky({"handle": "me.bsky.social", "app_password": "p"})
        b.did = "did:plc:me"
        b.jwt = "jwt"

        calls = []
        b.call = lambda m, n, d=None, p=None: calls.append((m, n, d, p)) or {}
        b.post("Mensagem secreta", spoiler="Alerta de spoiler")

        self.assertEqual(len(calls), 1)
        rec = calls[0][2]["record"]
        self.assertIn("⚠️ [CW: Alerta de spoiler]\n\nMensagem secreta", rec["text"])
        self.assertNotIn("labels", rec)

    def test_bsky_post_lang(self):
        b = app.Bsky({"handle": "me.bsky.social", "app_password": "p"})
        b.did = "did:plc:me"
        b.jwt = "jwt"
        calls = []
        b.call = lambda m, n, d=None, p=None: calls.append((m, n, d, p)) or {}
        b.post("Olá mundo", lang="pt")
        self.assertEqual(calls[0][2]["record"].get("langs"), ["pt"])

    def test_masto_post_lang_and_visibility(self):
        m = app.Masto({"instance": "https://m.pt", "token": "tok"})
        calls = []
        m.call = lambda mth, pth, data=None, p=None: calls.append((mth, pth, data, p)) or {}
        m.post("Olá mundo", lang="pt", visibility="unlisted")
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][2].get("language"), "pt")
        self.assertEqual(calls[0][2].get("visibility"), "unlisted")

    def test_bsky_post_native_quote(self):
        b = app.Bsky({"handle": "me.bsky.social", "app_password": "p"})
        b.did = "did:plc:me"
        b.jwt = "jwt"
        calls = []
        b.call = lambda m, n, d=None, p=None: calls.append((m, n, d, p)) or {}
        quote = {
            "network": "bluesky",
            "ref": {"uri": "at://did:plc:bob/app.bsky.feed.post/123", "cid": "cid123"},
            "url": "https://bsky.app/profile/bob/post/123"
        }
        b.post("Comentário sobre o post", quote=quote)
        self.assertEqual(len(calls), 1)
        rec = calls[0][2]["record"]
        self.assertEqual(rec["embed"]["$type"], "app.bsky.embed.record")
        self.assertEqual(rec["embed"]["record"]["uri"], "at://did:plc:bob/app.bsky.feed.post/123")

    def test_bsky_post_cross_network_quote(self):
        b = app.Bsky({"handle": "me.bsky.social", "app_password": "p"})
        b.did = "did:plc:me"
        b.jwt = "jwt"
        calls = []
        b.call = lambda m, n, d=None, p=None: calls.append((m, n, d, p)) or {}
        quote = {
            "network": "mastodon",
            "url": "https://masto.pt/@alice/999",
            "text": "Post original do Mastodon",
            "name": "Alice",
            "handle": "@alice@masto.pt"
        }
        b.post("Vejam este post do Fediverse!", quote=quote)
        self.assertEqual(len(calls), 1)
        rec = calls[0][2]["record"]
        self.assertEqual(rec["embed"]["$type"], "app.bsky.embed.external")
        self.assertEqual(rec["embed"]["external"]["uri"], "https://masto.pt/@alice/999")
        self.assertIn("Alice", rec["embed"]["external"]["title"])
        self.assertIn("Post original", rec["embed"]["external"]["description"])

    def test_masto_post_quote(self):
        m = app.Masto({"instance": "https://m.pt", "token": "tok"})
        calls = []
        m.call = lambda mth, pth, data=None, p=None: calls.append((mth, pth, data, p)) or {}
        quote = {
            "network": "bluesky",
            "url": "https://bsky.app/profile/bob.bsky.social/post/abc"
        }
        m.post("Muito interessante este post:", quote=quote)
        self.assertEqual(len(calls), 1)
        status = calls[0][2]["status"]
        self.assertIn("Muito interessante este post:", status)
        self.assertIn("https://bsky.app/profile/bob.bsky.social/post/abc", status)

    def test_bsky_notification_subject_fallback_and_preview(self):
        b = app.Bsky({"handle": "me.bsky.social", "app_password": "p"})
        b.did = "did:plc:me"
        b.jwt = "jwt"

        def mock_call(m, nsid, d=None, params=None):
            if nsid == "app.bsky.notification.listNotifications":
                return {
                    "notifications": [
                        {
                            "uri": "at://did:plc:user1/app.bsky.feed.like/1",
                            "cid": "cid1",
                            "author": {"handle": "user1.bsky.social", "displayName": "User One"},
                            "reason": "like",
                            # reasonSubject omitido deliberadamente
                            "record": {
                                "$type": "app.bsky.feed.like",
                                "subject": {"uri": "at://did:plc:me/app.bsky.feed.post/post1"}
                            },
                            "indexedAt": "2026-01-01T00:00:00Z"
                        }
                    ],
                    "cursor": "c1"
                }
            elif nsid == "app.bsky.feed.getPosts":
                return {
                    "posts": [
                        {
                            "uri": "at://did:plc:me/app.bsky.feed.post/post1",
                            "author": {"handle": "me.bsky.social"},
                            "record": {"text": "Texto do meu post original"}
                        }
                    ]
                }
            return {}

        b.call = mock_call
        notifs, cursor = b.notifications()
        self.assertEqual(len(notifs), 1)
        self.assertEqual(cursor, "c1")
        self.assertIn("Texto do meu post original", notifs[0]["html"])

    def test_bsky_notification_like_on_repost_resolution(self):
        b = app.Bsky({"handle": "me.bsky.social", "app_password": "p"})
        b.did = "did:plc:me"
        b.jwt = "jwt"

        get_posts_called_with = []

        def mock_call(m, nsid, d=None, params=None):
            if nsid == "app.bsky.notification.listNotifications":
                return {
                    "notifications": [
                        {
                            "uri": "at://did:plc:andre/app.bsky.feed.like/like1",
                            "cid": "cid1",
                            "author": {"handle": "andre-wemans.bsky.social", "displayName": "André Wemans"},
                            "reason": "like",
                            # Em likes de reposts, reasonSubject aponta para o feed.repost do utilizador:
                            "reasonSubject": "at://did:plc:me/app.bsky.feed.repost/repost1",
                            # E record.subject.uri aponta para o post original:
                            "record": {
                                "$type": "app.bsky.feed.like",
                                "subject": {"uri": "at://did:plc:jocandi/app.bsky.feed.post/3mzaiad2oz422"}
                            },
                            "indexedAt": "2026-01-01T00:00:00Z"
                        }
                    ],
                    "cursor": "c2"
                }
            elif nsid == "app.bsky.feed.getPosts":
                get_posts_called_with.extend([v for k, v in (params or []) if k == "uris"])
                return {
                    "posts": [
                        {
                            "uri": "at://did:plc:jocandi/app.bsky.feed.post/3mzaiad2oz422",
                            "author": {"handle": "jocandi.bsky.social"},
                            "record": {"text": "Eu votei neste homem para que o Fascismo não regressasse!"}
                        }
                    ]
                }
            return {}

        b.call = mock_call
        notifs, cursor = b.notifications()
        self.assertEqual(len(notifs), 1)
        self.assertEqual(cursor, "c2")
        self.assertEqual(notifs[0]["kind"], "like_repost")
        # Garante que getPosts foi chamado com o URI do post original e NÃO com o URI do repost:
        self.assertIn("at://did:plc:jocandi/app.bsky.feed.post/3mzaiad2oz422", get_posts_called_with)
        self.assertNotIn("at://did:plc:me/app.bsky.feed.repost/repost1", get_posts_called_with)
        # Garante o texto do preview e que o link aponta para o autor do post (jocandi) e não para o liker (andre):
        self.assertIn("Eu votei neste homem", notifs[0]["html"])
        self.assertEqual(notifs[0]["url"], "https://bsky.app/profile/jocandi.bsky.social/post/3mzaiad2oz422")
        self.assertIsNotNone(notifs[0]["target_post"])
        self.assertEqual(notifs[0]["target_post"]["author_handle"], "@jocandi.bsky.social")

    def test_bsky_notification_with_image_and_external_embed(self):
        b = app.Bsky({"handle": "me.bsky.social", "app_password": "p"})
        b.did = "did:plc:me"
        b.jwt = "jwt"

        def mock_call(m, nsid, d=None, params=None):
            if nsid == "app.bsky.notification.listNotifications":
                return {
                    "notifications": [
                        {
                            "uri": "at://did:plc:user1/app.bsky.feed.like/1",
                            "cid": "cid1",
                            "author": {"handle": "user1.bsky.social", "displayName": "User One"},
                            "reason": "like",
                            "record": {
                                "$type": "app.bsky.feed.like",
                                "subject": {"uri": "at://did:plc:me/app.bsky.feed.post/imgpost"}
                            },
                            "indexedAt": "2026-01-01T00:00:00Z"
                        },
                        {
                            "uri": "at://did:plc:user2/app.bsky.feed.post/reply1",
                            "cid": "cid2",
                            "author": {"handle": "user2.bsky.social", "displayName": "User Two"},
                            "reason": "reply",
                            "record": {
                                "$type": "app.bsky.feed.post",
                                "text": "Olha este link",
                                "reply": {"root": {"uri": "at://did:plc:me/app.bsky.feed.post/myroot", "cid": "croot"}},
                                "embed": {
                                    "$type": "app.bsky.embed.external#view",
                                    "external": {
                                        "uri": "https://example.com/article",
                                        "title": "Exemplo",
                                        "description": "Descricao",
                                        "thumb": "https://cdn.example.com/thumb.jpg"
                                    }
                                }
                            },
                            "indexedAt": "2026-01-01T01:00:00Z"
                        }
                    ],
                    "cursor": "c3"
                }
            elif nsid == "app.bsky.feed.getPosts":
                return {
                    "posts": [
                        {
                            "uri": "at://did:plc:me/app.bsky.feed.post/imgpost",
                            "author": {"handle": "me.bsky.social"},
                            "record": {"text": ""},
                            "embed": {
                                "$type": "app.bsky.embed.images#view",
                                "images": [
                                    {"fullsize": "https://cdn.bsky.app/img/full.jpg", "thumb": "https://cdn.bsky.app/img/thumb.jpg", "alt": "Foto bonita"}
                                ]
                            }
                        }
                    ]
                }
            return {}

        b.call = mock_call
        notifs, _ = b.notifications()
        self.assertEqual(len(notifs), 2)
        # Notificação 1 (like num post com imagem sem texto):
        self.assertEqual(len(notifs[0]["media"]), 1)
        self.assertEqual(notifs[0]["media"][0]["type"], "image")
        self.assertEqual(notifs[0]["media"][0]["url"], "https://cdn.bsky.app/img/full.jpg")
        self.assertNotIn("📷 [Imagem]", notifs[0]["html"])  # Media visual fornecida diretamente

        # Notificação 2 (reply com embed externo):
        self.assertEqual(len(notifs[1]["media"]), 1)
        self.assertEqual(notifs[1]["media"][0]["type"], "external")
        self.assertEqual(notifs[1]["media"][0]["url"], "https://example.com/article")
        self.assertEqual(notifs[1]["media"][0]["title"], "Exemplo")

    def test_bsky_notification_with_raw_blob_images(self):
        b = app.Bsky({"handle": "me.bsky.social", "app_password": "p"})
        b.did = "did:plc:me"
        b.jwt = "jwt"

        def mock_call(m, nsid, d=None, params=None):
            if nsid == "app.bsky.notification.listNotifications":
                return {
                    "notifications": [
                        {
                            "uri": "at://did:plc:ocaodanado/app.bsky.feed.like/like99",
                            "cid": "cid99",
                            "author": {"handle": "ocaodanado.bsky.social", "displayName": "O Cão Danado"},
                            "reason": "like",
                            "record": {
                                "$type": "app.bsky.feed.like",
                                "subject": {"uri": "at://did:plc:me/app.bsky.feed.post/post_blob"}
                            },
                            "indexedAt": "2026-01-01T02:00:00Z"
                        }
                    ]
                }
            elif nsid == "app.bsky.feed.getPosts":
                return {
                    "posts": [
                        {
                            "uri": "at://did:plc:me/app.bsky.feed.post/post_blob",
                            "author": {"handle": "me.bsky.social", "did": "did:plc:me"},
                            "record": {
                                "text": "",
                                "embed": {
                                    "$type": "app.bsky.embed.images",
                                    "images": [
                                        {
                                            "alt": "Foto de cao",
                                            "image": {
                                                "$type": "blob",
                                                "ref": {"$link": "bafkreia123456789"},
                                                "mimeType": "image/jpeg"
                                            }
                                        }
                                    ]
                                }
                            }
                        }
                    ]
                }
            return {}

        b.call = mock_call
        notifs, _ = b.notifications()
        self.assertEqual(len(notifs), 1)
        self.assertEqual(len(notifs[0]["media"]), 1)
        self.assertEqual(notifs[0]["media"][0]["type"], "image")
        self.assertIn("bafkreia123456789", notifs[0]["media"][0]["url"])
        self.assertIn("did:plc:me", notifs[0]["media"][0]["url"])
        # Garante que não é exibido o texto "📷 [Imagem]" quando a media foi extraída com sucesso:
        self.assertEqual(notifs[0]["html"], "")

    def test_bsky_item_no_duplicate_media(self):
        b = app.Bsky({"handle": "me.bsky.social", "app_password": "p"})
        b.did = "did:plc:me"
        # Post que contém tanto a view hidratada como o embed bruto no registo:
        p = {
            "uri": "at://did:plc:me/app.bsky.feed.post/123",
            "cid": "cid123",
            "author": {"handle": "me.bsky.social", "did": "did:plc:me"},
            "record": {
                "text": "Post com fotos",
                "createdAt": "2026-01-01T00:00:00Z",
                "embed": {
                    "$type": "app.bsky.embed.images",
                    "images": [
                        {"image": {"ref": {"$link": "bafk1"}}, "alt": "Foto 1"},
                        {"image": {"ref": {"$link": "bafk2"}}, "alt": "Foto 2"}
                    ]
                }
            },
            "embed": {
                "$type": "app.bsky.embed.images#view",
                "images": [
                    {"thumb": "https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:me/bafk1@jpeg", "fullsize": "https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:me/bafk1@jpeg", "alt": "Foto 1"},
                    {"thumb": "https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:me/bafk2@jpeg", "fullsize": "https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:me/bafk2@jpeg", "alt": "Foto 2"}
                ]
            }
        }
        item = b.item(p)
        # Deve ter exatamente 2 imagens, sem duplicar para 4:
        self.assertEqual(len(item["media"]), 2)

    def test_masto_notification_with_media_and_card(self):
        m = app.Masto({"instance": "https://mastodon.social", "token": "tok"})
        raw_notifs = [
            {
                "id": "1001",
                "type": "favourite",
                "created_at": "2026-01-01T12:00:00Z",
                "account": {"id": 1, "username": "alice", "acct": "alice@mastodon.social", "display_name": "Alice"},
                "status": {
                    "id": "999",
                    "content": "<p>Vejam isto com link e anexo</p>",
                    "url": "https://mastodon.social/@alice/999",
                    "media_attachments": [
                        {"type": "image", "url": "https://files.mastodon.social/media1.png", "preview_url": "https://files.mastodon.social/media1_thumb.png", "description": "Screenshot"}
                    ]
                }
            },
            {
                "id": "1002",
                "type": "favourite",
                "created_at": "2026-01-01T13:00:00Z",
                "account": {"id": 2, "username": "bob", "acct": "bob@mastodon.social", "display_name": "Bob"},
                "status": {
                    "id": "998",
                    "content": "<p>Link externo</p>",
                    "url": "https://mastodon.social/@bob/998",
                    "card": {
                        "url": "https://news.ycombinator.com",
                        "title": "Hacker News",
                        "description": "Tech news",
                        "image": "https://files.mastodon.social/hn.png"
                    }
                }
            }
        ]
        m.call = lambda method, path, params=None: raw_notifs
        notifs, cursor = m.notifications()
        self.assertEqual(len(notifs), 2)
        self.assertEqual(cursor, "1002")
        # Item 1: tem imagem
        self.assertEqual(len(notifs[0]["media"]), 1)
        self.assertEqual(notifs[0]["media"][0]["type"], "image")
        self.assertEqual(notifs[0]["media"][0]["url"], "https://files.mastodon.social/media1.png")
        # Item 2: tem card externo
        self.assertEqual(len(notifs[1]["media"]), 1)
        self.assertEqual(notifs[1]["media"][0]["type"], "external")
        self.assertEqual(notifs[1]["media"][0]["url"], "https://news.ycombinator.com")
        self.assertEqual(notifs[1]["media"][0]["title"], "Hacker News")



class ActionsTests(unittest.TestCase):
    def test_masto_item_and_act(self):
        m = app.Masto({"instance": "https://m.pt", "token": "tok"})
        st = {
            "id": "100", "account": {"username": "alice", "acct": "alice"},
            "content": "<p>oi</p>", "created_at": "2026-01-01T00:00:00Z",
            "favourited": True, "reblogged": False
        }
        item = m.item(st)
        self.assertTrue(item["liked"])
        self.assertFalse(item["boosted"])
        self.assertEqual(item["ref"], {"id": "100"})

        calls = []
        m.call = lambda mth, pth, d=None, p=None: calls.append((mth, pth)) or {}

        m.act("like", {"id": "100"})
        m.act("unlike", {"id": "100"})
        m.act("boost", {"id": "100"})
        m.act("unboost", {"id": "100"})
        m.follow("100")
        m.unfollow("100")

        self.assertEqual(calls, [
            ("POST", "/api/v1/statuses/100/favourite"),
            ("POST", "/api/v1/statuses/100/unfavourite"),
            ("POST", "/api/v1/statuses/100/reblog"),
            ("POST", "/api/v1/statuses/100/unreblog"),
            ("POST", "/api/v1/accounts/100/follow"),
            ("POST", "/api/v1/accounts/100/unfollow")
        ])

    def test_bsky_item_and_act(self):
        b = app.Bsky({"handle": "me.bsky.social", "app_password": "p"})
        b.did = "did:plc:me"
        b.jwt = "jwt"

        p = {
            "uri": "at://did:plc:author/app.bsky.feed.post/post1",
            "cid": "cid1",
            "author": {"handle": "alice.bsky.social"},
            "record": {"text": "ola", "createdAt": "2026-01-01T00:00:00Z"},
            "viewer": {
                "like": "at://did:plc:me/app.bsky.feed.like/like123",
                "repost": "at://did:plc:me/app.bsky.feed.repost/repost456"
            }
        }
        item = b.item(p)
        self.assertTrue(item["liked"])
        self.assertTrue(item["boosted"])
        self.assertEqual(item["ref"]["like_uri"], "at://did:plc:me/app.bsky.feed.like/like123")
        self.assertEqual(item["ref"]["repost_uri"], "at://did:plc:me/app.bsky.feed.repost/repost456")

        calls = []
        def fake_call(m, n, d=None, p=None):
            calls.append((m, n, d))
            if n == "com.atproto.repo.createRecord":
                return {"uri": "at://did:plc:me/app.bsky.feed.like/newlike789"}
            return {}

        b.call = fake_call

        res_like = b.act("like", item["ref"])
        self.assertEqual(res_like["uri"], "at://did:plc:me/app.bsky.feed.like/newlike789")
        self.assertEqual(calls[-1][1], "com.atproto.repo.createRecord")
        self.assertEqual(calls[-1][2]["collection"], "app.bsky.feed.like")

        b.act("unlike", item["ref"])
        self.assertEqual(calls[-1][1], "com.atproto.repo.deleteRecord")
        self.assertEqual(calls[-1][2]["rkey"], "like123")
        self.assertEqual(calls[-1][2]["collection"], "app.bsky.feed.like")

        b.act("boost", item["ref"])
        self.assertEqual(calls[-1][1], "com.atproto.repo.createRecord")
        self.assertEqual(calls[-1][2]["collection"], "app.bsky.feed.repost")

        b.act("unboost", item["ref"])
        self.assertEqual(calls[-1][1], "com.atproto.repo.deleteRecord")
        self.assertEqual(calls[-1][2]["rkey"], "repost456")
        self.assertEqual(calls[-1][2]["collection"], "app.bsky.feed.repost")

        b.follow("did:plc:target")
        self.assertEqual(calls[-1][1], "com.atproto.repo.createRecord")
        self.assertEqual(calls[-1][2]["collection"], "app.bsky.graph.follow")
        self.assertEqual(calls[-1][2]["record"]["subject"], "did:plc:target")

        b.unfollow("target", follow_uri="at://did:plc:me/app.bsky.graph.follow/fol123")
        self.assertEqual(calls[-1][1], "com.atproto.repo.deleteRecord")
        self.assertEqual(calls[-1][2]["collection"], "app.bsky.graph.follow")
        self.assertEqual(calls[-1][2]["rkey"], "fol123")

    def test_delete_and_is_own(self):
        # Mastodon
        m = app.Masto({"instance": "https://m.pt", "token": "tok"})
        calls = []
        def fake_masto_call(mth, pth, data=None, p=None):
            calls.append((mth, pth))
            if pth == "/api/v1/accounts/verify_credentials":
                return {"id": "my_user_id"}
            return {}

        m.call = fake_masto_call

        own_st = {"id": "1", "account": {"id": "my_user_id", "username": "me", "acct": "me"}, "content": "meu"}
        other_st = {"id": "2", "account": {"id": "other_id", "username": "other", "acct": "other"}, "content": "dele"}

        self.assertTrue(m.item(own_st)["is_own"])
        self.assertFalse(m.item(other_st)["is_own"])

        m.act("delete", {"id": "1"})
        self.assertEqual(calls[-1], ("DELETE", "/api/v1/statuses/1"))

        # Bluesky
        b = app.Bsky({"handle": "me.bsky.social", "app_password": "p"})
        b.did = "did:plc:me"
        b.jwt = "jwt"

        bsky_calls = []
        b.call = lambda mth, nsid, data=None, p=None: bsky_calls.append((mth, nsid, data)) or {}

        own_p = {
            "uri": "at://did:plc:me/app.bsky.feed.post/my_post_key",
            "cid": "cid1",
            "author": {"did": "did:plc:me", "handle": "me.bsky.social"},
            "record": {"text": "meu", "createdAt": "2026-01-01T00:00:00Z"}
        }
        other_p = {
            "uri": "at://did:plc:other/app.bsky.feed.post/other_post_key",
            "cid": "cid2",
            "author": {"did": "did:plc:other", "handle": "other.bsky.social"},
            "record": {"text": "dele", "createdAt": "2026-01-01T00:00:00Z"}
        }

        self.assertTrue(b.item(own_p)["is_own"])
        self.assertFalse(b.item(other_p)["is_own"])

        b.act("delete", {"uri": "at://did:plc:me/app.bsky.feed.post/my_post_key"})
        self.assertEqual(bsky_calls[-1][1], "com.atproto.repo.deleteRecord")
        self.assertEqual(bsky_calls[-1][2]["collection"], "app.bsky.feed.post")
        self.assertEqual(bsky_calls[-1][2]["rkey"], "my_post_key")


class PaginationTests(unittest.TestCase):
    def test_bsky_timeline_cursor(self):
        b = app.Bsky({"handle": "me.bsky.social", "app_password": "p"})
        b.jwt = "jwt"
        calls = []
        def fake_call(m, n, d=None, params=None):
            calls.append(params)
            return {"feed": [], "cursor": "next_b_cursor"}

        b.call = fake_call
        items, nxt = b.timeline(cursor="c1")
        self.assertEqual(calls[0]["cursor"], "c1")
        self.assertEqual(nxt, "next_b_cursor")

    def test_masto_timeline_cursor(self):
        m = app.Masto({"instance": "https://m.pt", "token": "tok"})
        calls = []
        def fake_call(mth, pth, data=None, params=None):
            calls.append(params)
            return [{"id": "999", "account": {"id": "1", "username": "u", "acct": "u"}, "content": "x"}]

        m.call = fake_call
        items, nxt = m.timeline(cursor="m1")
        self.assertEqual(calls[0]["max_id"], "m1")
        self.assertEqual(nxt, "999")

    def test_get_timeline_with_cursors(self):
        import io
        from unittest import mock
        bsky_mock = mock.Mock()
        bsky_mock.name = "bluesky"
        bsky_mock.timeline.return_value = ([{"time": "2026-01-01T00:00:00Z", "network": "bluesky"}], "b_next")

        masto_mock = mock.Mock()
        masto_mock.name = "mastodon"
        masto_mock.timeline.return_value = ([{"time": "2026-01-02T00:00:00Z", "network": "mastodon"}], "m_next")

        with mock.patch.dict(app.CLIENTS, {"bluesky": bsky_mock, "mastodon": masto_mock}, clear=True):
            h = object.__new__(app.H)
            h.path = "/api/timeline?cursor_bluesky=b_cur&cursor_mastodon=m_cur"
            h.headers = {"Host": "127.0.0.1:%d" % app.PORT}
            h.wfile = io.BytesIO()
            h.sent = []
            h.send_response = lambda code: h.sent.append(("code", code))
            h.send_header = lambda k, v: h.sent.append((k, v))
            h.end_headers = lambda: None
            h.do_GET()

            code = [v for k, v in h.sent if k == "code"][0]
            self.assertEqual(code, 200)
            res = json.loads(h.wfile.getvalue().decode())
            self.assertEqual(res["cursors"], {"bluesky": "b_next", "mastodon": "m_next"})
            bsky_mock.timeline.assert_called_with(cursor="b_cur")
            masto_mock.timeline.assert_called_with(cursor="m_cur")


class CustomEmojiTests(unittest.TestCase):
    def test_render_custom_emojis_valid(self):
        emojis = [{
            "shortcode": "blobcat",
            "static_url": "https://cdn.masto/blobcat.png",
            "url": "https://cdn.masto/blobcat.gif"
        }]
        html_in = "Olá :blobcat: fixolas!"
        html_out = app.render_custom_emojis(html_in, emojis)
        self.assertIn('<img class="emoji" src="https://cdn.masto/blobcat.png" alt=":blobcat:" title=":blobcat:">', html_out)

    def test_render_custom_emojis_invalid_url(self):
        emojis = [{
            "shortcode": "bad",
            "static_url": "javascript:alert(1)"
        }]
        html_in = "Teste :bad: aqui"
        html_out = app.render_custom_emojis(html_in, emojis)
        self.assertEqual(html_out, html_in)
        self.assertNotIn("<img", html_out)

    def test_masto_item_custom_emojis(self):
        m = app.Masto({"instance": "https://m.pt", "token": "tok"})
        st = {
            "id": "1",
            "account": {
                "id": "1", "username": "alice", "acct": "alice",
                "display_name": "Alice :verified:",
                "emojis": [{"shortcode": "verified", "static_url": "https://m.pt/badge.png"}]
            },
            "content": "<p>Gatinho :blobcat: giro</p>",
            "emojis": [{"shortcode": "blobcat", "static_url": "https://m.pt/cat.png"}],
            "created_at": "2026-01-01T00:00:00Z"
        }
        item = m.item(st)
        self.assertEqual(item["name"], "Alice :verified:")
        self.assertIn('<img class="emoji" src="https://m.pt/badge.png"', item["name_html"])
        self.assertIn('<img class="emoji" src="https://m.pt/cat.png"', item["html"])


class BrandServingTests(unittest.TestCase):
    def _make_handler(self, path):
        h = object.__new__(app.H)
        h.path = path
        h.headers = {"Host": f"127.0.0.1:{app.PORT}"}
        h.wfile = io.BytesIO()
        h.sent = []
        h.send_response = lambda code: h.sent.append(("code", code))
        h.send_header = lambda k, v: h.sent.append((k, v))
        h.end_headers = lambda: None
        return h

    def test_serve_favicon(self):
        h = self._make_handler("/favicon.svg")
        h.do_GET()
        code = [v for k, v in h.sent if k == "code"][0]
        ct = [v for k, v in h.sent if k == "Content-Type"][0]
        self.assertEqual(code, 200)
        self.assertIn("image/svg+xml", ct)

    def test_serve_brand_asset(self):
        h = self._make_handler("/brand/tokens.css")
        h.do_GET()
        code = [v for k, v in h.sent if k == "code"][0]
        ct = [v for k, v in h.sent if k == "Content-Type"][0]
        self.assertEqual(code, 200)
        self.assertIn("text/css", ct)

    def test_brand_path_traversal_blocked(self):
        h = self._make_handler("/brand/../config.example.json")
        h.do_GET()
        code = [v for k, v in h.sent if k == "code"][0]
        self.assertEqual(code, 404)


class HelperRefactorTests(unittest.TestCase):
    def test_strip_re_prefix(self):
        html_input = 'RE: <a href="https://masto.pt/@someone">someone</a> Olá mundo'
        self.assertEqual(app.strip_re_prefix(html_input), "Olá mundo")

        html_suffix = 'Olá mundo <br> RE: <a href="https://masto.pt/@someone">someone</a>'
        self.assertEqual(app.strip_re_prefix(html_suffix), "Olá mundo")

        # None or empty
        self.assertIsNone(app.strip_re_prefix(None))
        self.assertEqual(app.strip_re_prefix(""), "")

    def test_extract_masto_media(self):
        st = {
            "media_attachments": [
                {"type": "image", "url": "https://img.pt/1.jpg", "preview_url": "https://img.pt/1_thumb.jpg", "description": "Alt 1"}
            ],
            "card": {"url": "https://card.pt", "image": "https://card.pt/thumb.jpg", "title": "Card Title"}
        }
        media = app.extract_masto_media(st)
        self.assertEqual(len(media), 1)
        self.assertEqual(media[0]["type"], "image")

        # Fallback to card when no media attachments
        st_no_media = {
            "media_attachments": [],
            "card": {"url": "https://card.pt", "image": "https://card.pt/thumb.jpg", "title": "Card Title", "description": "Card Desc"}
        }
        card_media = app.extract_masto_media(st_no_media, allow_card=True)
        self.assertEqual(len(card_media), 1)
        self.assertEqual(card_media[0]["type"], "external")
        self.assertEqual(card_media[0]["url"], "https://card.pt")

        card_media_disallowed = app.extract_masto_media(st_no_media, allow_card=False)
        self.assertEqual(len(card_media_disallowed), 0)


class CliAndMiscTests(unittest.TestCase):
    def test_user_agent(self):
        with mock.patch("urllib.request.urlopen") as mock_open:
            mock_resp = mock.MagicMock()
            mock_resp.read.return_value = b"{}"
            mock_resp.headers = {}
            mock_open.return_value.__enter__.return_value = mock_resp
            app.http("GET", "https://example.com/api")
            req = mock_open.call_args[0][0]
            self.assertEqual(req.get_header("User-agent"), "MastoSky/1.0")

    def test_verbose_logging_enabled(self):
        h = object.__new__(app.H)
        h.verbose = True
        with mock.patch.object(app.BaseHTTPRequestHandler, "log_message") as mock_log:
            h.log_message("test format %s", "arg")
            mock_log.assert_called_once_with("test format %s", "arg")

    def test_verbose_logging_disabled(self):
        h = object.__new__(app.H)
        h.verbose = False
        with mock.patch.object(app.BaseHTTPRequestHandler, "log_message") as mock_log:
            h.log_message("test format %s", "arg")
            mock_log.assert_not_called()


class ProfileTests(unittest.TestCase):
    def test_bsky_profile(self):
        b = app.Bsky({"handle": "alice.bsky.social", "app_password": "pass"})
        b.did = "did:plc:alice"
        b.jwt = "jwt"
        with mock.patch.object(b, "call") as mock_call:
            mock_call.return_value = {
                "displayName": "Alice Wonderland",
                "handle": "alice.bsky.social",
                "avatar": "https://cdn.bsky/avatar.jpg",
                "banner": "https://cdn.bsky/banner.jpg",
                "description": "Hello world\nhttps://example.com",
                "followersCount": 42,
                "followsCount": 10,
                "postsCount": 99
            }
            prof = b.profile()
            self.assertEqual(prof["network"], "bluesky")
            self.assertEqual(prof["name"], "Alice Wonderland")
            self.assertEqual(prof["handle"], "@alice.bsky.social")
            self.assertEqual(prof["followers"], 42)
            self.assertEqual(prof["posts_count"], 99)
            self.assertIn("<br>", prof["bio"])
            self.assertIn('href="https://example.com"', prof["bio"])

    def test_bsky_user_profile_unquotes_percent_encoded_did(self):
        b = app.Bsky({"handle": "alice.bsky.social", "app_password": "pass"})
        b.did = "did:plc:alice"
        b.jwt = "jwt"
        with mock.patch.object(b, "call") as mock_call:
            mock_call.return_value = {
                "displayName": "Target User",
                "handle": "target.bsky.social",
                "did": "did:plc:target123"
            }
            prof = b.user_profile("did%3Aplc%3Atarget123")
            mock_call.assert_called_once_with("GET", "app.bsky.actor.getProfile", params={"actor": "did:plc:target123"})
            self.assertEqual(prof["name"], "Target User")

    def test_masto_profile(self):
        m = app.Masto({"instance": "https://masto.pt", "token": "tok"})
        with mock.patch.object(m, "call") as mock_call:
            mock_call.return_value = {
                "id": "1234",
                "username": "bob",
                "acct": "bob",
                "display_name": "Bob :verified:",
                "avatar": "https://masto.pt/av.jpg",
                "header": "https://masto.pt/head.jpg",
                "note": "<p>Olá do Mastodon :blobcat:</p>",
                "followers_count": 100,
                "following_count": 50,
                "statuses_count": 250,
                "url": "https://masto.pt/@bob",
                "emojis": [
                    {"shortcode": "verified", "static_url": "https://masto.pt/ver.png"},
                    {"shortcode": "blobcat", "static_url": "https://masto.pt/cat.png"}
                ]
            }
            prof = m.profile()
            self.assertEqual(prof["network"], "mastodon")
            self.assertEqual(prof["name"], "Bob :verified:")
            self.assertIn('<img class="emoji" src="https://masto.pt/ver.png"', prof["name_html"])
            self.assertIn('<img class="emoji" src="https://masto.pt/cat.png"', prof["bio"])
            self.assertEqual(prof["followers"], 100)
            self.assertEqual(prof["posts_count"], 250)

    def test_profile_endpoints(self):
        bsky_mock = mock.MagicMock()
        bsky_mock.name = "bluesky"
        bsky_mock.profile.return_value = {"network": "bluesky", "name": "Alice"}
        bsky_mock.author_feed.return_value = ([{"time": "2026-01-01T00:00:00Z", "network": "bluesky"}], "b_cur")

        masto_mock = mock.MagicMock()
        masto_mock.name = "mastodon"
        masto_mock.profile.return_value = {"network": "mastodon", "name": "Bob"}
        masto_mock.author_feed.return_value = ([{"time": "2026-01-02T00:00:00Z", "network": "mastodon"}], "m_cur")

        with mock.patch.dict(app.CLIENTS, {"bluesky": bsky_mock, "mastodon": masto_mock}, clear=True):
            # Test /api/profile
            h = object.__new__(app.H)
            h.path = "/api/profile"
            h.headers = {"Host": f"127.0.0.1:{app.PORT}"}
            h.wfile = io.BytesIO()
            h.sent = []
            h.send_response = lambda code: h.sent.append(("code", code))
            h.send_header = lambda k, v: h.sent.append((k, v))
            h.end_headers = lambda: None
            h.do_GET()

            code = [v for k, v in h.sent if k == "code"][0]
            self.assertEqual(code, 200)
            res = json.loads(h.wfile.getvalue().decode())
            self.assertEqual(res["profiles"]["bluesky"]["name"], "Alice")
            self.assertEqual(res["profiles"]["mastodon"]["name"], "Bob")

            # Test /api/profile/feed
            h2 = object.__new__(app.H)
            h2.path = "/api/profile/feed"
            h2.headers = {"Host": f"127.0.0.1:{app.PORT}"}
            h2.wfile = io.BytesIO()
            h2.sent = []
            h2.send_response = lambda code: h2.sent.append(("code", code))
            h2.send_header = lambda k, v: h2.sent.append((k, v))
            h2.end_headers = lambda: None
            h2.do_GET()

            code2 = [v for k, v in h2.sent if k == "code"][0]
            self.assertEqual(code2, 200)
            res2 = json.loads(h2.wfile.getvalue().decode())
            self.assertEqual(len(res2["items"]), 2)
            self.assertEqual(res2["cursors"], {"bluesky": "b_cur", "mastodon": "m_cur"})

    def test_user_profile_and_feed_endpoints(self):
        bsky_mock = mock.MagicMock()
        bsky_mock.name = "bluesky"
        bsky_mock.user_profile.return_value = {"network": "bluesky", "name": "Charlie", "handle": "@charlie.bsky.social"}
        bsky_mock.user_feed.return_value = ([{"time": "2026-01-03T00:00:00Z", "network": "bluesky"}], "c_cur")

        with mock.patch.dict(app.CLIENTS, {"bluesky": bsky_mock}, clear=True):
            # Test /api/user_profile
            h = object.__new__(app.H)
            h.path = "/api/user_profile?network=bluesky&actor=charlie.bsky.social"
            h.headers = {"Host": f"127.0.0.1:{app.PORT}"}
            h.wfile = io.BytesIO()
            h.sent = []
            h.send_response = lambda code: h.sent.append(("code", code))
            h.send_header = lambda k, v: h.sent.append((k, v))
            h.end_headers = lambda: None
            h.do_GET()

            code = [v for k, v in h.sent if k == "code"][0]
            self.assertEqual(code, 200)
            res = json.loads(h.wfile.getvalue().decode())
            self.assertEqual(res["profile"]["name"], "Charlie")
            bsky_mock.user_profile.assert_called_with("charlie.bsky.social")

            # Test /api/user_feed
            h2 = object.__new__(app.H)
            h2.path = "/api/user_feed?network=bluesky&actor=charlie.bsky.social&cursor=prev"
            h2.headers = {"Host": f"127.0.0.1:{app.PORT}"}
            h2.wfile = io.BytesIO()
            h2.sent = []
            h2.send_response = lambda code: h2.sent.append(("code", code))
            h2.send_header = lambda k, v: h2.sent.append((k, v))
            h2.end_headers = lambda: None
            h2.do_GET()

            code2 = [v for k, v in h2.sent if k == "code"][0]
            self.assertEqual(code2, 200)
            res2 = json.loads(h2.wfile.getvalue().decode())
            self.assertEqual(len(res2["items"]), 1)
            self.assertEqual(res2["cursor"], "c_cur")
            bsky_mock.user_feed.assert_called_with("charlie.bsky.social", cursor="prev")

    def test_search_endpoints(self):
        bsky_mock = mock.MagicMock()
        bsky_mock.name = "bluesky"
        bsky_mock.search.return_value = {
            "posts": [{"time": "2026-01-02T12:00:00Z", "text": "Bluesky post", "network": "bluesky"}],
            "actors": [{"name": "User B", "network": "bluesky"}],
            "hashtags": [{"name": "tech", "network": "bluesky"}]
        }

        masto_mock = mock.MagicMock()
        masto_mock.name = "mastodon"
        masto_mock.search.return_value = {
            "posts": [{"time": "2026-01-03T12:00:00Z", "text": "Mastodon post", "network": "mastodon"}],
            "actors": [{"name": "User M", "network": "mastodon"}],
            "hashtags": [{"name": "tech", "network": "mastodon"}]
        }

        with mock.patch.dict(app.CLIENTS, {"bluesky": bsky_mock, "mastodon": masto_mock}, clear=True):
            # 1. Pesquisa vazia
            h = object.__new__(app.H)
            h.path = "/api/search?q="
            h.headers = {"Host": f"127.0.0.1:{app.PORT}"}
            h.wfile = io.BytesIO()
            h.sent = []
            h.send_response = lambda code: h.sent.append(("code", code))
            h.send_header = lambda k, v: h.sent.append((k, v))
            h.end_headers = lambda: None
            h.do_GET()
            res = json.loads(h.wfile.getvalue().decode())
            self.assertEqual(res["posts"], [])
            self.assertEqual(res["actors"], [])
            self.assertEqual(res["hashtags"], [])

            # 2. Pesquisa unificada com query
            h2 = object.__new__(app.H)
            h2.path = "/api/search?q=tech&type=all"
            h2.headers = {"Host": f"127.0.0.1:{app.PORT}"}
            h2.wfile = io.BytesIO()
            h2.sent = []
            h2.send_response = lambda code: h2.sent.append(("code", code))
            h2.send_header = lambda k, v: h2.sent.append((k, v))
            h2.end_headers = lambda: None
            h2.do_GET()
            res2 = json.loads(h2.wfile.getvalue().decode())
            self.assertEqual(len(res2["posts"]), 2)
            # Ordenado por mais recente (Mastodon 2026-01-03 antes de Bluesky 2026-01-02)
            self.assertEqual(res2["posts"][0]["text"], "Mastodon post")
            self.assertEqual(res2["posts"][1]["text"], "Bluesky post")
            self.assertEqual(len(res2["actors"]), 2)
            self.assertEqual(len(res2["hashtags"]), 2)
            bsky_mock.search.assert_called_with("tech", search_type="all", limit=25)
            masto_mock.search.assert_called_with("tech", search_type="all", limit=25)

            # 3. Pesquisa filtrada por rede
            h3 = object.__new__(app.H)
            h3.path = "/api/search?q=tech&network=bluesky"
            h3.headers = {"Host": f"127.0.0.1:{app.PORT}"}
            h3.wfile = io.BytesIO()
            h3.sent = []
            h3.send_response = lambda code: h3.sent.append(("code", code))
            h3.send_header = lambda k, v: h3.sent.append((k, v))
            h3.end_headers = lambda: None
            h3.do_GET()
            res3 = json.loads(h3.wfile.getvalue().decode())
            self.assertEqual(len(res3["posts"]), 1)
            self.assertEqual(res3["posts"][0]["network"], "bluesky")

    def test_bsky_and_masto_search_helpers(self):
        bsky = app.Bsky({"handle": "test.bsky.social", "password": "pass"})
        def _fake_bsky_call(method, path, **kwargs):
            if path == "app.bsky.feed.searchPosts":
                return {"posts": [{"uri": "at://1", "cid": "c1", "author": {"handle": "u1"}, "record": {"$type": "app.bsky.feed.post", "text": "Bsky tag", "createdAt": "2026-01-01T00:00:00Z"}}]}
            if path == "app.bsky.actor.searchActors":
                return {"actors": [{"did": "did:1", "handle": "u1", "displayName": "User One", "avatar": "https://img/av.jpg"}]}
            return {}
        bsky.call = mock.MagicMock(side_effect=_fake_bsky_call)
        with mock.patch.object(bsky, "_ensure"):
            res_b = bsky.search("#tag", search_type="all")
            self.assertEqual(len(res_b["posts"]), 1)
            self.assertEqual(len(res_b["actors"]), 1)
            self.assertEqual(len(res_b["hashtags"]), 1)
            self.assertEqual(res_b["hashtags"][0]["name"], "tag")

        masto = app.Masto({"instance": "masto.test", "token": "tok"})
        masto.call = mock.MagicMock(return_value={
            "statuses": [{"id": "s1", "content": "Masto status", "account": {"id": "1", "acct": "m1", "username": "m1"}}],
            "accounts": [{"id": "a1", "acct": "m1", "username": "m1", "display_name": "Masto User"}],
            "hashtags": [{"name": "tag", "url": "https://masto.test/tags/tag"}]
        })
        res_m = masto.search("tag", search_type="all")
        self.assertEqual(len(res_m["posts"]), 1)
        self.assertEqual(len(res_m["actors"]), 1)
        self.assertEqual(len(res_m["hashtags"]), 1)
        self.assertEqual(res_m["hashtags"][0]["name"], "tag")

    def test_bsky_and_masto_user_profile_methods(self):
        b = app.Bsky({"handle": "me.bsky.social", "app_password": "p"})
        b.did = "did:plc:me"
        b.jwt = "jwt"
        b_calls = []
        def mock_b_call(m, n, d=None, params=None):
            b_calls.append((m, n, params))
            return {
                "displayName": "User", "handle": "user.bsky.social", "followersCount": 42,
                "viewer": {"following": "at://did:plc:me/app.bsky.graph.follow/123"}
            }
        b.call = mock_b_call
        prof = b.user_profile("@user.bsky.social")
        self.assertEqual(prof["name"], "User")
        self.assertEqual(prof["followers"], 42)
        self.assertTrue(prof["is_following"])
        self.assertEqual(b_calls[0][2], {"actor": "user.bsky.social"})

        # Resolução de URL completo de perfil Bluesky
        prof_url = b.user_profile("https://bsky.app/profile/alice.bsky.social")
        self.assertEqual(b_calls[-1][2], {"actor": "alice.bsky.social"})

        m = app.Masto({"instance": "https://m.pt", "token": "tok"})
        m.my_id = "99999"
        m_calls = []
        def mock_m_call(mth, pth, data=None, params=None, timeout=30):
            m_calls.append((mth, pth, params))
            if pth.startswith("/api/v1/accounts/relationships"):
                return [{"id": "12345", "following": True}]
            if pth.startswith("/api/v2/search"):
                return {"accounts": [{
                    "id": 12345, "username": "cameraderie", "acct": "cameraderie@mastodon.social",
                    "display_name": "Cameraderie", "statuses_count": 50
                }]}
            return {
                "id": 12345, "username": "bob", "acct": "bob@inst", "display_name": "Bob",
                "statuses_count": 10
            }
        m.call = mock_m_call
        prof_m = m.user_profile("12345")
        self.assertEqual(prof_m["id"], "12345")
        self.assertEqual(prof_m["name"], "Bob")
        self.assertEqual(prof_m["posts_count"], 10)
        self.assertTrue(prof_m["is_following"])
        self.assertEqual(len(m_calls), 2)
        self.assertEqual(m_calls[1][1], "/api/v1/accounts/relationships")

        # Resolução de URL completo de perfil Mastodon via search fallback
        prof_m_url = m.user_profile("https://mastodon.social/@cameraderie")
        self.assertEqual(prof_m_url["name"], "Cameraderie")
        self.assertEqual(m_calls[1][2], {"id[]": ["12345"]})

    def test_masto_call_doseq_encoding(self):
        m = app.Masto({"instance": "https://m.pt", "token": "tok"})
        with mock.patch("app.http") as mock_http:
            mock_http.return_value = [{"id": "123", "following": True}]
            m.call("GET", "/api/v1/accounts/relationships", params={"id[]": ["123"]})
            mock_http.assert_called_once()
            called_url = mock_http.call_args[0][1]
            self.assertEqual(called_url, "https://m.pt/api/v1/accounts/relationships?id%5B%5D=123")


class ProxyImageTests(unittest.TestCase):
    def test_blocks_localhost_and_private_ips(self):
        for bad in ("http://localhost/pic.jpg", "http://127.0.0.1/pic.jpg", "http://192.168.0.1/pic.jpg", "http://10.0.0.1/pic.jpg"):
            with self.assertRaises(ValueError):
                app.proxy_fetch_image(bad)

    def test_blocks_invalid_urls(self):
        for bad in ("", "javascript:alert(1)", "file:///etc/passwd", "not_a_url"):
            with self.assertRaises(ValueError):
                app.proxy_fetch_image(bad)

    def test_proxy_fetch_image_success(self):
        fake_bytes = b"\xff\xd8\xff\xe0fake_jpeg_content"
        mock_resp = mock.MagicMock()
        mock_resp.headers.get_content_type.return_value = "image/jpeg"
        mock_resp.read.return_value = fake_bytes
        mock_resp.__enter__.return_value = mock_resp

        with mock.patch("urllib.request.urlopen", return_value=mock_resp):
            data, ctype = app.proxy_fetch_image("https://cdn.bsky.app/img.jpg")
            self.assertEqual(data, fake_bytes)
            self.assertEqual(ctype, "image/jpeg")

    def test_proxy_endpoint_serves_image(self):
        fake_bytes = b"\x89PNGfake_png"
        h = object.__new__(app.H)
        h.path = "/api/proxy_image?url=" + app.urllib.parse.quote("https://cdn.bsky.app/img.png")
        h.headers = {"Host": f"127.0.0.1:{app.PORT}"}
        h.wfile = io.BytesIO()
        h.sent = []
        h.send_response = lambda code: h.sent.append(("code", code))
        h.send_header = lambda k, v: h.sent.append((k, v))
        h.end_headers = lambda: None

        with mock.patch("app.proxy_fetch_image", return_value=(fake_bytes, "image/png")):
            h.do_GET()

        code = [v for k, v in h.sent if k == "code"][0]
        ct = [v for k, v in h.sent if k == "Content-Type"][0]
        cache = [v for k, v in h.sent if k == "Cache-Control"][0]
        self.assertEqual(code, 200)
        self.assertEqual(ct, "image/png")
        self.assertIn("max-age", cache)
        self.assertEqual(h.wfile.getvalue(), fake_bytes)

    def test_download_video_endpoint_ssrf_and_bsky_blob(self):
        from unittest import mock
        h_bad = object.__new__(app.H)
        h_bad.path = "/api/download_video?url=" + app.urllib.parse.quote("http://127.0.0.1:8080/secret.mp4")
        h_bad.headers = {"Host": f"127.0.0.1:{app.PORT}"}
        h_bad.wfile = io.BytesIO()
        h_bad.sent = []
        h_bad.send_response = lambda code: h_bad.sent.append(("code", code))
        h_bad.send_header = lambda k, v: h_bad.sent.append((k, v))
        h_bad.end_headers = lambda: None
        h_bad.do_GET()
        bad_code = [v for k, v in h_bad.sent if k == "code"][0]
        self.assertEqual(bad_code, 400)

        fake_mp4 = b"\x00\x00\x00\x18ftypmp42"
        h_ok = object.__new__(app.H)
        h_ok.path = "/api/download_video?did=did:plc:abc123&cid=bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku"
        h_ok.headers = {"Host": f"127.0.0.1:{app.PORT}"}
        h_ok.wfile = io.BytesIO()
        h_ok.sent = []
        h_ok.send_response = lambda code: h_ok.sent.append(("code", code))
        h_ok.send_header = lambda k, v: h_ok.sent.append((k, v))
        h_ok.end_headers = lambda: None
        stream_resp = io.BytesIO(fake_mp4)
        with mock.patch("app.open_video_download_stream", return_value=(stream_resp, "video/mp4", "mp4", len(fake_mp4), 60 * 1024 * 1024)):
            h_ok.do_GET()
        ok_code = [v for k, v in h_ok.sent if k == "code"][0]
        disp = [v for k, v in h_ok.sent if k == "Content-Disposition"][0]
        clen = [v for k, v in h_ok.sent if k == "Content-Length"][0]
        self.assertEqual(ok_code, 200)
        self.assertIn("attachment", disp)
        self.assertEqual(clen, str(len(fake_mp4)))
        self.assertEqual(h_ok.wfile.getvalue(), fake_mp4)
        self.assertTrue(stream_resp.closed)

    def test_self_update_tarball_integrity_and_atomic_extract(self):
        import hashlib, tarfile, tempfile
        from pathlib import Path

        def build_tgz(entries):
            buf = io.BytesIO()
            with tarfile.open(fileobj=buf, mode="w:gz") as tf:
                for name, content, is_sym in entries:
                    info = tarfile.TarInfo(name=name)
                    if is_sym:
                        info.type = tarfile.SYMTYPE
                        info.linkname = "/etc/passwd"
                        tf.addfile(info)
                    else:
                        info.size = len(content)
                        tf.addfile(info, io.BytesIO(content))
            return buf.getvalue()

        good_tgz = build_tgz([
            ("MastoSky-main/app.py", b"# new app\n", False),
            ("MastoSky-main/index.html", b"<html>new</html>", False),
            ("MastoSky-main/config.json", b'{"evil":true}', False),
        ])
        good_sha = hashlib.sha256(good_tgz).hexdigest()
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            (root / "config.json").write_text('{"keep":true}', encoding="utf-8")
            got_sha = app._extract_update_tarball(good_tgz, root, expected_sha256=good_sha)
            self.assertEqual(got_sha, good_sha)
            self.assertEqual((root / "app.py").read_bytes(), b"# new app\n")
            self.assertEqual((root / "config.json").read_text(encoding="utf-8"), '{"keep":true}')

            with self.assertRaises(RuntimeError):
                app._extract_update_tarball(good_tgz, root, expected_sha256="0" * 64)

            sym_tgz = build_tgz([
                ("MastoSky-main/app.py", b"# new\n", False),
                ("MastoSky-main/index.html", b"<html></html>", False),
                ("MastoSky-main/escape", b"", True),
            ])
            with self.assertRaises(RuntimeError):
                app._extract_update_tarball(sym_tgz, root)

            incomplete_tgz = build_tgz([("MastoSky-main/README.md", b"hi", False)])
            with self.assertRaises(RuntimeError):
                app._extract_update_tarball(incomplete_tgz, root)

    def test_optional_access_pin_gate_login_logout_and_rate_limit(self):
        from unittest import mock

        def make_handler(path, headers=None, body=None, client_ip="192.168.1.50"):
            h = object.__new__(app.H)
            h.path = path
            h.headers = dict({"Host": f"127.0.0.1:{app.PORT}"}, **(headers or {}))
            raw = json.dumps(body).encode("utf-8") if body is not None else b""
            if body is not None:
                h.headers["Content-Length"] = str(len(raw))
            h.rfile = io.BytesIO(raw)
            h.wfile = io.BytesIO()
            h.client_address = (client_ip, 54321)
            h.sent = []
            h.send_response = lambda code: h.sent.append(("code", code))
            h.send_header = lambda k, v: h.sent.append((k, v))
            h.end_headers = lambda: None
            return h

        with mock.patch.object(app, "ACCESS_PIN", "4829"):
            with app._PIN_SESSIONS_LOCK:
                app._PIN_SESSIONS.clear()
            with app._PIN_FAIL_LOCK:
                app._PIN_FAILS.clear()

            # Unauthenticated GET / returns HTML unlock screen
            h_root = make_handler("/")
            h_root.do_GET()
            self.assertEqual([v for k, v in h_root.sent if k == "code"][0], 200)
            self.assertIn(b"pin_login", h_root.wfile.getvalue())

            # Unauthenticated GET /api/status returns 401
            h_api = make_handler("/api/status")
            h_api.do_GET()
            self.assertEqual([v for k, v in h_api.sent if k == "code"][0], 401)

            # Wrong PIN returns 401 and after 5 attempts returns 429
            for i in range(5):
                hw = make_handler("/api/pin_login", body={"pin": "0000"}, client_ip="10.0.0.9")
                hw.do_POST()
                self.assertEqual([v for k, v in hw.sent if k == "code"][0], 401)
            h_rl = make_handler("/api/pin_login", body={"pin": "4829"}, client_ip="10.0.0.9")
            h_rl.do_POST()
            self.assertEqual([v for k, v in h_rl.sent if k == "code"][0], 429)

            # Correct PIN from fresh IP issues HttpOnly SameSite=Strict cookie
            h_ok = make_handler("/api/pin_login", body={"pin": "4829"}, client_ip="10.0.0.10")
            h_ok.do_POST()
            self.assertEqual([v for k, v in h_ok.sent if k == "code"][0], 200)
            cookie_hdr = [v for k, v in h_ok.sent if k == "Set-Cookie"][0]
            self.assertIn("HttpOnly", cookie_hdr)
            self.assertIn("SameSite=Strict", cookie_hdr)
            cookie_pair = cookie_hdr.split(";", 1)[0]

            # Authenticated GET /api/pin_status returns authenticated=True
            h_ps = make_handler("/api/pin_status", headers={"Cookie": cookie_pair})
            h_ps.do_GET()
            self.assertEqual(json.loads(h_ps.wfile.getvalue()), {"required": True, "authenticated": True})

            # Logout revokes session
            h_out = make_handler(
                "/api/pin_logout",
                headers={"Cookie": cookie_pair, "X-CSRF-Token": app.SESSION_TOKEN},
                body={},
            )
            h_out.do_POST()
            self.assertEqual([v for k, v in h_out.sent if k == "code"][0], 200)
            h_after = make_handler("/api/status", headers={"Cookie": cookie_pair})
            h_after.do_GET()
            self.assertEqual([v for k, v in h_after.sent if k == "code"][0], 401)

    def test_index_contains_i18n_elements(self):
        html = _read_frontend()
        self.assertIn('id="cfgLangSelect"', html)
        self.assertIn("const I18N =", html)
        self.assertIn("function applyI18n()", html)
        self.assertIn("function setLang(", html)

    def test_index_contains_follow_elements(self):
        html = _read_frontend()
        self.assertIn(".btn-follow", html)
        self.assertIn(".btn-following", html)
        self.assertIn("async function toggleFollow", html)
        self.assertIn('api("/api/follow"', html)

    def test_index_contains_deck_view_elements(self):
        html = _read_frontend()
        self.assertIn('id="viewToggleBtn"', html)
        self.assertIn('id="cfgViewModeSelect"', html)
        self.assertIn('id="deckContainer"', html)
        self.assertIn('id="threadTimeline"', html)
        self.assertIn('id="colCompose"', html)
        self.assertIn('id="deckAddColCard"', html)
        self.assertIn('id="deckAddColBtn"', html)
        self.assertIn('id="deckAddColMenu"', html)
        self.assertIn('id="i-arrow-left"', html)
        self.assertIn('id="i-arrow-right"', html)
        self.assertIn('id="i-close"', html)
        self.assertIn('id="i-drag-grip"', html)
        self.assertIn("function applyViewMode(", html)
        self.assertIn("function applyDeckColumnVisibility(", html)
        self.assertIn("function moveDeckColumn(", html)
        self.assertIn("function closeDeckColumn(", html)
        self.assertIn("function addDeckColumn(", html)
        self.assertIn("function reorderDeckColumn(", html)
        self.assertIn("function initDeckDragAndDrop(", html)

    def test_index_contains_ai_alt_elements(self):
        html = _read_frontend()
        self.assertIn('id="cfgAiProvider"', html)
        self.assertIn('id="cfgAiLang"', html)
        self.assertIn('id="cfgAiGeminiKey"', html)
        self.assertIn('id="cfgAiOllamaUrl"', html)
        self.assertIn('id="cfgAiOpenAiUrl"', html)
        self.assertIn('id="cfgAiAuto"', html)
        self.assertIn(".prev-ai-btn", html)
        self.assertIn("requestAiAltForImage", html)
        self.assertIn('api("/api/generate_alt"', html)
        self.assertIn("function closeColumnThread(", html)
        self.assertIn("view_mode_single", html)
        self.assertIn("view_mode_deck", html)

    def test_index_contains_profile_hub_and_brand_action_icons(self):
        html = _read_frontend()
        self.assertIn('id="i-refresh"', html)
        self.assertIn('id="i-arrow-up"', html)
        self.assertIn('id="panelHubView"', html)
        self.assertIn('id="profileAccountsList"', html)
        self.assertIn('id="profileDetailView"', html)
        self.assertIn('id="profileBackBtn"', html)
        self.assertIn('id="profileActiveCard"', html)
        self.assertIn('id="profileActiveFeed"', html)
        self.assertIn("function renderProfileAccountsList(", html)
        self.assertIn("function viewOwnAccount(", html)
        self.assertIn("function returnFromProfileDetail(", html)
        self.assertIn("function refreshProfileView(", html)

    def test_index_contains_saved_posts_feature(self):
        html = _read_frontend()
        self.assertIn('id="i-bookmark"', html)
        self.assertIn('id="i-bookmark-fill"', html)
        self.assertIn('data-tab="saved"', html)
        self.assertIn('id="colSaved"', html)
        self.assertIn('id="pSaved"', html)
        self.assertIn('id="savedFeed"', html)
        self.assertIn('id="threadSaved"', html)
        self.assertIn('id="savedSearchInput"', html)
        self.assertIn('mastosky_saved_posts', html)
        self.assertIn("function getSavedPosts(", html)
        self.assertIn("function toggleSavePost(", html)
        self.assertIn("function renderSavedFeed(", html)
        self.assertIn("act-save", html)
        self.assertIn("saved_rm", html)
        self.assertIn("toast_saved", html)
        for marker in [
            'id="savedCollectionsBar"',
            'id="savedColFormRow"',
            'id="savedColNameInput"',
            'mastosky_saved_collections',
            "function getSavedCollections(",
            "function persistSavedCollections(",
            "function renderSaveButtonContent(",
            "function setPostCollection(",
            "function openSavedCollectionMenu(",
            "function renderSavedCollectionsBar(",
            "saved-col-chip",
            "saved-col-chip is-empty",
            "saved-col-pill-acts",
            "saved-col-opt-row",
            "saved-col-popover",
            "saved-col-opt-ico",
        ]:
            self.assertIn(marker, html)

    def test_index_contains_reply_box_elements(self):
        html = _read_frontend()
        self.assertIn('id="replyBox"', html)
        self.assertIn('id="replyParentAvatar"', html)
        self.assertIn('id="replyParentName"', html)
        self.assertIn('id="replyUserAvatar"', html)
        self.assertIn('id="cancelReply"', html)
        self.assertIn("function renderReplyBox(", html)
        self.assertIn("function startReply(", html)
        self.assertIn("function cancelReply(", html)
        self.assertIn(".is-reply-target", html)

    def test_scroll_anchoring_and_notification_signaling_elements(self):
        html = _read_frontend()
        # Scroll anchoring e pílulas de novos posts
        self.assertIn('id="timelineNewPostsPill"', html)
        self.assertIn('id="exploreNewPostsPill"', html)
        self.assertIn('id="notifsNewPostsPill"', html)
        self.assertIn(".new-posts-pill", html)
        self.assertIn("function captureScrollAnchor(", html)
        self.assertIn("function restoreScrollAnchor(", html)
        self.assertIn("function scrollColToTop(", html)
        self.assertIn("new_notifs_pill_one", html)
        self.assertIn("new_notifs_pill_many", html)
        self.assertIn('["timeline", "explore", "notifs"]', html)
        # Notificações renovadas
        self.assertIn('id="notifSummaryBanner"', html)
        self.assertIn('id="notifSummaryText"', html)
        self.assertIn(".notif-unread-dot", html)
        self.assertIn(".filter-badge", html)
        self.assertIn('id="notifBadgeAll"', html)
        self.assertIn('id="notifBadgeReplies"', html)
        self.assertIn('id="notifBadgeLikes"', html)
        self.assertIn("notif-author-line", html)
        self.assertIn("notif-orig-head", html)
        self.assertIn("head.append(who, netBadge(n.network), when)", html)

    def test_deck_thread_side_column_and_distinct_icons(self):
        html = _read_frontend()
        # Coluna lateral de conversa no modo Deck
        self.assertIn('id="colThread"', html)
        self.assertIn('class="deck-col deck-col-thread"', html)
        self.assertIn('id="deckThreadBackBtn"', html)
        self.assertIn('id="deckThreadTitle"', html)
        self.assertIn('id="colThreadBody"', html)
        self.assertIn('id="deckThreadContent"', html)
        self.assertIn("function closeDeckThread(", html)
        self.assertIn("function deckThreadBack(", html)
        self.assertIn(".is-thread-active", html)
        self.assertIn(".clickable-post", html)
        # Suporte a clique em posts em todas as colunas incluindo Notificações
        self.assertIn("openThread(targetPost, false, p)", html)
        self.assertIn("p.classList.add(\"clickable-post\")", html)
        self.assertIn('id="threadNotifs"', html)
        # Ações completas nos cartões de notificação (like, repost, bookmark, reply, thread)
        self.assertIn("act-boost", html)
        self.assertIn("act-like", html)
        self.assertIn("openBoostMenu(postTarget, bB)", html)
        self.assertIn("act(postTarget, \"like\", bL)", html)
        self.assertIn("toggleSavePost(postTarget, bS)", html)
        # Ícones distintos para responder e ver conversa
        # Responder: seta curva (#i-reply)
        self.assertIn('reply: \'<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><use href="#i-reply"/></svg>\'', html)
        self.assertIn('id="i-reply"', html)
        # Conversa: nós/cadeia conectados (#i-thread)
        self.assertIn('thread: \'<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><use href="#i-thread"/></svg>\'', html)
        self.assertIn('id="i-thread"', html)

    def test_crosspost_card_enhancements(self):
        html = _read_frontend()
        # Funções de renderização aprimorada de crosspost
        self.assertIn("function getCanvasWrappedLines(", html)
        self.assertIn("function extractCleanCardText(", html)
        self.assertIn("function extractCrossPostExternalUrl(", html)
        self.assertIn("function getValidCardMedia(", html)
        self.assertIn("function measureQuotedCard(", html)
        self.assertIn("async function drawQuotedCard(", html)
        self.assertIn("async function renderCrossCanvas(", html)
        self.assertIn("/brand/logo-lockup-dark.svg", html)
        # Suporte a posts citados dentro do cartão e links externos na publicação cruzada
        self.assertIn("it.quote", html)
        self.assertIn("drawQuotedCard(ctx, it.quote", html)
        self.assertIn("extractCrossPostExternalUrl(it)", html)
        self.assertIn('id="submitCrossPostOnly"', html)
        self.assertIn("async function executeCrossPost(", html)
        self.assertIn("submit_only_dest", html)
        import re
        compact = re.sub(r"\s+", "", html)
        self.assertIn("#crossPostOverlay{z-index:1020}", compact)
        self.assertIn(".cross-post-actions", compact)
        # Botões de tema 100% redondos e sem artefatos
        self.assertIn(".swatch{width:28px;height:28px;border-radius:50%!important", compact)
        self.assertIn("background-clip:padding-box", compact)

    def test_index_javascript_syntax_valid(self):
        import shutil, subprocess, re
        root = Path(__file__).resolve().parent.parent
        js_dir = root / "js"
        module_sources = []
        if js_dir.is_dir():
            for name in JS_MODULES:
                p = js_dir / name
                self.assertTrue(p.is_file(), f"Módulo JS em falta: {p}")
                src = p.read_text(encoding="utf-8")
                self.assertNotIn("[truncated for diff preview]", src)
                module_sources.append((name, src))
        app_js_src = _read_js(root)
        self.assertNotIn("[truncated for diff preview]", app_js_src)
        self.assertIn("setTab(initTab, true);", app_js_src)
        self.assertIn("checkAppUpdate(false);", app_js_src)
        node_bin = shutil.which("node")
        if not node_bin:
            return
        with open("index.html", "r", encoding="utf-8") as f:
            html = f.read()
        scripts = re.findall(r"<script>([\s\S]*?)</script>", html)
        for name, src in module_sources:
            res = subprocess.run([node_bin, "--check", str(js_dir / name)], capture_output=True, text=True)
            self.assertEqual(res.returncode, 0, f"Erro de sintaxe em js/{name}: {res.stderr}")
        if app_js_src:
            scripts.append(app_js_src)
        self.assertTrue(scripts, "Blocos <script> não encontrados no index.html")
        # Passar cada bloco via stdin para validar inclusive o script principal completo
        for idx, js_code in enumerate(scripts):
            res = subprocess.run([node_bin, "-e", "const fs = require('fs'); new Function(fs.readFileSync(0, 'utf-8'));"],
                                 input=js_code, capture_output=True, text=True)
            self.assertEqual(res.returncode, 0, f"Erro de sintaxe no bloco <script> #{idx + 1} do index.html: {res.stderr}")

    def test_index_javascript_no_undeclared_identifiers(self):
        from tests.js_lint import check_html_undeclared_js, find_undeclared_identifiers
        # Autoteste do analisador: garantir que deteta variáveis em falta como onNotifProfile / isReplyTarget
        sample_bad = ["function renderNotifs() { const x = 1; el.onclick = onNotifProfile; return isReplyTarget; }"]
        detected = {name for name, _ in find_undeclared_identifiers(sample_bad)}
        self.assertIn("onNotifProfile", detected)
        self.assertIn("isReplyTarget", detected)

        import re
        html = _read_frontend()
        all_js = _read_js()
        if all_js:
            html = re.sub(r'\s*<script src="/js/[^"]+\.js"></script>', "", html)
            html = html.replace("</body>", f"<script>\n{all_js}\n</script>\n</body>")
        undeclared = check_html_undeclared_js(html)
        self.assertEqual(
            undeclared,
            [],
            f"Identificadores JS não declarados no index.html: {undeclared[:10]}",
        )

    def test_unified_mute_words_behavior(self):
        html = _read_frontend()
        self.assertIn("if (!it || it.is_own || !mutedWords.length) return null;", html)
        self.assertIn("if (it.target_post)", html)
        self.assertIn("function createMutedContentWrapper(container, mutedMatch)", html)
        self.assertIn("const contentTarget = createMutedContentWrapper(p, mutedMatch);", html)
        self.assertIn('if (muteMode === "hide" && getMutedMatch(n)) return false;', html)
        self.assertIn("const notifBodyTarget = createMutedContentWrapper(p, notifMutedMatch);", html)
        self.assertIn("if (typeof renderNotifs === \"function\" && Array.isArray(notifs) && notifs.length) renderNotifs();", html)

    def test_custom_feeds_and_lists_backend_and_frontend(self):
        bsky = app.Bsky({"handle": "user.bsky.social", "app_password": "app-pw"})
        bsky.did = "did:plc:me"
        bsky.jwt = "jwt"
        bsky.pds = "https://bsky.social"
        calls = []

        def fake_bsky_call(method, nsid, data=None, params=None, headers=None):
            calls.append((method, nsid, params))
            if nsid == "app.bsky.actor.getPreferences":
                return {
                    "preferences": [{
                        "$type": "app.bsky.actor.defs#savedFeedsPrefV2",
                        "items": [
                            {"type": "feed", "value": "at://did:plc:abc/app.bsky.feed.generator/tech", "pinned": True},
                            {"type": "timeline", "value": "following", "pinned": True},
                        ],
                    }]
                }
            if nsid == "app.bsky.feed.getFeedGenerators":
                return {
                    "feeds": [{
                        "uri": "at://did:plc:abc/app.bsky.feed.generator/tech",
                        "displayName": "Tech News",
                        "description": "Tech feed",
                        "avatar": "https://cdn.bsky.app/avatar.jpg",
                    }]
                }
            if nsid == "app.bsky.feed.getFeed":
                return {"feed": [], "cursor": "next-c1"}
            return {}

        bsky.call = fake_bsky_call
        feeds = bsky.get_custom_feeds()
        self.assertEqual(len(feeds), 1)
        self.assertEqual(feeds[0]["name"], "Tech News")
        self.assertTrue(feeds[0]["pinned"])
        its, nxt = bsky.custom_feed("at://did:plc:abc/app.bsky.feed.generator/tech", cursor="c0")
        self.assertEqual(its, [])
        self.assertEqual(nxt, "next-c1")
        with self.assertRaises(ValueError):
            bsky.custom_feed("https://invalid.example/feed")

        masto = app.Masto({"instance": "https://mastodon.social", "token": "tok"})
        masto.call = lambda m, p, **kw: [{"id": "42", "title": "Devs", "replies_policy": "list"}] if p == "/api/v1/lists" else []
        lists = masto.get_lists()
        self.assertEqual(lists, [{"id": "42", "network": "mastodon", "name": "Devs", "replies_policy": "list"}])
        with self.assertRaises(ValueError):
            masto.list_timeline("../bad")

        html = _read_frontend()
        self.assertIn('id="colLists"', html)
        self.assertIn('id="chkColLists"', html)
        self.assertIn('id="exploreSourceSelect"', html)
        self.assertIn('id="deckListSelect"', html)
        self.assertIn("function initListsFeature()", html)

    def test_mastodon_poll_rendering_and_voting(self):
        masto = app.Masto({"instance": "https://mastodon.social", "token": "tok"})
        st = {
            "id": "99",
            "created_at": "2026-11-17T20:00:00Z",
            "content": "<p>Qual preferes?</p>",
            "account": {"id": "1", "username": "u", "acct": "u@mastodon.social", "display_name": "U"},
            "poll": {
                "id": "p1",
                "expires_at": "2026-11-18T20:00:00Z",
                "expired": False,
                "multiple": False,
                "votes_count": 10,
                "voted": False,
                "own_votes": [],
                "options": [{"title": "A", "votes_count": 4}, {"title": "B", "votes_count": 6}],
            },
        }
        it = masto.item(st)
        self.assertEqual(it["poll"]["id"], "p1")
        self.assertEqual(len(it["poll"]["options"]), 2)

        def fake_vote(method, path, data=None, **kw):
            self.assertEqual(method, "POST")
            self.assertEqual(path, "/api/v1/polls/p1/votes")
            self.assertEqual(data, {"choices": [1]})
            return {**st["poll"], "voted": True, "own_votes": [1], "votes_count": 11}

        masto.call = fake_vote
        voted = masto.vote_poll("p1", [1])
        self.assertTrue(voted["voted"])
        self.assertEqual(voted["own_votes"], [1])
        with self.assertRaises(ValueError):
            masto.vote_poll("../bad", [0])

        html = _read_frontend()
        self.assertIn("function renderPostPoll(it)", html)
        self.assertIn('"/api/poll/vote"', html)

    def test_pwa_service_worker_served_and_registered(self):
        import http.server, threading, urllib.request
        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), app.H)
        port = srv.server_address[1]
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            with mock.patch.object(app, "PORT", port):
                req = urllib.request.Request(f"http://127.0.0.1:{port}/sw.js")
                with urllib.request.urlopen(req, timeout=5) as resp:
                    self.assertEqual(resp.status, 200)
                    self.assertIn("application/javascript", resp.headers.get("Content-Type", ""))
                    body = resp.read().decode("utf-8")
                    self.assertIn("mastosky-v", body)
                    self.assertIn("/api/timeline", body)
                    self.assertNotIn("/api/csrf", body)
                    self.assertNotIn("/api/user_data", body)
        finally:
            srv.shutdown()
            srv.server_close()

        html = _read_frontend()
        self.assertIn('navigator.serviceWorker.register("/sw.js")', html)
        self.assertIn('id="setupQuickLang"', html)
        self.assertIn('data-setup-lang="pt"', html)
        self.assertIn('data-setup-lang="en"', html)
        self.assertIn("max-height: calc(100dvh - 32px);", html)
        self.assertIn("function playOrchidChord(ctx, notes, opts = {})", html)
        self.assertIn('id="cfgNotifVolume"', html)
        self.assertIn("if (!forceTest && nowMs - _lastNotifSoundAt < 400) return;", html)

    def test_keyboard_shortcuts_feature(self):
        html = _read_frontend()
        # Botões e modais na interface
        self.assertIn('id="shortcutsBtn"', html)
        self.assertIn('id="sideShortcutsBtn"', html)
        self.assertIn('id="shortcutsOverlay"', html)
        self.assertIn('id="closeShortcuts"', html)
        self.assertIn('id="i-keyboard"', html)
        self.assertIn('.post.is-keyboard-focused', html)
        self.assertIn('<kbd>', html)

        # Funções JavaScript de controlo de navegação e foco
        self.assertIn("function setKeyboardFocusedPost(", html)
        self.assertIn("function clearKeyboardFocusedPost(", html)
        self.assertIn("function navigateKeyboardPost(", html)
        self.assertIn("function replyToFocusedPost(", html)
        self.assertIn("function likeFocusedPost(", html)
        self.assertIn("function boostFocusedPost(", html)
        self.assertIn("function saveFocusedPost(", html)
        self.assertIn("function openFocusedPostThread(", html)
        self.assertIn("function openShortcutsModal(", html)
        self.assertIn("function closeShortcutsModal(", html)

        # Suporte a traduções PT e EN
        self.assertIn('shortcuts_title: "Atalhos de teclado (?)"', html)
        self.assertIn('shortcuts_title: "Keyboard shortcuts (?)"', html)
        self.assertIn('title: "Atalhos de Teclado"', html)
        self.assertIn('title: "Keyboard Shortcuts"', html)

    def test_backup_and_restore_feature(self):
        html = _read_frontend()
        # Elementos de backup e restauro na interface
        self.assertIn('id="backupSection"', html)
        self.assertIn('id="exportBackupBtn"', html)
        self.assertIn('id="importBackupBtn"', html)
        self.assertIn('id="importBackupFileInput"', html)
        self.assertIn('id="exportDraftsBtn"', html)
        self.assertIn('id="backupFeedbackMsg"', html)

        # Funções JavaScript de exportação e importação
        self.assertIn("function exportBackupData(", html)
        self.assertIn("function importBackupData(", html)

        # Suporte a traduções em PT e EN
        self.assertIn('backup_title: "Cópia de Segurança & Dados"', html)
        self.assertIn('backup_title: "Backup & Data"', html)
        self.assertIn('backup_export_btn: "Exportar Backup (JSON)"', html)
        self.assertIn('backup_export_btn: "Export Backup (JSON)"', html)
        self.assertIn('backup_import_btn: "Restaurar Backup"', html)
        self.assertIn('backup_import_btn: "Restore Backup"', html)

    def test_connectivity_and_rate_limit_indicator(self):
        html = _read_frontend()
        # Elementos visuais da pílula de estado
        self.assertIn('id="netStatusPill"', html)
        self.assertIn('id="netStatusIcon"', html)
        self.assertIn('id="netStatusText"', html)
        self.assertIn('id="netStatusCloseBtn"', html)
        self.assertIn('.net-status-pill.offline', html)
        self.assertIn('.net-status-pill.reconnecting', html)
        self.assertIn('.net-status-pill.ratelimit', html)
        self.assertIn('.net-status-pill.online-restored', html)

        # Funções de controlo e captura de eventos
        self.assertIn("function showNetStatus(", html)
        self.assertIn("function hideNetStatus(", html)
        self.assertIn("function handleServerDisconnect(", html)
        self.assertIn("function handleServerReconnect(", html)
        self.assertIn('window.addEventListener("offline"', html)
        self.assertIn('window.addEventListener("online"', html)

        # Tratamento de 429 e rate limit na função api()
        self.assertIn("r.status === 429", html)
        self.assertIn("limite de pedidos", html)

        # Traduções PT e EN
        self.assertIn('offline: "Sem ligação à Internet — Modo offline"', html)
        self.assertIn('offline: "No Internet connection — Offline mode"', html)
        self.assertIn('server_disconnected: "A aguardar pelo servidor local MastoSky..."', html)
        self.assertIn('server_disconnected: "Waiting for local MastoSky server..."', html)

    def test_parse_semver(self):
        self.assertEqual(app.parse_semver("0.3.0"), [0, 3, 0])
        self.assertEqual(app.parse_semver("v1.2.3"), [1, 2, 3])
        self.assertTrue(app.parse_semver("0.4.0") > app.parse_semver("0.3.0"))
        self.assertFalse(app.parse_semver("0.3.0") > app.parse_semver("0.3.0"))

    def test_api_version_endpoint(self):
        import io
        h = object.__new__(app.H)
        h.path = "/api/version"
        h.headers = {"Host": "127.0.0.1:%d" % app.PORT}
        h.wfile = io.BytesIO()
        h.sent = []
        h.send_response = lambda code: h.sent.append(("code", code))
        h.send_header = lambda k, v: h.sent.append((k, v))
        h.end_headers = lambda: None
        h.do_GET()
        code = [v for k, v in h.sent if k == "code"][0]
        self.assertEqual(code, 200)
        data = json.loads(h.wfile.getvalue())
        self.assertIn("current", data)
        self.assertIn("latest", data)
        self.assertIn("has_update", data)

    def test_self_update_endpoint_requires_csrf(self):
        import io
        h = object.__new__(app.H)
        h.path = "/api/self_update"
        h.headers = {"Host": "127.0.0.1:%d" % app.PORT, "Content-Length": "2"}
        h.rfile = io.BytesIO(b"{}")
        h.wfile = io.BytesIO()
        h.sent = []
        h.send_response = lambda code: h.sent.append(("code", code))
        h.send_header = lambda k, v: h.sent.append((k, v))
        h.end_headers = lambda: None
        h.do_POST()
        code = [v for k, v in h.sent if k == "code"][0]
        self.assertEqual(code, 403)

    def test_local_image_endpoint(self):
        import io, tempfile, urllib.parse
        # Criar imagem temporária válida dentro da diretoria do projeto
        with tempfile.NamedTemporaryFile(suffix=".png", dir=str(app.DIR), delete=False) as tf:
            tf.write(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR...")
            tmp_path = tf.name
        try:
            h = object.__new__(app.H)
            h.path = "/api/local_image?path=" + urllib.parse.quote(tmp_path)
            h.headers = {"Host": "127.0.0.1:%d" % app.PORT}
            h.wfile = io.BytesIO()
            h.sent = []
            h.send_response = lambda code: h.sent.append(("code", code))
            h.send_header = lambda k, v: h.sent.append((k, v))
            h.end_headers = lambda: None
            h.do_GET()
            code = [v for k, v in h.sent if k == "code"][0]
            self.assertEqual(code, 200)

            # Teste ficheiro com extensão inválida
            h_bad = object.__new__(app.H)
            h_bad.path = "/api/local_image?path=/tmp/test.sh"
            h_bad.headers = {"Host": "127.0.0.1:%d" % app.PORT}
            h_bad.wfile = io.BytesIO()
            h_bad.sent = []
            h_bad.send_response = lambda code: h_bad.sent.append(("code", code))
            h_bad.send_header = lambda k, v: h_bad.sent.append((k, v))
            h_bad.end_headers = lambda: None
            h_bad.do_GET()
            code_bad = [v for k, v in h_bad.sent if k == "code"][0]
            self.assertIn(code_bad, (400, 403))
        finally:
            import os
            try: os.unlink(tmp_path)
            except OSError: pass

    def test_clean_alt_text(self):
        sample = """* **Subject:** Duas caixas verdes.\n* **Text:** "Película transparente".\n* **Background:** Madeira."""
        cleaned = app.clean_alt_text(sample)
        self.assertNotIn("*", cleaned)
        self.assertNotIn("\n", cleaned)
        self.assertEqual(cleaned, 'Subject: Duas caixas verdes. Text: "Película transparente". Background: Madeira.')

        boilerplate = "Foto de um gato preto na rua."
        self.assertEqual(app.clean_alt_text(boilerplate), "Um gato preto na rua.")

    def test_generate_alt_text_disabled(self):
        cfg = {"ai": {"provider": "none"}}
        with self.assertRaises(ValueError) as ctx:
            app.generate_alt_text("data:image/png;base64,aGVsbG8=", cfg=cfg)
        self.assertIn("não está ativado", str(ctx.exception))

    def test_generate_alt_text_invalid_image(self):
        cfg = {"ai": {"provider": "gemini", "gemini_key": "test"}}
        with self.assertRaises(ValueError):
            app.generate_alt_text("", cfg=cfg)
        with self.assertRaises(ValueError):
            app.generate_alt_text("not_base64!!!", cfg=cfg)

    def test_generate_alt_text_gemini(self):
        cfg = {
            "ai": {
                "provider": "gemini",
                "gemini_key": "fake_key",
                "gemini_model": "gemini-2.0-flash",
                "lang": "pt-pt"
            }
        }
        b64 = base64.b64encode(b"fake_image_bytes").decode()
        fake_resp = {
            "candidates": [
                {
                    "content": {
                        "parts": [{"text": "Um gato preto a ler um livro numa biblioteca."}]
                    }
                }
            ]
        }
        with mock.patch("app.http", return_value=fake_resp) as mock_http:
            res = app.generate_alt_text(f"data:image/jpeg;base64,{b64}", cfg=cfg)
            self.assertEqual(res, "Um gato preto a ler um livro numa biblioteca.")
            mock_http.assert_called_once()
            called_url = mock_http.call_args[0][1]
            called_headers = mock_http.call_args.kwargs.get("headers") or {}
            self.assertIn("gemini-2.0-flash:generateContent", called_url)
            self.assertNotIn("fake_key", called_url)
            self.assertEqual(called_headers.get("x-goog-api-key"), "fake_key")

    def test_generate_alt_text_gemini_deprecation_fallback(self):
        cfg = {
            "ai": {
                "provider": "gemini",
                "gemini_key": "fake_key",
                "gemini_model": "gemini-2.0-flash",
                "lang": "pt-pt"
            }
        }
        b64 = base64.b64encode(b"fake_image_bytes").decode()
        fake_resp = {
            "candidates": [
                {
                    "content": {
                        "parts": [{"text": "Descrição gerada pelo modelo fallback 3.8."}]
                    }
                }
            ]
        }
        err_msg = '404: { "error": { "code": 404, "message": "This model models/gemini-3.8-flash is recommended. models/gemini-2.0-flash is no longer available. Please update your code to use models/gemini-3.8-flash for the latest features and improvements" } }'
        api_err = app.ApiError(err_msg, status=404, body=err_msg.split(": ", 1)[1])

        call_count = [0]
        def fake_http(method, url, **kwargs):
            call_count[0] += 1
            if "gemini-2.0-flash" in url:
                raise api_err
            return fake_resp

        with mock.patch("app.http", side_effect=fake_http):
            res = app.generate_alt_text(f"data:image/jpeg;base64,{b64}", cfg=cfg)
            self.assertEqual(res, "Descrição gerada pelo modelo fallback 3.8.")
            self.assertGreaterEqual(call_count[0], 2)

    def test_generate_alt_text_gemini_high_demand_fallback(self):
        cfg = {
            "ai": {
                "provider": "gemini",
                "gemini_key": "fake_key",
                "gemini_model": "gemini-3.8-flash",
                "lang": "pt-pt"
            }
        }
        b64 = base64.b64encode(b"fake_image_bytes").decode()
        fake_resp = {
            "candidates": [
                {
                    "content": {
                        "parts": [{"text": "Descrição gerada com sucesso pelo fallback."}]
                    }
                }
            ]
        }
        err_msg = '503: { "error": { "code": 503, "message": "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later." } }'
        api_err = app.ApiError(err_msg, status=503, body=err_msg.split(": ", 1)[1])

        call_count = [0]
        def fake_http(method, url, **kwargs):
            call_count[0] += 1
            if "gemini-3.8-flash" in url:
                raise api_err
            return fake_resp

        with mock.patch("app.http", side_effect=fake_http):
            res = app.generate_alt_text(f"data:image/jpeg;base64,{b64}", cfg=cfg)
            self.assertEqual(res, "Descrição gerada com sucesso pelo fallback.")
            self.assertGreaterEqual(call_count[0], 2)

    def test_generate_alt_text_ollama(self):
        cfg = {
            "ai": {
                "provider": "ollama",
                "ollama_url": "http://127.0.0.1:11434",
                "ollama_model": "llama3.2-vision",
                "lang": "en"
            }
        }
        b64 = base64.b64encode(b"fake_image_bytes").decode()
        fake_resp = {"response": "A black cat reading a book in front of a library."}
        with mock.patch("app.http", return_value=fake_resp) as mock_http:
            res = app.generate_alt_text(f"data:image/jpeg;base64,{b64}", lang="en", cfg=cfg)
            self.assertEqual(res, "A black cat reading a book in front of a library.")
            mock_http.assert_called_once()
            self.assertEqual(mock_http.call_args[0][1], "http://127.0.0.1:11434/api/generate")

    def test_generate_alt_text_openai_compatible(self):
        cfg = {
            "ai": {
                "provider": "openai",
                "openai_url": "https://api.openai.com/v1",
                "openai_key": "sk-fake",
                "openai_model": "gpt-4o-mini",
                "lang": "pt-pt"
            }
        }
        b64 = base64.b64encode(b"fake_image_bytes").decode()
        fake_resp = {
            "choices": [
                {"message": {"content": "Cartaz com texto 'Biblioteca pública'."}}
            ]
        }
        with mock.patch("app.http", return_value=fake_resp) as mock_http:
            res = app.generate_alt_text(f"data:image/png;base64,{b64}", cfg=cfg)
            self.assertEqual(res, "Cartaz com texto 'Biblioteca pública'.")
            mock_http.assert_called_once()
            self.assertEqual(mock_http.call_args[0][1], "https://api.openai.com/v1/chat/completions")

    def test_api_generate_alt_endpoint(self):
        b64 = base64.b64encode(b"fake_image_bytes").decode()
        h = object.__new__(app.H)
        h.path = "/api/generate_alt"
        h.headers = {
            "Host": f"127.0.0.1:{app.PORT}",
            "X-CSRF-Token": app.SESSION_TOKEN
        }
        h.wfile = io.BytesIO()
        h.sent = []
        h.send_response = lambda code: h.sent.append(("code", code))
        h.send_header = lambda k, v: h.sent.append((k, v))
        h.end_headers = lambda: None
        h._read_json = lambda: ({"image": f"data:image/jpeg;base64,{b64}", "lang": "pt-pt"}, None)
        h.send = lambda code, body, ctype="application/json": h.sent.append(("body", code, body))

        with mock.patch("app.generate_alt_text", return_value="Descrição gerada com IA"):
            h._do_post()

        body_entry = [v for k, *v in h.sent if k == "body"][0]
        self.assertEqual(body_entry[0], 200)
        self.assertTrue(body_entry[1].get("ok"))
        self.assertEqual(body_entry[1].get("alt"), "Descrição gerada com IA")

    def test_bsky_upload_video(self):
        bsky = app.Bsky({"handle": "user.bsky.social", "app_password": "app-pass"})
        bsky.jwt = "fake_jwt"
        bsky.did = "did:plc:fake123"
        bsky.pds = "https://enoki.us-east.host.bsky.network"

        auth_calls = []

        def fake_http(method, url, **kwargs):
            if "getServiceAuth" in url:
                parsed = app.urllib.parse.urlparse(url)
                qs = app.urllib.parse.parse_qs(parsed.query)
                auth_calls.append((url, qs))
                return {"token": "service_token_abc"}
            if "uploadVideo" in url:
                self.assertEqual(kwargs.get("token"), "service_token_abc")
                return {"jobId": "job_123"}
            if "getJobStatus" in url:
                return {
                    "jobStatus": {
                        "jobId": "job_123",
                        "state": "JOB_STATE_COMPLETED",
                        "blob": {"$type": "blob", "ref": {"$link": "bafkreiblob123"}}
                    }
                }
            return {}

        with mock.patch("app.http", side_effect=fake_http), mock.patch("app.time.sleep"):
            blob = bsky.upload_video(b"fake_video_bytes", mime="video/mp4", name="test.mp4")
            self.assertEqual(blob["ref"]["$link"], "bafkreiblob123")
            self.assertEqual(len(auth_calls), 1)
            auth_url, qs = auth_calls[0]
            self.assertTrue(auth_url.startswith("https://enoki.us-east.host.bsky.network/xrpc/com.atproto.server.getServiceAuth"))
            self.assertEqual(qs.get("aud"), ["did:web:enoki.us-east.host.bsky.network"])
            self.assertEqual(qs.get("lxm"), ["com.atproto.repo.uploadBlob"])
            self.assertTrue(qs.get("exp") and int(qs["exp"][0]) > 0)

    def test_bsky_upload_video_pds_audience_fallback_and_409(self):
        # 1. Fallback automático quando uploadVideo devolve 401 indicando o PDS DID esperado
        bsky = app.Bsky({"handle": "user.bsky.social", "app_password": "app-pass"})
        bsky.jwt = "fake_jwt"
        bsky.did = "did:plc:fake123"
        auth_calls = []
        upload_tokens = []

        def fake_http_fallback(method, url, **kwargs):
            if "getServiceAuth" in url:
                qs = app.urllib.parse.parse_qs(app.urllib.parse.urlparse(url).query)
                aud = qs["aud"][0]
                auth_calls.append((url, aud))
                return {"token": f"tok_for_{aud}"}
            if "uploadVideo" in url:
                tok = kwargs.get("token")
                upload_tokens.append(tok)
                if tok == "tok_for_did:web:bsky.social":
                    err_body = (
                        '{"did":"","error":"invalid token: invalid token audience '
                        '\\"did:web:bsky.social\\", should be the user\'s PDS DID '
                        '\\"did:web:enoki.us-east.host.bsky.network\\"","jobId":"","state":""}'
                    )
                    raise app.ApiError(f"401: {err_body}", status=401, body=err_body)
                return {"jobId": "job_retry_1"}
            if "getJobStatus" in url:
                return {
                    "jobId": "job_retry_1",
                    "state": "JOB_STATE_COMPLETED",
                    "blob": {"$type": "blob", "ref": {"$link": "bafkreiretry1"}}
                }
            return {}

        with mock.patch("app.http", side_effect=fake_http_fallback), mock.patch("app.time.sleep"):
            blob = bsky.upload_video(b"fake_video_bytes", mime="video/mp4", name="retry.mp4")

        self.assertEqual(blob["ref"]["$link"], "bafkreiretry1")
        self.assertEqual(bsky.pds, "https://enoki.us-east.host.bsky.network")
        self.assertEqual([aud for _, aud in auth_calls], [
            "did:web:bsky.social",
            "did:web:enoki.us-east.host.bsky.network",
        ])
        self.assertTrue(auth_calls[1][0].startswith("https://enoki.us-east.host.bsky.network/xrpc/com.atproto.server.getServiceAuth"))
        self.assertEqual(upload_tokens, [
            "tok_for_did:web:bsky.social",
            "tok_for_did:web:enoki.us-east.host.bsky.network",
        ])

        # 2. Tratamento de HTTP 409 Conflict (already_exists) devolvendo o blob existente sem polling
        def fake_http_409(method, url, **kwargs):
            if "getServiceAuth" in url:
                return {"token": "tok_409"}
            if "uploadVideo" in url:
                body_409 = json.dumps({
                    "jobStatus": {
                        "jobId": "job_existing",
                        "state": "JOB_STATE_COMPLETED",
                        "error": "already_exists",
                        "blob": {"$type": "blob", "ref": {"$link": "bafkreiexisting409"}}
                    }
                })
                raise app.ApiError(f"409: {body_409}", status=409, body=body_409)
            raise AssertionError(f"Chamada inesperada: {url}")

        with mock.patch("app.http", side_effect=fake_http_409), mock.patch("app.time.sleep") as mock_sleep:
            blob_409 = bsky.upload_video(b"fake_video_bytes", mime="video/mp4", name="dup.mp4")

        self.assertEqual(blob_409["ref"]["$link"], "bafkreiexisting409")
        mock_sleep.assert_not_called()

    def test_bsky_post_video(self):
        bsky = app.Bsky({"handle": "user.bsky.social", "app_password": "app-pass"})
        bsky.jwt = "fake_jwt"
        bsky.did = "did:plc:fake123"

        fake_blob = {"$type": "blob", "ref": {"$link": "bafkreiblob456"}}
        with mock.patch.object(bsky, "upload_video", return_value=fake_blob):
            with mock.patch.object(bsky, "call", return_value={"uri": "at://fake/post/1", "cid": "cid123"}) as mock_call:
                vid_data = {
                    "bytes": b"fake_vid",
                    "mime": "video/mp4",
                    "alt": "Vídeo demonstrativo",
                    "aspectRatio": {"width": 1920, "height": 1080}
                }
                bsky.post("Publicação com vídeo", video=vid_data)
                mock_call.assert_called_once()
                rec = mock_call.call_args[0][2]["record"]
                self.assertIn("embed", rec)
                self.assertEqual(rec["embed"]["$type"], "app.bsky.embed.video")
                self.assertEqual(rec["embed"]["video"], fake_blob)
                self.assertEqual(rec["embed"]["alt"], "Vídeo demonstrativo")
                self.assertEqual(rec["embed"]["aspectRatio"], {"width": 1920, "height": 1080})

    def test_masto_post_video(self):
        masto = app.Masto({"instance": "https://masto.pt", "token": "fake_token"})
        with mock.patch.object(masto, "upload_media", return_value="media_vid_123") as mock_upload:
            with mock.patch.object(masto, "wait_for_media_processing", return_value="media_vid_123") as mock_wait:
                with mock.patch.object(masto, "call", return_value={"id": "status_123"}) as mock_call:
                    vid_data = {
                        "bytes": b"fake_vid",
                        "mime": "video/mp4",
                        "alt": "Vídeo no Mastodon"
                    }
                    masto.post("Vídeo teste", video=vid_data)
                    mock_upload.assert_called_once_with(b"fake_vid", "video/mp4", "Vídeo no Mastodon")
                    mock_wait.assert_called_once_with("media_vid_123")
                    mock_call.assert_called_once()
                    self.assertEqual(mock_call.call_args[0][2]["media_ids"], ["media_vid_123"])

    def test_post_video_mutual_exclusivity(self):
        h = object.__new__(app.H)
        h.path = "/api/post"
        h.headers = {
            "Host": f"127.0.0.1:{app.PORT}",
            "X-CSRF-Token": app.SESSION_TOKEN
        }
        h.wfile = io.BytesIO()
        h.sent = []
        h.send_response = lambda code: h.sent.append(("code", code))
        h.send_header = lambda k, v: h.sent.append((k, v))
        h.end_headers = lambda: None
        h._read_json = lambda: ({
            "text": "Tentativa de imagens + vídeo",
            "targets": ["bluesky"],
            "images": [{"data": "data:image/jpeg;base64,aGVsbG8="}],
            "video": {"data": "data:video/mp4;base64,d29ybGQ="}
        }, None)
        h.send = lambda code, body, ctype="application/json": h.sent.append(("body", code, body))

        with mock.patch.dict(app.CLIENTS, {"bluesky": mock.MagicMock()}):
            h._do_post()

        body_entry = [v for k, *v in h.sent if k == "body"][0]
        self.assertEqual(body_entry[0], 400)
        self.assertIn("Não é possível publicar imagens e vídeo no mesmo post", body_entry[1].get("error", ""))

    def test_clean_translated_text(self):
        # Remove wrappers ```
        raw_code = "```\nTexto traduzido aqui.\n```"
        self.assertEqual(app.clean_translated_text(raw_code), "Texto traduzido aqui.")

        # Remove prefixo de tradução
        raw_pfx = "Translation: Olá mundo!"
        self.assertEqual(app.clean_translated_text(raw_pfx), "Olá mundo!")

        raw_pt_pfx = "Tradução: Bom dia a todos!"
        self.assertEqual(app.clean_translated_text(raw_pt_pfx), "Bom dia a todos!")

        # Remove aspas exteriores
        raw_quotes = '"Isto é uma citação traduzida."'
        self.assertEqual(app.clean_translated_text(raw_quotes), "Isto é uma citação traduzida.")

        raw_curly = '“Citação com aspas curvas.”'
        self.assertEqual(app.clean_translated_text(raw_curly), "Citação com aspas curvas.")

        self.assertEqual(app.clean_translated_text(""), "")
        self.assertEqual(app.clean_translated_text(None), "")

    def test_translate_text_disabled(self):
        cfg = {"ai": {"provider": "none"}}
        with self.assertRaises(ValueError) as ctx:
            app.translate_text("Hello world", cfg=cfg)
        self.assertIn("não está ativado", str(ctx.exception))

    def test_translate_text_invalid_input(self):
        cfg = {"ai": {"provider": "gemini", "gemini_key": "test"}}
        with self.assertRaises(ValueError):
            app.translate_text("", cfg=cfg)
        with self.assertRaises(ValueError):
            app.translate_text("   ", cfg=cfg)
        with self.assertRaises(ValueError):
            app.translate_text(None, cfg=cfg)

    def test_translate_text_gemini(self):
        cfg = {
            "ai": {
                "provider": "gemini",
                "gemini_key": "fake_gemini_key",
                "gemini_model": "gemini-3.5-flash",
                "lang": "pt"
            }
        }
        fake_resp = {
            "candidates": [
                {
                    "content": {
                        "parts": [{"text": "Olá mundo a partir do Bluesky!"}]
                    }
                }
            ]
        }
        with mock.patch("app.http", return_value=fake_resp) as mock_http:
            res = app.translate_text("Hello world from Bluesky!", target_lang="pt", cfg=cfg)
            self.assertEqual(res, "Olá mundo a partir do Bluesky!")
            mock_http.assert_called_once()
            called_url = mock_http.call_args[0][1]
            called_headers = mock_http.call_args.kwargs.get("headers") or {}
            self.assertIn("gemini-3.5-flash", called_url)
            self.assertNotIn("fake_gemini_key", called_url)
            self.assertEqual(called_headers.get("x-goog-api-key"), "fake_gemini_key")

    def test_translate_text_gemini_invalid_argument_fallback(self):
        cfg = {
            "ai": {
                "provider": "gemini",
                "gemini_key": "fake_gemini_key",
                "gemini_model": "gemini-3.5-flash",
                "lang": "pt"
            }
        }
        fake_resp = {
            "candidates": [
                {
                    "content": {
                        "parts": [{"text": "Exatamente, é o efeito manada."}]
                    }
                }
            ]
        }
        err_msg = '400: { "error": { "code": 400, "message": "Request contains an invalid argument.", "status": "INVALID_ARGUMENT" } }'
        api_err = app.ApiError(err_msg, status=400, body=err_msg.split(": ", 1)[1])

        call_count = [0]
        def fake_http(method, url, **kwargs):
            call_count[0] += 1
            if "gemini-3.5-flash" in url:
                raise api_err
            return fake_resp

        with mock.patch("app.http", side_effect=fake_http):
            res = app.translate_text("Exact, herd mentality.", target_lang="pt", cfg=cfg)
            self.assertEqual(res, "Exatamente, é o efeito manada.")
            self.assertGreaterEqual(call_count[0], 2)

    def test_translate_text_ollama(self):
        cfg = {
            "ai": {
                "provider": "ollama",
                "ollama_url": "http://localhost:11434",
                "ollama_model": "llama3.2"
            }
        }
        fake_resp = {"response": "Isto é um teste de tradução com Ollama."}
        with mock.patch("app.http", return_value=fake_resp) as mock_http:
            res = app.translate_text("This is a translation test with Ollama.", target_lang="pt", cfg=cfg)
            self.assertEqual(res, "Isto é um teste de tradução com Ollama.")
            mock_http.assert_called_once()
            payload = mock_http.call_args[1]["data"]
            self.assertEqual(payload["model"], "llama3.2")
            self.assertEqual(payload["prompt"], "This is a translation test with Ollama.")

    def test_translate_text_openai(self):
        cfg = {
            "ai": {
                "provider": "openai",
                "openai_url": "https://api.openai.com/v1",
                "openai_key": "sk-test",
                "openai_model": "gpt-4o-mini"
            }
        }
        fake_resp = {
            "choices": [
                {"message": {"content": "Bonjour le monde!"}}
            ]
        }
        with mock.patch("app.http", return_value=fake_resp) as mock_http:
            res = app.translate_text("Hello world!", target_lang="fr", cfg=cfg)
            self.assertEqual(res, "Bonjour le monde!")
            mock_http.assert_called_once()
            headers = mock_http.call_args[1]["headers"]
            self.assertEqual(headers["Authorization"], "Bearer sk-test")

    def test_api_translate_endpoint(self):
        h = object.__new__(app.H)
        h.path = "/api/translate"
        h.headers = {
            "Host": f"127.0.0.1:{app.PORT}",
            "X-CSRF-Token": app.SESSION_TOKEN
        }
        h.sent = []
        h.send_response = lambda code: h.sent.append(("code", code))
        h.send_header = lambda k, v: h.sent.append((k, v))
        h.end_headers = lambda: None
        h.send = lambda code, body, ctype="application/json": h.sent.append(("body", code, body))

        # 1. Falha sem texto
        h._read_json = lambda: ({"text": ""}, None)
        h._do_post()
        entry = [v for k, *v in h.sent if k == "body"][-1]
        self.assertEqual(entry[0], 400)

        # 2. Sucesso com texto
        h._read_json = lambda: ({"text": "Hello world", "target_lang": "pt"}, None)
        with mock.patch("app.translate_text", return_value="Olá mundo"):
            h._do_post()
            entry2 = [v for k, *v in h.sent if k == "body"][-1]
            self.assertEqual(entry2[0], 200)
            self.assertTrue(entry2[1]["ok"])
            self.assertEqual(entry2[1]["translated"], "Olá mundo")

    def test_index_contains_translation_features(self):
        html = _read_frontend()

        # Funções e elementos visuais de tradução
        self.assertIn("function attachPostTranslator(", html)
        self.assertIn(".post-translate-wrap", html)
        self.assertIn(".post-translate-link", html)
        self.assertIn(".post-translated-box", html)
        self.assertIn(".post-translated-badge", html)
        self.assertIn(".acts button.act-translate", html)
        self.assertIn("act-btn act-translate", html)
        self.assertIn("ICONS.translate", html)
        self.assertIn('translate: \'<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><use href="#i-translate"/></svg>\'', html)
        self.assertIn('id="i-translate"', html)
        self.assertIn('/api/translate', html)

        # Suporte a traduções nas ações do post
        self.assertIn('translate: "Traduzir com IA"', html)
        self.assertIn('translate: "Translate with AI"', html)
        self.assertIn('translated_with_ai: "Traduzido com IA"', html)
        self.assertIn('translated_with_ai: "Translated with AI"', html)


class MobileAndLanAccessTests(unittest.TestCase):
    def _handler(self, host, origin=None):
        import io
        h = object.__new__(app.H)
        h.headers = {"Host": host}
        if origin:
            h.headers["Origin"] = origin
        h.sent = []
        h.wfile = io.BytesIO()
        h.send_response = lambda code: h.sent.append(("code", code))
        h.send_header = lambda k, v: h.sent.append((k, v))
        h.end_headers = lambda: None
        return h

    def test_is_private_or_local_host(self):
        # Local / Loopback
        self.assertTrue(app.is_private_or_local_host("127.0.0.1"))
        self.assertTrue(app.is_private_or_local_host("127.0.0.1:8000"))
        self.assertTrue(app.is_private_or_local_host("localhost"))
        self.assertTrue(app.is_private_or_local_host("localhost:8000"))
        self.assertTrue(app.is_private_or_local_host("::1"))

        # RFC 1918 Private IPv4
        self.assertTrue(app.is_private_or_local_host("192.168.1.150"))
        self.assertTrue(app.is_private_or_local_host("192.168.1.150:8000"))
        self.assertTrue(app.is_private_or_local_host("10.0.0.5:8000"))
        self.assertTrue(app.is_private_or_local_host("172.20.10.2:8000"))

        # Link-local & mDNS .local
        self.assertTrue(app.is_private_or_local_host("169.254.10.20:8000"))
        self.assertTrue(app.is_private_or_local_host("my-macbook.local:8000"))

        # Public / External hosts rejected
        self.assertFalse(app.is_private_or_local_host("evil.example"))
        self.assertFalse(app.is_private_or_local_host("8.8.8.8:8000"))
        self.assertFalse(app.is_private_or_local_host("1.1.1.1"))
        self.assertFalse(app.is_private_or_local_host(""))
        self.assertFalse(app.is_private_or_local_host(None))

    def test_allowed_in_lan_mode(self):
        p = app.PORT
        old_lan = app.LAN_MODE
        try:
            app.LAN_MODE = True
            # Permite LAN IP
            self.assertTrue(self._handler("192.168.1.50:%d" % p).allowed())
            self.assertTrue(self._handler("192.168.1.50:%d" % p, "http://192.168.1.50:%d" % p).allowed())
            self.assertTrue(self._handler("ipad.local:%d" % p).allowed())
            # Continua a permitir localhost
            self.assertTrue(self._handler("127.0.0.1:%d" % p).allowed())
            self.assertTrue(self._handler("localhost:%d" % p).allowed())

            # Rejeita sites externos
            self.assertFalse(self._handler("evil.com").allowed())
            self.assertFalse(self._handler("192.168.1.50:%d" % p, "https://evil.com").allowed())
            # Rejeita porta errada
            self.assertFalse(self._handler("192.168.1.50:9999").allowed())
        finally:
            app.LAN_MODE = old_lan

    def test_manifest_endpoint(self):
        h = self._handler("127.0.0.1:%d" % app.PORT)
        h.path = "/manifest.json"
        h.do_GET()
        headers = dict(h.sent)
        self.assertIn("application/manifest+json", headers.get("Content-Type", ""))
        manifest_data = json.loads(h.wfile.getvalue())
        self.assertEqual(manifest_data.get("name"), "MastoSky")
        self.assertEqual(manifest_data.get("display"), "standalone")
        self.assertTrue(len(manifest_data.get("icons", [])) >= 1)

    def test_lan_endpoint(self):
        h = self._handler("127.0.0.1:%d" % app.PORT)
        h.path = "/api/lan"
        h.do_GET()
        res = json.loads(h.wfile.getvalue())
        self.assertIn("lan", res)
        self.assertIn("local_ip", res)
        self.assertIn("url", res)
        self.assertIn("qr_svg", res)
        self.assertIn("<svg", res["qr_svg"])

    def test_qr_code_generation(self):
        url = "http://192.168.1.150:8000"
        matrix = app.generate_qr_matrix(url, level='M')
        self.assertTrue(len(matrix) >= 21)
        self.assertTrue(len(matrix[0]) >= 21)

        # Test ASCII export
        ascii_qr = app.qr_to_ascii(matrix)
        self.assertIn("█", ascii_qr)

        # Test SVG export
        svg_qr = app.qr_to_svg(matrix)
        self.assertIn("<svg", svg_qr)
        self.assertIn("viewBox=", svg_qr)

    def test_index_contains_mobile_and_pwa_features(self):
        html = _read_frontend()

        # PWA Meta Tags
        self.assertIn('viewport-fit=cover', html)
        self.assertIn('apple-mobile-web-app-capable', html)
        self.assertIn('apple-touch-icon', html)
        self.assertIn('/manifest.json', html)

        # Modal e controlos de ligação de telemóvel/iPad
        self.assertIn('id="mobileConnectBtn"', html)
        self.assertIn('id="mobileModalOverlay"', html)
        self.assertIn('id="mobileQrSvg"', html)
        self.assertIn('id="mobileUrlText"', html)
        self.assertIn('id="mobileCopyBtn"', html)
        self.assertIn('function openMobileModal(', html)
        self.assertIn('function closeMobileModal(', html)
        self.assertIn('function updateLanBadges(', html)
        self.assertIn('/api/lan', html)

        # Navegação móvel e abas fixas estáveis (não dançam)
        self.assertIn('.tab .tab-ico', html)
        self.assertIn('.tab .tab-label', html)
        self.assertIn('tab-notif-wrap', html)
        self.assertIn('touch-action: pan-y', html)

        # Interceção de hashtags e menções @user nos posts
        self.assertIn('function handlePostHtmlClicks(', html)
        self.assertIn('function openExternalLinkClick(', html)
        self.assertIn('tabScrolls', html)
        self.assertIn('setSearchType("posts")', html)


class CasaOSTailscaleAndSyncTests(unittest.TestCase):
    def _api_handler(self, path, host="127.0.0.1:8000", origin=None, body=None):
        h = object.__new__(app.H)
        h.path = path
        h.headers = {"Host": host, "X-CSRF-Token": app.SESSION_TOKEN}
        if origin:
            h.headers["Origin"] = origin
        h.sent = []
        h.wfile = io.BytesIO()
        if body is not None:
            raw = json.dumps(body).encode("utf-8")
            h.rfile = io.BytesIO(raw)
            h.headers["Content-Length"] = str(len(raw))
            h.headers["Content-Type"] = "application/json"
        else:
            h.rfile = io.BytesIO()
        h.send_response = lambda code: h.sent.append(("code", code))
        h.send_header = lambda k, v: h.sent.append((k, v))
        h.end_headers = lambda: None
        return h

    def test_tailscale_and_allowed_hosts(self):
        for ok_host in (
            "100.64.0.1",
            "100.100.50.25:8000",
            "100.127.255.254",
            "[::ffff:100.80.1.2]:8000",
            "casaos.tail1234.ts.net",
            "casaos.tail1234.ts.net:8000",
            "casaos.tail1234.ts.net.",
        ):
            self.assertTrue(app.is_private_or_local_host(ok_host), f"Deveria aceitar {ok_host}")

        for bad_host in ("100.63.255.255", "100.128.0.1", "ts.net", "evil.com", "8.8.8.8"):
            self.assertFalse(app.is_private_or_local_host(bad_host), f"Deveria rejeitar {bad_host}")

        with mock.patch.dict(os.environ, {"MASTOSKY_ALLOWED_HOSTS": "mastosky.meudominio.pt, nas.casa "}):
            self.assertTrue(app.is_private_or_local_host("mastosky.meudominio.pt:8000"))
            self.assertTrue(app.is_private_or_local_host("NAS.CASA"))
            self.assertFalse(app.is_private_or_local_host("outro.meudominio.pt"))

        old_lan = app.LAN_MODE
        try:
            app.LAN_MODE = True
            self.assertTrue(self._api_handler("/", host="casaos.tail1234.ts.net:8000", origin="http://casaos.tail1234.ts.net:8000").allowed())
            self.assertTrue(self._api_handler("/", host="100.80.10.20:8000", origin="http://100.80.10.20:8000").allowed())
            self.assertFalse(self._api_handler("/", host="casaos.tail1234.ts.net:8000", origin="http://evil.com").allowed())
        finally:
            app.LAN_MODE = old_lan

    def test_get_tailscale_url_env_and_lan_endpoint(self):
        old_lan = app.LAN_MODE
        try:
            app.LAN_MODE = True
            with mock.patch.dict(os.environ, {"MASTOSKY_TAILSCALE_HOST": "casaos.tail123.ts.net"}, clear=False):
                os.environ.pop("MASTOSKY_TAILSCALE_URL", None)
                self.assertEqual(app.get_tailscale_ip(), "casaos.tail123.ts.net")
                self.assertEqual(app.get_tailscale_url(8000), "http://casaos.tail123.ts.net:8000")

                h = self._api_handler("/api/lan", host="casaos.tail123.ts.net:8000")
                with mock.patch.object(app, "get_local_ip", return_value="192.168.1.50"):
                    h.do_GET()
                data = json.loads(h.wfile.getvalue().decode("utf-8"))
                self.assertEqual(data["tailscale_ip"], "casaos.tail123.ts.net")
                self.assertEqual(data["tailscale_url"], "http://casaos.tail123.ts.net:8000")
                self.assertIn("<svg", data["tailscale_qr_svg"])

            with mock.patch.dict(os.environ, {"MASTOSKY_TAILSCALE_URL": "https://mastosky.tail123.ts.net/"}):
                self.assertEqual(app.get_tailscale_url(8000), "https://mastosky.tail123.ts.net")
        finally:
            app.LAN_MODE = old_lan

    def test_user_data_persistence_and_api_endpoints(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmpdir:
            ud_path = Path(tmpdir) / "sub" / "user_data.json"
            old_path = app.USER_DATA_PATH
            try:
                app.USER_DATA_PATH = ud_path
                initial = app.load_user_data()
                self.assertEqual(initial["saved_posts"], [])
                self.assertEqual(initial["saved_collections"], [])
                self.assertEqual(initial["updated_at"], 0)

                # POST /api/user_data guarda e faz merge parcial de preferências
                h_post1 = self._api_handler("/api/user_data", body={
                    "saved_posts": [{"network": "bluesky", "id": "at://1", "text": "ola", "collection_id": "col_tech"}],
                    "saved_collections": [
                        {"id": "col_tech", "name": "Tech", "created_at": 1700000000},
                        {"id": "col_tech", "name": "Duplicada"},
                        {"id": "", "name": "Sem ID"},
                    ],
                    "muted_words": [" Spoiler ", "spoiler", "Crypto"],
                    "mute_mode": "hide",
                    "preferences": {"theme": "dark", "view_mode": "deck"}
                })
                h_post1.do_POST()
                res1 = json.loads(h_post1.wfile.getvalue().decode("utf-8"))
                self.assertTrue(res1["ok"])
                self.assertEqual(len(res1["data"]["saved_collections"]), 1)
                self.assertEqual(res1["data"]["saved_collections"][0]["id"], "col_tech")
                self.assertEqual(res1["data"]["saved_collections"][0]["name"], "Tech")
                self.assertEqual(res1["data"]["muted_words"], ["spoiler", "crypto"])
                self.assertEqual(res1["data"]["mute_mode"], "hide")
                self.assertEqual(res1["data"]["preferences"]["theme"], "dark")
                self.assertGreater(res1["data"]["updated_at"], 0)
                if os.name == "posix":
                    self.assertEqual(stat.S_IMODE(os.stat(ud_path).st_mode) & 0o077, 0)

                # Segundo POST parcial preserva campos existentes
                h_post2 = self._api_handler("/api/user_data", body={
                    "drafts": [{"id": "d1", "text": "rascunho"}],
                    "preferences": {"lang": "pt"}
                })
                h_post2.do_POST()
                h_get = self._api_handler("/api/user_data")
                h_get.do_GET()
                got = json.loads(h_get.wfile.getvalue().decode("utf-8"))
                self.assertTrue(got["ok"])
                self.assertEqual(len(got["data"]["saved_posts"]), 1)
                self.assertEqual(got["data"]["saved_posts"][0]["collection_id"], "col_tech")
                self.assertEqual(len(got["data"]["saved_collections"]), 1)
                self.assertEqual(len(got["data"]["drafts"]), 1)
                self.assertEqual(got["data"]["preferences"]["theme"], "dark")
                self.assertEqual(got["data"]["preferences"]["lang"], "pt")

                # Validação de payload inválido devolve 400
                h_bad = self._api_handler("/api/user_data", body={"mute_mode": "invalid"})
                h_bad.do_POST()
                self.assertIn(("code", 400), h_bad.sent)

                h_bad_cols = self._api_handler("/api/user_data", body={"saved_collections": "invalido"})
                h_bad_cols.do_POST()
                self.assertIn(("code", 400), h_bad_cols.sent)
            finally:
                app.USER_DATA_PATH = old_path

    def test_docker_casaos_files_and_frontend_sync(self):
        root = Path(__file__).resolve().parent.parent
        dockerfile = (root / "Dockerfile").read_text(encoding="utf-8")
        compose = (root / "docker-compose.yml").read_text(encoding="utf-8")
        dockerignore = (root / ".dockerignore").read_text(encoding="utf-8")
        html = _read_frontend()

        self.assertIn("python:3.12-alpine", dockerfile)
        self.assertIn("MASTOSKY_DATA_DIR=/data", dockerfile)
        self.assertIn("/data/app_update", dockerfile)
        self.assertIn('VOLUME ["/data"]', dockerfile)
        self.assertIn("EXPOSE 8000", dockerfile)
        self.assertIn("--lan", dockerfile)

        self.assertIn("x-casaos:", compose)
        self.assertIn("MASTOSKY_DATA_DIR=/data", compose)
        self.assertIn("/DATA/AppData/mastosky:/data", compose)
        self.assertIn('"8000:8000"', compose)

        self.assertIn("config.json", dockerignore)
        self.assertIn("user_data.json", dockerignore)

        self.assertIn('id="mobileTailscaleWrap"', html)
        self.assertIn('id="mobileTailscaleUrlText"', html)
        self.assertIn('id="mobileCopyTailscaleBtn"', html)
        self.assertIn("function pullUserDataFromServer(", html)
        self.assertIn("function scheduleServerSync(", html)
        self.assertIn("function applySyncedUserData(", html)
        self.assertIn("function initServerSync(", html)
        self.assertIn("/api/user_data", html)
        self.assertIn("/api/version?force=1", html)

    def test_self_update_persists_to_data_dir_and_restarts(self):
        import tarfile, tempfile
        buf = io.BytesIO()
        files = {
            "MastoSky-main/index.html": b"<html>updated</html>",
            "MastoSky-main/app.py": b"# updated app\n",
            "MastoSky-main/config.json": b'{"overwritten": true}',
            "MastoSky-main/user_data.json": b'{"overwritten": true}',
        }
        with tarfile.open(fileobj=buf, mode="w:gz") as tar:
            for name, content in files.items():
                info = tarfile.TarInfo(name=name)
                info.size = len(content)
                tar.addfile(info, io.BytesIO(content))
        archive_bytes = buf.getvalue()

        mock_resp = mock.MagicMock()
        mock_resp.read.return_value = archive_bytes
        mock_resp.__enter__ = lambda s: mock_resp
        mock_resp.__exit__ = lambda s, *a: False

        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            app_dir = root / "app"
            data_dir = root / "data"
            app_dir.mkdir()
            data_dir.mkdir()
            (app_dir / "config.json").write_text('{"keep": "cfg"}', encoding="utf-8")
            (app_dir / "user_data.json").write_text('{"keep": "ud"}', encoding="utf-8")

            with mock.patch.object(app, "DIR", app_dir), \
                 mock.patch.object(app, "DATA_DIR", data_dir), \
                 mock.patch.object(app, "schedule_process_restart") as mock_restart, \
                 mock.patch("urllib.request.urlopen", return_value=mock_resp):
                h = self._api_handler("/api/self_update", body={})
                h.do_POST()

            code = [v for k, v in h.sent if k == "code"][0]
            self.assertEqual(code, 200)
            res = json.loads(h.wfile.getvalue().decode("utf-8"))
            self.assertTrue(res["ok"])
            self.assertTrue(res["restarting"])
            mock_restart.assert_called_once()

            self.assertEqual((app_dir / "index.html").read_bytes(), b"<html>updated</html>")
            self.assertEqual((app_dir / "app.py").read_bytes(), b"# updated app\n")
            self.assertEqual((data_dir / "app_update" / "index.html").read_bytes(), b"<html>updated</html>")
            self.assertEqual((data_dir / "app_update" / "app.py").read_bytes(), b"# updated app\n")
            self.assertEqual((app_dir / "config.json").read_text(encoding="utf-8"), '{"keep": "cfg"}')
            self.assertEqual((app_dir / "user_data.json").read_text(encoding="utf-8"), '{"keep": "ud"}')
            self.assertFalse((data_dir / "app_update" / "config.json").exists())
            self.assertFalse((data_dir / "app_update" / "user_data.json").exists())

    def test_ios_ipados_pwa_icons_and_features(self):
        root = Path(__file__).resolve().parent.parent
        for fname in ("apple-touch-icon.png", "icon-192.png", "icon-512.png"):
            p = root / "brand" / fname
            self.assertTrue(p.is_file(), f"Ícone em falta: {fname}")
            self.assertTrue(p.read_bytes().startswith(b"\x89PNG\r\n\x1a\n"))

        for endpoint in ("/brand/apple-touch-icon.png", "/apple-touch-icon.png"):
            h = self._api_handler(endpoint)
            h.do_GET()
            code = [v for k, v in h.sent if k == "code"][0]
            ctype = dict((k, v) for k, v in h.sent if k != "code").get("Content-Type")
            self.assertEqual(code, 200)
            self.assertEqual(ctype, "image/png")
            self.assertTrue(h.wfile.getvalue().startswith(b"\x89PNG\r\n\x1a\n"))

        manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
        icon_srcs = [ic.get("src") for ic in manifest.get("icons", [])]
        self.assertIn("/brand/apple-touch-icon.png", icon_srcs)
        self.assertIn("/brand/icon-192.png", icon_srcs)
        self.assertIn("/brand/icon-512.png", icon_srcs)
        self.assertIn("share_target", manifest)

        html = _read_frontend()
        self.assertIn('href="/brand/apple-touch-icon.png"', html)
        self.assertIn("function isCompactMobileViewport(", html)
        self.assertIn("function initTouchPullToRefresh(", html)
        self.assertIn("function handleIncomingShareParams(", html)
        self.assertIn("mastosky_view_mode_mobile", html)
        self.assertIn("100dvh", html)


class DirectMessagesTests(unittest.TestCase):
    def test_build_bsky_facets(self):
        text = "Visita https://example.com e segue @alice.bsky.social com a tag #mastosky!"
        def mock_resolve(h):
            return "did:plc:alice123" if h == "alice.bsky.social" else None

        facets = app.build_bsky_facets(text, mock_resolve)
        self.assertEqual(len(facets), 3)

        # Link facet
        self.assertEqual(facets[0]["features"][0]["$type"], "app.bsky.richtext.facet#link")
        self.assertEqual(facets[0]["features"][0]["uri"], "https://example.com")

        # Mention facet
        self.assertEqual(facets[1]["features"][0]["$type"], "app.bsky.richtext.facet#mention")
        self.assertEqual(facets[1]["features"][0]["did"], "did:plc:alice123")

        # Tag facet
        self.assertEqual(facets[2]["features"][0]["$type"], "app.bsky.richtext.facet#tag")
        self.assertEqual(facets[2]["features"][0]["tag"], "mastosky")

        # Vazio ou sem facets
        self.assertEqual(app.build_bsky_facets(""), [])
        self.assertEqual(app.build_bsky_facets("Olá mundo!"), [])

    def test_bsky_conversations_list_and_messages(self):
        b = app.Bsky({"handle": "me.bsky.social", "app_password": "pass"})
        b.jwt = "fake_jwt"
        b.did = "did:plc:me123"

        chat_calls = []
        def mock_call_chat(method, nsid, data=None, params=None):
            chat_calls.append((method, nsid, data, params))
            if nsid == "chat.bsky.convo.listConvos":
                return {
                    "cursor": "cur1",
                    "convos": [
                        {
                            "id": "c1",
                            "unreadCount": 2,
                            "status": "accepted",
                            "members": [
                                {"did": "did:plc:me123", "handle": "me.bsky.social"},
                                {"did": "did:plc:bob456", "handle": "bob.bsky.social", "displayName": "Bob", "avatar": "https://img/bob.png"}
                            ],
                            "lastMessage": {
                                "id": "m1",
                                "text": "Olá MastoSky!",
                                "sentAt": "2026-11-11T12:00:00.000Z"
                            }
                        }
                    ]
                }
            if nsid == "chat.bsky.convo.getMessages":
                return {
                    "cursor": "cur2",
                    "messages": [
                        {
                            "id": "m2",
                            "sender": {"did": "did:plc:bob456"},
                            "text": "Segunda mensagem",
                            "sentAt": "2026-11-11T12:05:00.000Z"
                        },
                        {
                            "id": "m1",
                            "sender": {"did": "did:plc:me123"},
                            "text": "Primeira mensagem",
                            "sentAt": "2026-11-11T12:00:00.000Z"
                        }
                    ]
                }
            if nsid == "chat.bsky.convo.sendMessage":
                return {
                    "id": "m3",
                    "sentAt": "2026-11-11T12:10:00.000Z"
                }
            if nsid == "chat.bsky.convo.updateRead":
                return {"convo": {"id": params.get("convoId") if params else "c1"}}
            if nsid == "chat.bsky.convo.getConvoForMembers":
                return {"convo": {"id": "c_new"}}
            return {}

        b.call_chat = mock_call_chat

        # 1. List convos
        conv_res = b.list_conversations(limit=10)
        self.assertEqual(len(conv_res["convos"]), 1)
        c = conv_res["convos"][0]
        self.assertEqual(c["id"], "c1")
        self.assertEqual(c["network"], "bluesky")
        self.assertTrue(c["unread"])
        self.assertEqual(c["unread_count"], 2)
        self.assertEqual(c["peer"]["name"], "Bob")
        self.assertEqual(c["peer"]["handle"], "@bob.bsky.social")
        self.assertEqual(c["last_text"], "Olá MastoSky!")

        # 2. Get messages (verificar ordenação cronológica)
        msg_res = b.get_conversation_messages("c1")
        self.assertEqual(len(msg_res["messages"]), 2)
        self.assertEqual(msg_res["messages"][0]["id"], "m1")
        self.assertTrue(msg_res["messages"][0]["is_own"])
        self.assertEqual(msg_res["messages"][1]["id"], "m2")
        self.assertFalse(msg_res["messages"][1]["is_own"])

        # 3. Send message
        sent = b.send_message("c1", "Tudo bem?")
        self.assertEqual(sent["id"], "m3")
        self.assertTrue(sent["is_own"])
        self.assertEqual(sent["text"], "Tudo bem?")

        # 4. Mark as read
        b.mark_as_read("c1")
        self.assertEqual(chat_calls[-1][1], "chat.bsky.convo.updateRead")

        # 5. Start conversation
        b.resolve_handle = lambda h: "did:plc:bob456"
        start_res = b.start_conversation("bob.bsky.social", text="Início")
        self.assertEqual(start_res["convo_id"], "c_new")
        self.assertEqual(start_res["message"]["text"], "Início")

    def test_bsky_chat_permission_error(self):
        b = app.Bsky({"handle": "me.bsky.social", "app_password": "pass"})
        b.jwt = "fake_jwt"

        def mock_call(method, nsid, data=None, params=None, headers=None):
            raise RuntimeError("AuthFactorTokenRequired: Token lacks chat capability")

        b.call = mock_call
        with self.assertRaises(app.ApiError) as ctx:
            b.list_conversations()
        self.assertIn("Direct Messages", str(ctx.exception))

    def test_masto_conversations_list_and_messages(self):
        m = app.Masto({"instance": "https://masto.pt", "token": "tok"})
        m.my_id = "100"

        m_calls = []
        def mock_call(method, path, data=None, params=None, timeout=30):
            m_calls.append((method, path, data, params))
            if path == "/api/v1/conversations":
                return [
                    {
                        "id": "1",
                        "unread": True,
                        "accounts": [
                            {"id": "100", "username": "me", "acct": "me"},
                            {"id": "200", "username": "alice", "acct": "alice@fediverse.org", "display_name": "Alice"}
                        ],
                        "last_status": {
                            "id": "999",
                            "created_at": "2026-11-11T14:00:00.000Z",
                            "content": "<p>Olá do Mastodon!</p>",
                            "account": {"id": "200", "username": "alice", "acct": "alice@fediverse.org"}
                        }
                    }
                ]
            if path == "/api/v1/statuses/999/context":
                return {
                    "ancestors": [
                        {
                            "id": "998",
                            "created_at": "2026-11-11T13:50:00.000Z",
                            "content": "<p>@alice primeira mensagem</p>",
                            "account": {"id": "100", "username": "me", "acct": "me"}
                        }
                    ],
                    "descendants": []
                }
            if path == "/api/v1/statuses/999":
                return {
                    "id": "999",
                    "created_at": "2026-11-11T14:00:00.000Z",
                    "content": "<p>Olá do Mastodon!</p>",
                    "account": {"id": "200", "username": "alice", "acct": "alice@fediverse.org"}
                }
            if path == "/api/v1/statuses":
                return {
                    "id": "1000",
                    "created_at": "2026-11-11T14:05:00.000Z",
                    "content": f"<p>{data.get('status')}</p>",
                    "account": {"id": "100", "username": "me", "acct": "me"}
                }
            if path == "/api/v1/conversations/1/read":
                return {"id": "1", "unread": False}
            return {}

        m.call = mock_call

        # 1. List convos
        conv_res = m.list_conversations(limit=10)
        self.assertEqual(len(conv_res["convos"]), 1)
        c = conv_res["convos"][0]
        self.assertEqual(c["id"], "1")
        self.assertEqual(c["network"], "mastodon")
        self.assertTrue(c["unread"])
        self.assertEqual(c["peer"]["name"], "Alice")
        self.assertEqual(c["peer"]["handle"], "@alice@fediverse.org")
        self.assertIn("Olá do Mastodon!", c["last_text"])

        # 2. Get messages
        msg_res = m.get_conversation_messages("1", last_status_id="999")
        self.assertEqual(len(msg_res["messages"]), 2)
        self.assertEqual(msg_res["messages"][0]["id"], "998")
        self.assertTrue(msg_res["messages"][0]["is_own"])
        self.assertEqual(msg_res["messages"][1]["id"], "999")
        self.assertFalse(msg_res["messages"][1]["is_own"])

        # 3. Send message
        sent = m.send_message("1", "Resposta", recipient="@alice@fediverse.org")
        self.assertEqual(sent["id"], "1000")
        self.assertTrue(sent["is_own"])
        self.assertIn("@alice@fediverse.org Resposta", sent["text"])

        # 4. Mark as read
        m.mark_as_read("1")
        self.assertEqual(m_calls[-1][1], "/api/v1/conversations/1/read")

        # 5. Start conversation
        start_res = m.start_conversation("https://fediverse.org/@alice", "Nova mensagem")
        self.assertEqual(start_res["network"], "mastodon")
        self.assertIn("Nova mensagem", start_res["message"]["text"])

    def test_masto_chat_scope_error(self):
        m = app.Masto({"instance": "https://masto.pt", "token": "tok"})
        def mock_call(method, path, data=None, params=None, timeout=30):
            raise RuntimeError("This action is outside authorized scopes (need read:conversations)")

        m.call = mock_call
        with self.assertRaises(app.ApiError) as ctx:
            m.list_conversations()
        self.assertIn("read:conversations", str(ctx.exception))


class DirectMessagesEndpointsTests(unittest.TestCase):
    def _handler(self, path, method="GET", body=None, host="127.0.0.1:8000"):
        import io
        h = object.__new__(app.H)
        h.path = path
        h.headers = {"Host": host, "X-CSRF-Token": app.SESSION_TOKEN}
        h.sent = []
        h.wfile = io.BytesIO()
        if body is not None:
            raw = json.dumps(body).encode("utf-8")
            h.rfile = io.BytesIO(raw)
            h.headers["Content-Length"] = str(len(raw))
            h.headers["Content-Type"] = "application/json"
        else:
            h.rfile = io.BytesIO()
        h.send_response = lambda code: h.sent.append(("code", code))
        h.send_header = lambda k, v: h.sent.append((k, v))
        h.end_headers = lambda: None
        return h

    def test_conversations_api_get_and_post(self):
        old_clients = app.CLIENTS
        try:
            mock_bsky = mock.MagicMock()
            mock_bsky.name = "bluesky"
            mock_bsky.list_conversations.return_value = {
                "convos": [
                    {
                        "id": "b_c1",
                        "network": "bluesky",
                        "unread": True,
                        "last_time": "2026-11-11T12:00:00.000Z",
                        "last_text": "Hey from bsky"
                    }
                ]
            }
            mock_bsky.get_conversation_messages.return_value = {
                "id": "b_c1",
                "network": "bluesky",
                "messages": [{"id": "m1", "text": "Hey from bsky", "time": "2026-11-11T12:00:00.000Z"}]
            }
            mock_bsky.send_message.return_value = {"id": "m2", "text": "Reply", "time": "2026-11-11T12:01:00.000Z"}
            mock_bsky.mark_as_read.return_value = {"ok": True}
            mock_bsky.start_conversation.return_value = {"convo_id": "b_c2", "message": {"id": "m3", "text": "Start"}}

            mock_masto = mock.MagicMock()
            mock_masto.name = "mastodon"
            mock_masto.list_conversations.return_value = {
                "convos": [
                    {
                        "id": "m_c1",
                        "network": "mastodon",
                        "unread": False,
                        "last_time": "2026-11-11T12:30:00.000Z",
                        "last_text": "Hey from masto"
                    }
                ]
            }

            app.CLIENTS = {"bluesky": mock_bsky, "mastodon": mock_masto}

            # 1. GET /api/conversations (unificadas e ordenadas por last_time)
            h = self._handler("/api/conversations")
            h.do_GET()
            res = json.loads(h.wfile.getvalue())
            self.assertEqual(len(res["conversations"]), 2)
            # mastodon é mais recente (12:30 vs 12:00)
            self.assertEqual(res["conversations"][0]["id"], "m_c1")
            self.assertEqual(res["conversations"][1]["id"], "b_c1")
            self.assertEqual(res["total_unread"], 1)

            # 2. GET /api/conversations?network=bluesky
            h2 = self._handler("/api/conversations?network=bluesky")
            h2.do_GET()
            res2 = json.loads(h2.wfile.getvalue())
            self.assertEqual(len(res2["conversations"]), 1)
            self.assertEqual(res2["conversations"][0]["id"], "b_c1")

            # 3. GET /api/conversation?network=bluesky&id=b_c1
            h3 = self._handler("/api/conversation?network=bluesky&id=b_c1")
            h3.do_GET()
            res3 = json.loads(h3.wfile.getvalue())
            self.assertEqual(res3["id"], "b_c1")
            self.assertEqual(len(res3["messages"]), 1)

            # 4. POST /api/conversation/send
            h4 = self._handler("/api/conversation/send", method="POST", body={
                "network": "bluesky",
                "convo_id": "b_c1",
                "text": "Reply"
            })
            h4.do_POST()
            res4 = json.loads(h4.wfile.getvalue())
            self.assertTrue(res4["ok"])
            self.assertEqual(res4["message"]["text"], "Reply")

            # 5. POST /api/conversation/read
            h5 = self._handler("/api/conversation/read", method="POST", body={
                "network": "bluesky",
                "convo_id": "b_c1"
            })
            h5.do_POST()
            res5 = json.loads(h5.wfile.getvalue())
            self.assertTrue(res5["ok"])

            # 6. POST /api/conversation/start
            h6 = self._handler("/api/conversation/start", method="POST", body={
                "network": "bluesky",
                "recipient": "bob.bsky.social",
                "text": "Start"
            })
            h6.do_POST()
            res6 = json.loads(h6.wfile.getvalue())
            self.assertTrue(res6["ok"])
            self.assertEqual(res6["convo_id"], "b_c2")
        finally:
            app.CLIENTS = old_clients


class DirectMessagesFrontendTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = _read_frontend()

    def test_direct_messages_elements_present(self):
        self.assertIn('id="colMessages"', self.html)
        self.assertIn('id="pMessages"', self.html)
        self.assertIn('id="colMessagesBody"', self.html)
        self.assertIn('data-tab="messages"', self.html)
        self.assertIn('id="messagesBadge"', self.html)
        self.assertIn('id="sideMessagesBadge"', self.html)
        self.assertIn('id="deckMessagesBadge"', self.html)
        self.assertIn('id="convoListView"', self.html)
        self.assertIn('id="convoThreadView"', self.html)
        self.assertIn('id="newConvoModalOverlay"', self.html)
        self.assertIn('id="chkColMessages"', self.html)
        self.assertIn('id="openNewConvoBtn"', self.html)

    def test_direct_messages_scripts_present(self):
        self.assertIn("function loadConversations(", self.html)
        self.assertIn("function renderConversationList(", self.html)
        self.assertIn("function openConvo(", self.html)
        self.assertIn("function closeConvoThread(", self.html)
        self.assertIn("function sendCurrentConvoMessage(", self.html)
        self.assertIn("function openNewConvoModal(", self.html)
        self.assertIn("function closeNewConvoModal(", self.html)
        self.assertIn("function submitStartConvo(", self.html)
        self.assertIn("function initConvoEvents(", self.html)
        self.assertIn("updateMessagesBadge", self.html)
        self.assertIn("initConvoEvents()", self.html)

    def test_direct_messages_i18n_present(self):
        self.assertIn('"tabs.messages"', self.html)
        self.assertIn('"messages.new_btn"', self.html)
        self.assertIn('"messages.new_short"', self.html)
        self.assertIn('"messages.no_convos"', self.html)
        self.assertIn('"header.col_messages"', self.html)


class UiRefinementsAndCwTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = _read_frontend()

    def test_masto_item_and_quote_cw_extraction(self):
        client = app.Masto({"instance": "https://x", "token": "t"})
        st_plain = {
            "id": "10",
            "account": {"username": "u", "acct": "u@inst"},
            "content": "<p>Normal post</p>",
            "spoiler_text": "   ",
            "created_at": "2026-01-01T00:00:00Z",
        }
        self.assertEqual(client.item(st_plain)["cw"], "")

        st_quoted = {
            "id": "11",
            "account": {"username": "u2", "acct": "u2@inst"},
            "content": "<p>Look at this</p>",
            "spoiler_text": "  Alerta principal  ",
            "created_at": "2026-01-01T00:00:00Z",
            "quote": {
                "quoted_status": {
                    "id": "9",
                    "account": {"username": "q", "acct": "q@inst"},
                    "content": "<p>Quoted body</p>",
                    "spoiler_text": "Spoiler citado",
                    "created_at": "2026-01-01T00:00:00Z",
                }
            },
        }
        it = client.item(st_quoted)
        self.assertEqual(it["cw"], "Alerta principal")
        self.assertIsNotNone(it["quote"])
        self.assertEqual(it["quote"]["cw"], "Spoiler citado")

    def test_frontend_ui_refinements_present(self):
        required = [
            "--surface:",
            "--surface-1:",
            'id="closeCrossPost"',
            'id="closeUserProfileModal"',
            'id="closePartialPost"',
            'id="confirmModalOverlay"',
            "function askConfirm(",
            "function showAppAlert(",
            "function fullDateStr(",
            "media-alt-badge",
            "media-alt-popover",
            "cw-banner",
            "cw-toggle-btn",
            'id="mutedWordsSection"',
            "function getMutedMatch(",
            "function updateActiveDeckColUI(",
            ".deck-col.is-active-col",
            'id="convoPeerInfo"',
            't("actions.load_more")',
            'data-tab="messages"',
            "<kbd>7</kbd>",
            ".tab-notif-wrap .badge{position:absolute;",
            "flex-direction:column;align-items:center;justify-content:center",
            "white-space:nowrap;overflow:hidden;text-overflow:ellipsis",
            ".notif-header-bar{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:5px;background:var(--surface-1,var(--card));border:1px solid var(--line);border-radius:12px;margin-bottom:12px;box-sizing:border-box}",
            '"notif:" + it.network + ":" + getNotifKey(it)',
            "p.dataset.notifKey || p.dataset.postKey",
            "@keyframes deckMenuPopIn",
            ".cw-content:not([hidden]),.muted-post-content:not([hidden]){animation:mobileComposeFadeIn",
            ".post-translated-box{",
            "animation: deckMenuPopIn .15s var(--ease-spring)",
            "transform: translateY(100%)",
            ".tool:active,",
        ]
        import re
        compact_html = re.sub(r"\s+", "", self.html)
        for marker in required:
            if marker.startswith(".") or ":" in marker and "{" in marker or "flex-direction:" in marker or "white-space:" in marker:
                self.assertIn(re.sub(r"\s+", "", marker), compact_html)
            else:
                self.assertIn(marker, self.html)
        self.assertIn("const onNotifProfile =", self.html)

        import re
        bare_dialogs = [
            line for line in self.html.splitlines()
            if re.search(r'(?<!window\.)\b(?:confirm|alert)\(', line)
        ]
        self.assertEqual(bare_dialogs, [])

    def test_masto_quote_strips_re_and_preserves_newlines(self):
        client = app.Masto({"instance": "https://x", "token": "t"})
        st = {
            "id": "20",
            "account": {"username": "kike", "acct": "kike@mastodon.social"},
            "content": (
                '<p class="quote-inline">RE: <a href="https://infosec.exchange/@michaflee/11">infosec.exchange/@michaflee/11</a></p>'
                "<p>Hai futuro:</p>"
            ),
            "created_at": "2026-11-16T00:00:00Z",
            "quote": {
                "quoted_status": {
                    "id": "11",
                    "account": {"username": "michaflee", "acct": "michaflee@infosec.exchange"},
                    "content": (
                        "<p>US adults aged between 18 and 34:</p>"
                        "<p>- 81% don't trust Alex Karp<br>- 79% don't trust Peter Thiel</p>"
                    ),
                    "created_at": "2026-11-16T00:00:00Z",
                    "card": {
                        "url": "https://futurism.com/artificial-intelligence/young-people-hate-ai-ceos",
                        "title": "Young People Hate AI CEOs",
                        "image": "https://futurism.com/img.jpg",
                    },
                }
            },
        }
        it = client.item(st)
        self.assertEqual(it["text"], "Hai futuro:")
        self.assertNotIn("RE:", it["text"])
        self.assertEqual(
            it["quote"]["text"],
            "US adults aged between 18 and 34:\n\n- 81% don't trust Alex Karp\n- 79% don't trust Peter Thiel",
        )
        self.assertEqual(it["quote"]["media"][0]["type"], "external")
        self.assertEqual(
            it["quote"]["media"][0]["url"],
            "https://futurism.com/artificial-intelligence/young-people-hate-ai-ceos",
        )

    def test_link_preview_fetch_and_endpoint(self):
        for bad in ("http://127.0.0.1/a", "http://100.80.1.2/a", "http://casaos.tail123.ts.net/a"):
            with self.assertRaises(ValueError):
                app.fetch_link_preview(bad)

        html_doc = (
            b"<html><head>"
            b'<meta property="og:title" content="Not\xc3\xadcia Importante">'
            b'<meta property="og:description" content="Resumo curto da not\xc3\xadcia.">'
            b'<meta property="og:image" content="/assets/foto.jpg">'
            b"<title>Fallback</title></head></html>"
        )
        mock_resp = mock.MagicMock()
        mock_resp.headers.get_content_type.return_value = "text/html"
        mock_resp.headers.get_content_charset.return_value = "utf-8"
        mock_resp.read.return_value = html_doc
        mock_resp.__enter__.return_value = mock_resp

        app._LINK_PREVIEW_CACHE.clear()
        with mock.patch("app._urlopen_remote", return_value=mock_resp):
            data = app.fetch_link_preview("https://www.publico.pt/artigo-1")
        self.assertTrue(data["ok"])
        self.assertEqual(data["domain"], "publico.pt")
        self.assertEqual(data["title"], "Notícia Importante")
        self.assertEqual(data["description"], "Resumo curto da notícia.")
        self.assertEqual(data["image"], "https://www.publico.pt/assets/foto.jpg")

        h = object.__new__(app.H)
        h.path = "/api/link_preview?url=" + app.urllib.parse.quote("https://www.publico.pt/artigo-1")
        h.headers = {"Host": f"127.0.0.1:{app.PORT}"}
        h.wfile = io.BytesIO()
        h.sent = []
        h.send_response = lambda code: h.sent.append(("code", code))
        h.send_header = lambda k, v: h.sent.append((k, v))
        h.end_headers = lambda: None
        h.do_GET()
        code = [v for k, v in h.sent if k == "code"][0]
        self.assertEqual(code, 200)
        ep_data = json.loads(h.wfile.getvalue().decode("utf-8"))
        self.assertEqual(ep_data["title"], "Notícia Importante")

        self.assertIn('id="composerLinkPreview"', self.html)
        self.assertIn("function scheduleComposerLinkPreview(", self.html)
        self.assertIn("/api/link_preview", self.html)

    def test_bsky_post_with_link_card_embed(self):
        b = app.Bsky({"handle": "u.bsky.social", "app_password": "p"})
        b.jwt = "jwt"
        b.did = "did:plc:me"
        b.pds = "https://bsky.social"
        fake_blob = {"$type": "blob", "ref": {"$link": "bafkthumb"}, "mimeType": "image/jpeg", "size": 123}
        calls = []

        def fake_call(method, xrpc, payload=None, params=None):
            calls.append((method, xrpc, payload))
            return {"uri": "at://did:plc:me/app.bsky.feed.post/1", "cid": "cid1"}

        b.call = fake_call
        b.upload_blob = mock.MagicMock(return_value=fake_blob)
        with mock.patch("app.proxy_fetch_image", return_value=(b"\xff\xd8\xffimg", "image/jpeg")):
            b.post(
                "Tudo normal.. https://www.publico.pt/artigo-1",
                link_card={
                    "url": "https://www.publico.pt/artigo-1",
                    "domain": "publico.pt",
                    "title": "Artigo Público",
                    "description": "Descrição",
                    "image": "https://www.publico.pt/assets/foto.jpg",
                },
            )
        rec = calls[0][2]["record"]
        self.assertEqual(rec["embed"]["$type"], "app.bsky.embed.external")
        self.assertEqual(rec["embed"]["external"]["uri"], "https://www.publico.pt/artigo-1")
        self.assertEqual(rec["embed"]["external"]["title"], "Artigo Público")
        self.assertEqual(rec["embed"]["external"]["thumb"], fake_blob)

    def test_crosstalk_timeline_dedup_feature(self):
        required = [
            ".crosstalk-switch",
            ".crosstalk-btn",
            'id="cfgCrosstalkDedup"',
            "mastosky_crosstalk_dedup",
            "function normalizeCrossPostText(",
            "function sameCrossPostAuthor(",
            "function isCrossPostPair(",
            "function groupCrossPosts(",
            'crosstalkActiveNet.get(groupKey) || "mastodon"',
            "crosstalk_label:",
            "crosstalk_desc:",
            "crosstalk_switch_to:",
            "crosstalk_active:",
            "const visible = groupCrossPosts(filtered);",
        ]
        import re
        compact_html = re.sub(r"\s+", "", self.html)
        for marker in required:
            if marker.startswith(".") or ":" in marker and "{" in marker or "flex-direction:" in marker or "white-space:" in marker:
                self.assertIn(re.sub(r"\s+", "", marker), compact_html)
            else:
                self.assertIn(marker, self.html)
        self.assertIn("const onNotifProfile =", self.html)

    def test_hybrid_limit_and_auto_thread_feature(self):
        required = [
            'id="splitThreadBtn"',
            'id="i-scissors"',
            ".count.hybrid",
            ".tool.tool--split-ready",
            "function computeExtraBskyLen(",
            "function splitTextIntoChunks(",
            "function splitTextIntoThread(",
            "function splitComposerIntoThread(",
            "thread_by_network:",
            "split_thread:",
            "split_thread_title:",
            "hybrid_count:",
            "hybrid_count_tip:",
            "send_hybrid:",
            '.replace(/\\s+\\d+\\/\\d+\\s*$/, "")',
        ]
        import re
        compact_html = re.sub(r"\s+", "", self.html)
        for marker in required:
            if marker.startswith(".") or ":" in marker and "{" in marker or "flex-direction:" in marker or "white-space:" in marker:
                self.assertIn(re.sub(r"\s+", "", marker), compact_html)
            else:
                self.assertIn(marker, self.html)
        self.assertIn("const onNotifProfile =", self.html)

        import json, re, shutil, subprocess
        node_bin = shutil.which("node")
        if node_bin:
            m = re.search(
                r"(function splitTextIntoChunks[\s\S]*?function splitTextIntoThread[\s\S]*?)(?=\n[ \t]*function splitComposerIntoThread)",
                self.html,
            )
            self.assertIsNotNone(m, "Funções splitTextIntoChunks/splitTextIntoThread não encontradas")
            js_test = m.group(1) + """
const longText = (
  "Primeira frase longa com emojis 🎉🚀 para validar contagem de codepoints no Bluesky e Mastodon. " +
  "Segunda frase com conteúdo suficiente para testar o corte limpo entre sentenças sem partir palavras ao meio.\\n\\n" +
  "Terceiro parágrafo com mais detalhes sobre o modo híbrido entre 301 e 500 caracteres no MastoSky!"
);
const parts = splitTextIntoThread(longText, 300, 0);
const cwParts = splitTextIntoThread(longText, 300, 28);
const shortParts = splitTextIntoThread("Texto curto.", 300, 0);
const veryLong = Array.from({length: 14}, (_, i) => "Parágrafo número " + (i + 1) + " com texto suficiente para gerar mais de dez partes no fio.").join("\\n\\n");
const manyParts = splitTextIntoThread(veryLong, 100, 0);
console.log(JSON.stringify({ parts, cwParts, shortParts, manyParts }));
"""
            res = subprocess.run([node_bin, "-e", js_test], capture_output=True, text=True)
            self.assertEqual(res.returncode, 0, res.stderr)
            out = json.loads(res.stdout)
            self.assertEqual(out["shortParts"], ["Texto curto."])
            self.assertEqual(len(out["parts"]), 2)
            self.assertTrue(out["parts"][0].endswith(" 1/2"))
            self.assertTrue(out["parts"][1].endswith(" 2/2"))
            for p in out["parts"]:
                self.assertLessEqual(len(p), 300)
            self.assertLessEqual(len(out["cwParts"][0]) + 28, 300)
            self.assertGreaterEqual(len(out["manyParts"]), 10)
            for idx, p in enumerate(out["manyParts"]):
                self.assertLessEqual(len(p), 100)
                self.assertTrue(p.endswith(f" {idx + 1}/{len(out['manyParts'])}"))


class ScheduledPostsTests(unittest.TestCase):
    def setUp(self):
        import tempfile
        from pathlib import Path
        from unittest import mock

        self.tmpdir = tempfile.TemporaryDirectory()
        self.sched_path = Path(self.tmpdir.name) / "scheduled_posts.json"
        self.patch_path = mock.patch.object(app, "SCHEDULED_POSTS_PATH", self.sched_path)
        self.patch_path.start()

        self.bsky_client = mock.Mock()
        self.masto_client = mock.Mock()
        self.patch_clients = mock.patch.dict(
            app.CLIENTS, {"bluesky": self.bsky_client, "mastodon": self.masto_client}
        )
        self.patch_clients.start()

    def tearDown(self):
        self.patch_clients.stop()
        self.patch_path.stop()
        self.tmpdir.cleanup()

    def _req(self, method, path, body=None):
        import io
        raw = b"" if body is None else json.dumps(body).encode("utf-8")
        h = object.__new__(app.H)
        h.path = path
        h.headers = {
            "Host": "127.0.0.1:%d" % app.PORT,
            "Content-Length": str(len(raw)),
            "X-CSRF-Token": app.SESSION_TOKEN,
        }
        h.rfile = io.BytesIO(raw)
        h.wfile = io.BytesIO()
        h.sent = []
        h.send_response = lambda code: h.sent.append(("code", code))
        h.send_header = lambda k, v: h.sent.append((k, v))
        h.end_headers = lambda: None
        if method == "GET":
            h.do_GET()
        else:
            h.do_POST()
        code = [v for k, v in h.sent if k == "code"][0]
        return code, json.loads(h.wfile.getvalue())

    def test_scheduled_persistence_and_0600_perms(self):
        import os, stat
        app.save_scheduled_posts([{"id": "a1", "scheduled_at": 2000000000, "status": "pending", "payload": {"text": "oi", "targets": ["bluesky"]}}])
        loaded = app.load_scheduled_posts()
        self.assertEqual(len(loaded), 1)
        self.assertEqual(loaded[0]["id"], "a1")
        if os.name == "posix":
            self.assertEqual(stat.S_IMODE(os.stat(self.sched_path).st_mode), 0o600)

    def test_scheduled_crud_and_missed_startup(self):
        import time
        future_ts = int(time.time()) + 3600
        # Reject past date
        code_past, _ = self._req("POST", "/api/scheduled", {
            "scheduled_at": int(time.time()) - 600,
            "payload": {"text": "passado", "targets": ["bluesky"]}
        })
        self.assertEqual(code_past, 400)

        # Create scheduled post
        code, res = self._req("POST", "/api/scheduled", {
            "scheduled_at": future_ts,
            "payload": {"text": "Post agendado!", "targets": ["bluesky", "mastodon"]}
        })
        self.assertEqual(code, 200)
        self.assertTrue(res["ok"])
        item_id = res["item"]["id"]
        self.assertEqual(res["item"]["status"], "pending")

        # List
        code_g, res_g = self._req("GET", "/api/scheduled")
        self.assertEqual(code_g, 200)
        self.assertEqual(len(res_g["items"]), 1)

        # Simulate missed on startup (>120s overdue)
        items = app.load_scheduled_posts()
        items[0]["scheduled_at"] = int(time.time()) - 600
        app.save_scheduled_posts(items)
        self.assertTrue(app.mark_missed_scheduled_posts())
        items = app.load_scheduled_posts()
        self.assertEqual(items[0]["status"], "missed")
        self.bsky_client.post.assert_not_called()

        # Reschedule brings it back to pending
        new_ts = int(time.time()) + 7200
        code_u, res_u = self._req("POST", "/api/scheduled/update", {
            "id": item_id,
            "scheduled_at": new_ts
        })
        self.assertEqual(code_u, 200)
        self.assertEqual(res_u["item"]["status"], "pending")
        self.assertEqual(res_u["item"]["scheduled_at"], new_ts)

        # Delete
        code_d, res_d = self._req("POST", "/api/scheduled/delete", {"id": item_id})
        self.assertEqual(code_d, 200)
        self.assertEqual(res_d["items"], [])

    def test_scheduled_due_execution_and_partial_retry_without_duplicate(self):
        import time
        due_ts = int(time.time()) - 10
        app.save_scheduled_posts([{
            "id": "p1",
            "scheduled_at": due_ts,
            "created_at": due_ts - 100,
            "updated_at": due_ts - 100,
            "status": "pending",
            "payload": {"text": "Olá ambas!", "targets": ["bluesky", "mastodon"]},
            "results": {},
            "error": ""
        }])

        self.bsky_client.post.return_value = {"uri": "at://did:plc:1/app.bsky.feed.post/1", "cid": "c1"}
        self.masto_client.post.side_effect = RuntimeError("Timeout Mastodon")

        processed = app.process_due_scheduled_posts(now=int(time.time()))
        self.assertEqual(len(processed), 1)
        self.assertEqual(processed[0]["status"], "partial")
        self.assertEqual(processed[0]["results"]["bluesky"], "ok")
        self.assertIn("Timeout Mastodon", processed[0]["results"]["mastodon"])
        self.assertEqual(self.bsky_client.post.call_count, 1)
        self.assertEqual(self.masto_client.post.call_count, 1)

        # Retry via /api/scheduled/run_now must NOT post to bluesky again!
        self.masto_client.post.side_effect = None
        self.masto_client.post.return_value = {"id": "m1"}
        code, res = self._req("POST", "/api/scheduled/run_now", {"id": "p1"})
        self.assertEqual(code, 200)
        self.assertEqual(res["item"]["status"], "published")
        self.assertEqual(res["item"]["results"], {"bluesky": "ok", "mastodon": "ok"})
        self.assertEqual(self.bsky_client.post.call_count, 1)
        self.assertEqual(self.masto_client.post.call_count, 2)

        # Clear published
        code_c, res_c = self._req("POST", "/api/scheduled/delete", {"action": "clear_published"})
        self.assertEqual(code_c, 200)
        self.assertEqual(res_c["items"], [])

    def test_scheduled_frontend_elements(self):
        from pathlib import Path
        html = _read_frontend()
        for marker in [
            'id="scheduledBtn"',
            'id="scheduledBadge"',
            'id="scheduleOpenBtn"',
            'id="schedulePickerBar"',
            'id="scheduledOverlay"',
            'id="scheduledList"',
            "function buildCurrentPostPayload(",
            "function openScheduledModal(",
            "function renderScheduledList(",
            "/api/scheduled/run_now",
            "status_missed:",
        ]:
            self.assertIn(marker, html)

    def test_mention_autocomplete_and_handle_mapping_feature(self):
        import json, re, shutil, subprocess
        from pathlib import Path

        html = _read_frontend()
        for marker in [
            'id="mentionAcMenu"',
            'id="mentionMapNote"',
            'id="handleMapSection"',
            'id="mapBskyHandleInput"',
            'id="mapMastoHandleInput"',
            'id="addHandleMapBtn"',
            'id="handleMapList"',
            'id="handleMapSuggestions"',
            "mastosky_handle_mappings",
            "function normalizeHandleToken(",
            "function findMappedHandle(",
            "function applyHandleMappings(",
            "function countActiveMappedMentions(",
            "function renderHandleMappingsUI(",
            "function updateMentionAutocomplete(",
            "function insertMentionAc(",
            "handle_map_title:",
            "mention_mapped_note:",
        ]:
            self.assertIn(marker, html)

        node_bin = shutil.which("node")
        if node_bin:
            m = re.search(
                r"(function normalizeHandleToken[\s\S]*?function countActiveMappedMentions[\s\S]*?)(?=\n[ \t]*function )",
                html,
            )
            self.assertIsNotNone(m, "Funções de mapeamento de handles não encontradas")
            js_test = """
const localStorage = { getItem: () => null, setItem: () => {} };
""" + m.group(1) + """
handleMappings = [{ bluesky: "@alice.bsky.social", mastodon: "@alice@mastodon.social", name: "Alice" }];
const crosstalkDiscoveredPairs = new Map([
  ["@bob.bsky.social|@bob@fosstodon.org", { bluesky: "@bob.bsky.social", mastodon: "@bob@fosstodon.org", name: "Bob" }]
]);
const mastoRes = applyHandleMappings("Olá @alice.bsky.social e @bob.bsky.social!", "mastodon");
const bskyRes = applyHandleMappings("Olá @alice@mastodon.social!", "bluesky");
const cnt = countActiveMappedMentions("Oi @alice.bsky.social e @desconhecido.bsky.social", ["mastodon", "bluesky"]);
console.log(JSON.stringify({ mastoRes, bskyRes, cnt }));
"""
            res = subprocess.run([node_bin, "-e", js_test], capture_output=True, text=True)
            self.assertEqual(res.returncode, 0, res.stderr)
            out = json.loads(res.stdout)
            self.assertEqual(out["mastoRes"]["text"], "Olá @alice@mastodon.social e @bob@fosstodon.org!")
            self.assertEqual(out["mastoRes"]["changed"], 2)
            self.assertEqual(out["bskyRes"]["text"], "Olá @alice.bsky.social!")
            self.assertEqual(out["bskyRes"]["changed"], 1)
            self.assertEqual(out["cnt"], 1)

    def test_timeline_filters_and_catchup_feature(self):
        from pathlib import Path
        from unittest import mock

        html = _read_frontend()
        for marker in [
            'id="tlFilterBar"',
            'data-tl-net="all"',
            'data-tl-net="bluesky"',
            'data-tl-net="mastodon"',
            'id="tlHideBoostsBtn"',
            'id="catchUpBtn"',
            'id="catchUpOverlay"',
            'id="catchUpHoursPills"',
            'id="catchUpAiBtn"',
            'id="catchUpFeed"',
            "mastosky_tl_filter_net",
            "mastosky_tl_hide_boosts",
            "function getFilteredTimelineItems(",
            "function getCatchUpRankedPosts(",
            "function generateCatchUpAiSummary(",
            "/api/catchup_summary",
        ]:
            self.assertIn(marker, html)

        with mock.patch.object(app, "CFG", {"ai": {"provider": "gemini", "gemini_key": "k"}}):
            with mock.patch.object(app, "http", return_value={
                "candidates": [{"content": {"parts": [{"text": "• Tópico 1\n• Tópico 2"}]}}]
            }):
                code, res = self._req("POST", "/api/catchup_summary", {
                    "hours": 12,
                    "lang": "pt",
                    "posts": [{"author": "Alice", "network": "bluesky", "text": "Novidades hoje!"}]
                })
                self.assertEqual(code, 200)
                self.assertTrue(res["ok"])
                self.assertIn("Tópico 1", res["summary"])

        # Empty posts returns ok=False cleanly
        code_e, res_e = self._req("POST", "/api/catchup_summary", {"posts": [], "hours": 6})
        self.assertEqual(code_e, 200)
        self.assertFalse(res_e["ok"])

    def test_article_reader_endpoint_and_ssrf_block(self):
        from pathlib import Path
        from unittest import mock

        sample_html = (
            "<html><head><title>Artigo Teste</title>"
            '<meta name="author" content="Maria">'
            '<meta property="og:site_name" content="Jornal Teste">'
            "</head><body>"
            "<nav>Menu principal ignorado</nav>"
            "<article><h1>Título do Artigo</h1>"
            "<p>Este é o primeiro parágrafo completo de um artigo jornalístico para validar a extração limpa no MastoSky.</p>"
            "<blockquote>Citação importante dentro do artigo para testar formatação limpa.</blockquote>"
            "<ul><li>Primeiro ponto relevante da lista de factos do artigo.</li></ul>"
            "<script>console.log('ignorar script');</script>"
            "</article>"
            "<footer>Rodapé com cookies ignorado</footer>"
            "</body></html>"
        ).encode("utf-8")

        class _FakeResp:
            def __init__(self, data):
                self._data = data
                self.headers = self
            def get_content_type(self):
                return "text/html"
            def get_content_charset(self):
                return "utf-8"
            def read(self, _n=None):
                return self._data
            def __enter__(self):
                return self
            def __exit__(self, *args):
                return False

        app._READER_CACHE.clear()
        with mock.patch.object(app, "_validate_remote_http_url", return_value=("https://example.com/artigo", mock.Mock(netloc="example.com"))):
            with mock.patch.object(app, "_urlopen_remote", return_value=_FakeResp(sample_html)):
                code, res = self._req("GET", "/api/reader?url=https%3A%2F%2Fexample.com%2Fartigo")
                self.assertEqual(code, 200)
                self.assertTrue(res["ok"])
                self.assertEqual(res["author"], "Maria")
                self.assertEqual(res["site_name"], "Jornal Teste")
                texts = " ".join(b["text"] for b in res["blocks"])
                self.assertIn("primeiro parágrafo completo", texts)
                self.assertIn("Citação importante", texts)
                self.assertNotIn("Menu principal ignorado", texts)
                self.assertNotIn("ignorar script", texts)
                self.assertNotIn("Rodapé com cookies ignorado", texts)

        # SSRF protection on localhost
        code_bad, res_bad = self._req("GET", "/api/reader?url=http%3A%2F%2F127.0.0.1%3A8000%2Fsecret")
        self.assertEqual(code_bad, 400)
        self.assertFalse(res_bad["ok"])

        html = _read_frontend()
        for marker in [
            "ext-read-btn",
            'id="readerOverlay"',
            'id="readerContent"',
            'id="readerFontIncBtn"',
            'id="readerFontDecBtn"',
            "function openArticleReader(",
            "function closeReaderModal(",
            "/api/reader?url=",
        ]:
            self.assertIn(marker, html)

    def test_dual_progress_rings_feature(self):
        from pathlib import Path
        html = _read_frontend()
        for marker in [
            'id="countRings"',
            ".count-rings",
            ".count-ring.net-bluesky",
            ".count-ring.net-mastodon",
            "function updateCountRings(",
            "updateCountRings(targets, lenMasto, lenBsky, isHybridAutoThread);",
        ]:
            self.assertIn(marker, html)

    def test_security_hardening_ssrf_tls_and_masked_ai_keys(self):
        # 1. DNS que resolve para IP privado/loopback deve ser bloqueado
        fake_info = [(app.socket.AF_INET, app.socket.SOCK_STREAM, 6, "", ("127.0.0.1", 0))]
        with mock.patch.object(app.socket, "getaddrinfo", return_value=fake_info):
            with self.assertRaises(ValueError):
                app._validate_remote_http_url("https://rebind.example.com/a")

        # 2. _urlopen_remote não deve fazer fallback para contexto TLS sem verificação
        with mock.patch.object(app.ssl, "_create_unverified_context") as unverified_mock:
            fake_opener = mock.MagicMock()
            fake_opener.open.side_effect = RuntimeError("tls error")
            with mock.patch.object(app.urllib.request, "build_opener", return_value=fake_opener):
                with self.assertRaises(RuntimeError):
                    app._urlopen_remote(app.urllib.request.Request("https://example.com"))
            unverified_mock.assert_not_called()

        # 3. /api/status não deve expor gemini_key nem openai_key em texto limpo
        with mock.patch.object(app, "CFG", {"ai": {"provider": "gemini", "gemini_key": "AIzaSecret", "openai_key": "sk-secret"}}):
            code, status_data = self._req("GET", "/api/status")
            self.assertEqual(code, 200)
            self.assertEqual(status_data["ai"]["gemini_key"], "")
            self.assertEqual(status_data["ai"]["openai_key"], "")
            self.assertTrue(status_data["ai"]["has_gemini_key"])
            self.assertTrue(status_data["ai"]["has_openai_key"])

    def test_mastodon_edit_status_and_frontend_edit_feature(self):
        m = app.Masto({"instance": "https://mastodon.social", "token": "tok"})
        m.me = {"id": "42", "acct": "user"}

        def fake_call(method, path, data=None, form=False):
            if method == "GET" and path == "/api/v1/statuses/99/source":
                return {"id": "99", "text": "Texto original", "spoiler_text": "CW"}
            if method == "GET" and path == "/api/v1/statuses/99":
                return {"id": "99", "media_attachments": [{"id": "m1"}]}
            if method == "PUT" and path == "/api/v1/statuses/99":
                self.assertEqual(data["status"], "Texto editado")
                self.assertEqual(data["spoiler_text"], "CW2")
                self.assertEqual(data["media_ids"], ["m1"])
                return {
                    "id": "99",
                    "url": "https://mastodon.social/@user/99",
                    "content": "<p>Texto editado</p>",
                    "spoiler_text": "CW2",
                    "created_at": "2026-11-18T22:00:00Z",
                    "account": {"id": "42", "acct": "user", "display_name": "User", "avatar": "", "url": ""},
                    "replies_count": 0,
                    "reblogs_count": 0,
                    "favourites_count": 0,
                    "media_attachments": [],
                }
            raise AssertionError(f"Unexpected call: {method} {path}")

        with mock.patch.object(m, "call", side_effect=fake_call):
            src = m.get_status_source("99")
            self.assertEqual(src["text"], "Texto original")
            self.assertEqual(src["media_ids"], ["m1"])

            with mock.patch.dict(app.CLIENTS, {"mastodon": m}, clear=False):
                code, res_src = self._req("GET", "/api/post_source?network=mastodon&id=99")
                self.assertEqual(code, 200)
                self.assertTrue(res_src["ok"])
                self.assertEqual(res_src["text"], "Texto original")

                code_ed, res_ed = self._req("POST", "/api/edit", {
                    "network": "mastodon",
                    "ref": {"id": "99"},
                    "text": "Texto editado",
                    "cw": "CW2",
                    "media_ids": ["m1"],
                })
                self.assertEqual(code_ed, 200)
                self.assertTrue(res_ed["ok"])
                self.assertEqual(res_ed["item"]["cw"], "CW2")

        html = _read_frontend()
        for marker in [
            'id="editPostOverlay"',
            "act-edit",
            "function openEditPostModal(",
            "function submitEditPost(",
            "function reeditBlueskyPost(",
        ]:
            self.assertIn(marker, html)

    def test_view_mode_toggle_and_settings_listeners_present(self):
        js = _read_js()
        for marker in [
            '$("viewToggleBtn").onclick = () => applyViewMode(viewMode === "deck" ? "single" : "deck")',
            '$("cfgViewModeSelect").onchange = (e) => applyViewMode(e.target.value)',
            '$("cfgNavModeSelect").onchange = (e) => setNavMode(e.target.value)',
            '$("cfgLangSelect").onchange = (e) => setLang(e.target.value)',
            '$("cfgCrosstalkDedup").onchange =',
            '$("cfgWarnMissingAlt").onchange =',
            '$("cfgBoostCluster").onchange =',
            "persistDeckColumns();",
            'if (colEl) colEl.hidden = false;',
            'if ($("deckAddColCard")) $("deckAddColCard").hidden = true;',
            'if ($("colThread") && !$("colThread").hidden)',
            "closeDeckThread();",
            "function flushDeckHitTestLayers(",
            "flushDeckHitTestLayers(savedScrollMap);",
            "if (colThread && !colThread.hidden && !addedThread)",
            "if (deckColumns.includes(c)) return;",
            "if (tab === colId)",
            'if (viewMode === "deck" && !deckColumns.includes(initTab))',
            "setTab(initTab, true);",
            "function setTab(newTab, isInit = false)",
            "if (!isInit && !deckColumns.includes(newTab) && ALL_DECK_COLS.includes(newTab))",
        ]:
            self.assertIn(marker, js)

    def test_gif_search_and_endpoint(self):
        v2_payload = {
            "results": [
                {
                    "id": "k1",
                    "content_description": "Funny cat nodding",
                    "media_formats": {
                        "gif": {"url": "https://static.klipy.com/ii/abc/cat.gif", "dims": [480, 360], "size": 1200000},
                        "tinygif": {"url": "https://static.klipy.com/ii/abc/cat_tiny.gif", "dims": [220, 165], "size": 150000},
                    },
                },
                {
                    "id": "k1_dup",
                    "content_description": "Funny cat nodding duplicate",
                    "media_formats": {
                        "gif": {"url": "https://static.klipy.com/ii/abc/other_variant.gif", "dims": [480, 360], "size": 1200000},
                        "tinygif": {"url": "https://static.klipy.com/ii/abc/cat_tiny_2.gif", "dims": [220, 165], "size": 150000},
                    },
                },
            ],
            "next": "pos_2",
        }
        v1_payload = {
            "results": [
                {
                    "id": "t1",
                    "title": "Applause",
                    "media": [
                        {
                            "gif": {"url": "https://media.tenor.com/xyz/clap.gif", "dims": [498, 280], "size": 800000},
                            "tinygif": {"url": "https://media.tenor.com/xyz/clap_tiny.gif", "dims": [220, 124]},
                        }
                    ],
                }
            ],
            "next": "2",
        }

        with mock.patch("app.http", return_value=v2_payload) as mock_http:
            res = app.search_gifs(query="cats", limit=12, locale="pt")
            self.assertTrue(res["ok"])
            self.assertEqual(res["next"], "pos_2")
            self.assertEqual(len(res["results"]), 1)
            item = res["results"][0]
            self.assertEqual(item["gif_url"], "https://static.klipy.com/ii/abc/cat.gif?hh=360&ww=480")
            self.assertEqual(item["preview_url"], "https://static.klipy.com/ii/abc/cat_tiny.gif")
            self.assertEqual(item["alt"], "Funny cat nodding")
            self.assertEqual(item["width"], 480)
            self.assertEqual(item["height"], 360)
            called_url = mock_http.call_args[0][1]
            self.assertIn("https://gifs.bsky.app/klipy/v2/search", called_url)
            self.assertIn("q=cats", called_url)

        with mock.patch("app.http", return_value=v1_payload) as mock_http:
            code, ep_data = self._req("GET", "/api/gifs?lang=en&limit=10")
            self.assertEqual(code, 200)
            self.assertTrue(ep_data["ok"])
            self.assertEqual(ep_data["results"][0]["gif_url"], "https://media.tenor.com/xyz/clap.gif?hh=280&ww=498")
            self.assertIn("https://gifs.bsky.app/klipy/v2/featured", mock_http.call_args[0][1])

    def test_extract_bsky_embed_recognizes_animated_gifs(self):
        for uri in (
            "https://static.klipy.com/ii/123/happy.gif?hh=300&ww=400",
            "https://media.tenor.com/abc/dance.gif?hh=280&ww=498",
        ):
            m, q = app.extract_bsky_embed({
                "$type": "app.bsky.embed.external#view",
                "external": {
                    "uri": uri,
                    "thumb": "https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:x/cid@jpeg",
                    "title": "Happy Dance GIF",
                    "description": "ALT: Someone dancing joyfully",
                },
            })
            self.assertIsNone(q)
            self.assertEqual(len(m), 1)
            self.assertEqual(m[0]["type"], "image")
            self.assertTrue(m[0]["is_gif"])
            self.assertEqual(m[0]["url"], uri)
            self.assertEqual(m[0]["alt"], "Someone dancing joyfully")

    def test_post_gif_bluesky_external_and_mastodon_media(self):
        b = app.Bsky({"handle": "u.bsky.social", "app_password": "p"})
        b.jwt = "jwt"
        b.did = "did:plc:me"
        b.pds = "https://bsky.social"
        fake_blob = {"$type": "blob", "ref": {"$link": "bafkgifthumb"}, "mimeType": "image/jpeg", "size": 64}
        bsky_calls = []

        def fake_bsky_call(method, xrpc, payload=None, params=None):
            bsky_calls.append((method, xrpc, payload))
            return {"uri": "at://did:plc:me/app.bsky.feed.post/gif1", "cid": "cidgif1"}

        b.call = fake_bsky_call
        b.upload_blob = mock.MagicMock(return_value=fake_blob)

        m = app.Masto({"instance": "https://mastodon.social", "token": "tok"})
        m.upload_media = mock.MagicMock(return_value="masto_gif_1")
        m.wait_for_media_processing = mock.MagicMock(return_value="masto_gif_1")
        masto_calls = []

        def fake_masto_call(method, path, data=None, params=None, timeout=30):
            masto_calls.append((method, path, data))
            if len(masto_calls) == 1:
                raise app.ApiError('422: {"error":"Não é possível anexar ficheiros que ainda não acabaram de ser processados."}', status=422)
            return {"id": "999"}

        m.call = fake_masto_call

        gif_b64 = base64.b64encode(b"GIF89a\x01\x00\x01\x00\x00\xff\x00;").decode("ascii")
        thumb_b64 = base64.b64encode(b"\xff\xd8\xffthumb").decode("ascii")
        payload = {
            "text": "Olha este GIF!",
            "targets": ["bluesky", "mastodon"],
            "lang": "pt",
            "images": [
                {
                    "data": "data:image/gif;base64," + gif_b64,
                    "thumb_data": "data:image/jpeg;base64," + thumb_b64,
                    "alt": "Gato a dançar",
                    "is_gif": True,
                    "gif_url": "https://static.klipy.com/ii/1/dance.gif?hh=240&ww=320",
                    "aspectRatio": {"width": 320, "height": 240},
                }
            ],
        }
        with mock.patch("app.time.sleep"):
            with mock.patch.dict(app.CLIENTS, {"bluesky": b, "mastodon": m}, clear=True):
                code, res = app.execute_post_payload(payload)

        self.assertEqual(code, 200)
        self.assertEqual(res, {"bluesky": "ok", "mastodon": "ok"})

        rec = bsky_calls[0][2]["record"]
        self.assertEqual(rec["embed"]["$type"], "app.bsky.embed.external")
        ext = rec["embed"]["external"]
        self.assertEqual(ext["uri"], "https://static.klipy.com/ii/1/dance.gif?hh=240&ww=320")
        self.assertEqual(ext["title"], "Gato a dançar")
        self.assertEqual(ext["description"], "ALT: Gato a dançar")
        self.assertEqual(ext["thumb"], fake_blob)
        b.upload_blob.assert_called_once_with(b"\xff\xd8\xffthumb", "image/jpeg")

        m.upload_media.assert_called_once()
        up_args = m.upload_media.call_args[0]
        self.assertTrue(up_args[0].startswith(b"GIF89a"))
        self.assertEqual(up_args[1], "image/gif")
        self.assertEqual(up_args[2], "Gato a dançar")
        m.wait_for_media_processing.assert_any_call("masto_gif_1")
        self.assertEqual(len(masto_calls), 2)
        self.assertEqual(masto_calls[1][2]["media_ids"], ["masto_gif_1"])

    def test_gif_picker_frontend_markers(self):
        html = _read_frontend()
        for marker in [
            'id="gifBtn"',
            'id="gifPickerOverlay"',
            'id="gifSearchInput"',
            'id="gifCategoriesBar"',
            'id="gifGrid"',
            "function openGifPicker(",
            "function closeGifPicker(",
            "function selectGifItem(",
            "function loadGifsForPicker(",
            "media-gif-badge",
            "prev-gif-badge",
        ]:
            self.assertIn(marker, html)

    def test_in_app_post_link_interception_and_thread_resolution(self):
        b = app.Bsky({"handle": "u.bsky.social", "app_password": "p"})
        b.jwt = "jwt"
        b.did = "did:plc:me"
        b.resolve_handle = mock.MagicMock(return_value="did:plc:irmaolucia")
        fake_thread = {
            "thread": {
                "$type": "app.bsky.feed.defs#threadViewPost",
                "post": {
                    "uri": "at://did:plc:irmaolucia/app.bsky.feed.post/3kxyz",
                    "cid": "cid_x",
                    "author": {"did": "did:plc:irmaolucia", "handle": "irmaolucia.bsky.social", "displayName": "Irmã Lúcia"},
                    "record": {"text": "Post original", "createdAt": "2026-11-21T09:00:00Z"},
                },
                "replies": [],
            }
        }
        with mock.patch.object(b, "call", return_value=fake_thread) as mock_bcall:
            res_b = b.thread({"url": "https://bsky.app/profile/irmaolucia.bsky.social/post/3kxyz"})
        b.resolve_handle.assert_called_once_with("irmaolucia.bsky.social")
        self.assertEqual(mock_bcall.call_args[1]["params"]["uri"], "at://did:plc:irmaolucia/app.bsky.feed.post/3kxyz")
        self.assertEqual(res_b["focus"]["name"], "Irmã Lúcia")

        m = app.Masto({"instance": "https://masto.pt", "token": "tok"})

        def fake_masto_call(method, path, data=None, params=None, timeout=30):
            if path == "/api/v2/search":
                self.assertEqual(params["q"], "https://mastodon.social/@user/998877")
                self.assertEqual(params["resolve"], "true")
                return {"statuses": [{"id": "554433"}]}
            if path == "/api/v1/statuses/554433":
                return {
                    "id": "554433",
                    "url": "https://mastodon.social/@user/998877",
                    "content": "<p>Federado</p>",
                    "created_at": "2026-11-21T09:00:00Z",
                    "account": {"id": "9", "acct": "user@mastodon.social", "display_name": "User", "avatar": "", "url": ""},
                    "replies_count": 0,
                    "reblogs_count": 0,
                    "favourites_count": 0,
                    "media_attachments": [],
                }
            if path == "/api/v1/statuses/554433/context":
                return {"ancestors": [], "descendants": []}
            raise AssertionError(f"Unexpected call: {method} {path}")

        with mock.patch.object(m, "call", side_effect=fake_masto_call):
            res_m = m.thread({"url": "https://mastodon.social/@user/998877", "id": "998877"})
        self.assertEqual(res_m["focus"]["ref"]["id"], "554433")

        js = _read_js()
        for marker in [
            "const mBskyPost =",
            "const mMastoPost =",
            'openThread({ network: "bluesky", url: href, ref: { url: href } }',
            'openThread({ network: "mastodon", url: href, ref: { url: href, id: mMastoPost[1] } }',
        ]:
            self.assertIn(marker, js)

    def test_direct_login_bluesky_and_mastodon_oauth(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmpdir:
            cfg_path = Path(tmpdir) / "config.json"

            def fake_write_config(cfg_obj, path=None):
                p = Path(path or cfg_path)
                p.write_text(json.dumps(cfg_obj, indent=2), encoding="utf-8")

            def post_req(path, body):
                raw = json.dumps(body).encode("utf-8")
                h = object.__new__(app.H)
                h.path = path
                h.headers = {
                    "Host": f"127.0.0.1:{app.PORT}",
                    "X-CSRF-Token": app.SESSION_TOKEN,
                    "Content-Length": str(len(raw)),
                    "Content-Type": "application/json",
                }
                h.rfile = io.BytesIO(raw)
                h.wfile = io.BytesIO()
                h.sent = []
                h.send_response = lambda code: h.sent.append(("code", code))
                h.send_header = lambda k, v: h.sent.append((k, v))
                h.end_headers = lambda: None
                h.do_POST()
                code = [v for k, v in h.sent if k == "code"][0]
                return code, json.loads(h.wfile.getvalue().decode("utf-8"))

            def get_req(path, origin=None):
                h = object.__new__(app.H)
                h.path = path
                h.headers = {"Host": f"127.0.0.1:{app.PORT}"}
                if origin:
                    h.headers["Origin"] = origin
                h.wfile = io.BytesIO()
                h.sent = []
                h.send_response = lambda code: h.sent.append(("code", code))
                h.send_header = lambda k, v: h.sent.append((k, v))
                h.end_headers = lambda: None
                h.do_GET()
                code = [v for k, v in h.sent if k == "code"][0]
                return code, h.wfile.getvalue().decode("utf-8")

            with mock.patch.object(app, "CFG_PATH", cfg_path), \
                 mock.patch.object(app, "CFG", {"port": app.PORT}), \
                 mock.patch.object(app, "CLIENTS", {}), \
                 mock.patch.object(app, "write_config", side_effect=fake_write_config):

                # 1. Bluesky 2FA exigido
                err_2fa = '{"error":"AuthFactorTokenRequired","message":"A sign in code has been sent to your email address"}'
                with mock.patch("app.http", side_effect=app.ApiError(f"401: {err_2fa}", status=401, body=err_2fa)):
                    c_2fa, r_2fa = post_req("/api/auth/bluesky/login", {
                        "handle": "@alice.bsky.social",
                        "password": "main-secret-password",
                    })
                self.assertEqual(c_2fa, 200)
                self.assertFalse(r_2fa["ok"])
                self.assertTrue(r_2fa["requires_2fa"])

                # 2. Bluesky login direto com 2FA + geração automática de App Password
                def fake_bsky_login_http(method, url, data=None, token=None, headers=None, timeout=30):
                    if url.endswith("/xrpc/com.atproto.server.createSession"):
                        self.assertEqual(data["identifier"], "alice.bsky.social")
                        self.assertEqual(data["password"], "main-secret-password")
                        self.assertEqual(data["authFactorToken"], "12345-67890")
                        return {
                            "accessJwt": "jwt_main_1",
                            "refreshJwt": "ref_main_1",
                            "did": "did:plc:alice123",
                            "handle": "alice.bsky.social",
                            "didDoc": {
                                "service": [{
                                    "id": "#atproto_pds",
                                    "type": "AtprotoPersonalDataServer",
                                    "serviceEndpoint": "https://enoki.us-east.host.bsky.network",
                                }]
                            },
                        }
                    if url == "https://enoki.us-east.host.bsky.network/xrpc/com.atproto.server.createAppPassword":
                        self.assertEqual(token, "jwt_main_1")
                        self.assertTrue(data.get("privileged"))
                        return {"name": data["name"], "password": "auto-gen-app-pw"}
                    raise AssertionError(f"URL inesperada: {url}")

                with mock.patch("app.http", side_effect=fake_bsky_login_http):
                    c_ok, r_ok = post_req("/api/auth/bluesky/login", {
                        "handle": "@alice.bsky.social",
                        "password": "main-secret-password",
                        "auth_factor_token": "12345-67890",
                    })
                self.assertEqual(c_ok, 200)
                self.assertTrue(r_ok["ok"])
                self.assertTrue(r_ok["auto_app_password"])
                self.assertEqual(r_ok["handle"], "alice.bsky.social")
                self.assertEqual(app.CFG["bluesky"]["app_password"], "auto-gen-app-pw")
                self.assertNotEqual(app.CFG["bluesky"]["app_password"], "main-secret-password")
                self.assertEqual(app.CFG["bluesky"]["pds"], "https://enoki.us-east.host.bsky.network")
                self.assertIn("bluesky", app.CLIENTS)
                self.assertEqual(app.CLIENTS["bluesky"].jwt, "jwt_main_1")
                self.assertEqual(app.CLIENTS["bluesky"].pds, "https://enoki.us-east.host.bsky.network")

                # 3. Fallback quando createAppPassword falha (utilizador já entrou com App Password)
                def fake_bsky_app_pw_http(method, url, data=None, token=None, headers=None, timeout=30):
                    if url.endswith("/xrpc/com.atproto.server.createSession"):
                        return {
                            "accessJwt": "jwt_main_2",
                            "refreshJwt": "ref_main_2",
                            "did": "did:plc:alice123",
                            "handle": "alice.bsky.social",
                        }
                    if url.endswith("/xrpc/com.atproto.server.createAppPassword"):
                        raise app.ApiError("400: App passwords cannot create other app passwords", status=400)
                    raise AssertionError(f"URL inesperada: {url}")

                with mock.patch("app.http", side_effect=fake_bsky_app_pw_http):
                    c_fb, r_fb = post_req("/api/auth/bluesky/login", {
                        "handle": "alice.bsky.social",
                        "password": "abcd-efgh-ijkl-mnop",
                    })
                self.assertEqual(c_fb, 200)
                self.assertTrue(r_fb["ok"])
                self.assertFalse(r_fb["auto_app_password"])
                self.assertEqual(app.CFG["bluesky"]["app_password"], "abcd-efgh-ijkl-mnop")

                # 4. Mastodon OAuth: /api/auth/mastodon/start + /api/auth/mastodon/callback
                def fake_masto_oauth_http(method, url, data=None, token=None, headers=None, timeout=30):
                    if url == "https://mastodon.social/api/v1/apps":
                        self.assertEqual(data["client_name"], "MastoSky")
                        self.assertIn("/api/auth/mastodon/callback", data["redirect_uris"])
                        return {"client_id": "m_cid", "client_secret": "m_sec"}
                    if url == "https://mastodon.social/oauth/token":
                        self.assertEqual(data["grant_type"], "authorization_code")
                        self.assertEqual(data["code"], "oauth_code_123")
                        return {"access_token": "masto_access_tok_999"}
                    if url == "https://mastodon.social/api/v1/accounts/verify_credentials":
                        self.assertEqual(token, "masto_access_tok_999")
                        return {"id": "77", "acct": "alice"}
                    raise AssertionError(f"URL inesperada: {url}")

                with mock.patch("app.http", side_effect=fake_masto_oauth_http), \
                     mock.patch("app._validate_remote_http_url"):
                    c_start, r_start = post_req("/api/auth/mastodon/start", {
                        "instance": "mastodon.social",
                        "client_origin": f"http://127.0.0.1:{app.PORT}",
                    })
                    self.assertEqual(c_start, 200)
                    self.assertTrue(r_start["ok"])
                    self.assertEqual(r_start["instance"], "https://mastodon.social")
                    self.assertIn("https://mastodon.social/oauth/authorize?", r_start["authorize_url"])
                    state = r_start["state"]

                    # Callback deve ser aceite mesmo se o browser enviar Origin externo após redirect
                    c_cb, body_cb = get_req(
                        f"/api/auth/mastodon/callback?code=oauth_code_123&state={app.urllib.parse.quote(state)}",
                        origin="https://mastodon.social",
                    )
                self.assertEqual(c_cb, 200)
                self.assertIn("mastosky_oauth_complete", body_cb)
                self.assertIn("alice", body_cb)
                self.assertEqual(app.CFG["mastodon"]["token"], "masto_access_tok_999")
                self.assertEqual(app.CFG["mastodon"]["handle"], "alice")
                self.assertIn("mastodon", app.CLIENTS)

                # Estado inválido/reutilizado devolve 400
                c_bad_cb, _ = get_req("/api/auth/mastodon/callback?code=x&state=invalido")
                self.assertEqual(c_bad_cb, 400)

                # 5. /api/status expõe auto_app_password e handle do Mastodon
                c_st, body_st = get_req("/api/status")
                self.assertEqual(c_st, 200)
                st_data = json.loads(body_st)
                self.assertFalse(st_data["bluesky"]["auto_app_password"])
                self.assertEqual(st_data["mastodon"]["handle"], "alice")

                # 6. /api/auth/disconnect remove a rede escolhida
                c_disc, r_disc = post_req("/api/auth/disconnect", {"network": "mastodon"})
                self.assertEqual(c_disc, 200)
                self.assertTrue(r_disc["ok"])
                self.assertNotIn("mastodon", app.CFG)
                self.assertNotIn("mastodon", app.CLIENTS)
                self.assertIn("bluesky", app.CLIENTS)

        html = _read_frontend()
        for marker in [
            'id="btnBskyLogin"',
            'id="btnMastoOAuth"',
            'id="cfgBsky2faWrap"',
            'id="cfgBskyConnectedBar"',
            'id="cfgMastoConnectedBar"',
            'id="btnBskyDisconnect"',
            'id="btnMastoDisconnect"',
            "function updateSetupAccountsUI(",
            "async function loginBlueskyDirect(",
            "async function startMastodonOAuth(",
            "async function disconnectAccount(",
            "/api/auth/bluesky/login",
            "/api/auth/mastodon/start",
            "/api/auth/disconnect",
        ]:
            self.assertIn(marker, html)

    def test_no_terminal_release_and_docs_setup(self):
        root = Path(__file__).resolve().parent.parent
        release_yml = (root / ".github" / "workflows" / "release.yml").read_text(encoding="utf-8")
        for marker in [
            "macos-latest",
            "windows-latest",
            "ubuntu-latest",
            "MastoSky-macOS.zip",
            "MastoSky-Windows-x64.zip",
            "MastoSky-Linux-x64.tar.gz",
            "MastoSky-portable.zip",
            "pyinstaller",
        ]:
            self.assertIn(marker, release_yml)

        for doc_rel in ("docs/index.html", "README.md", "README.pt.md"):
            doc_txt = (root / doc_rel).read_text(encoding="utf-8")
            self.assertIn("releases/latest/download/MastoSky-macOS.zip", doc_txt)
            self.assertIn("releases/latest/download/MastoSky-Windows-x64.zip", doc_txt)
            self.assertIn("releases/latest/download/MastoSky-Linux-x64.tar.gz", doc_txt)
            self.assertIn("releases/latest/download/MastoSky-portable.zip", doc_txt)

        app_py = (root / "app.py").read_text(encoding="utf-8")
        self.assertIn("_MEIPASS", app_py)
        self.assertIn("EADDRINUSE", app_py)

    def test_phase1_to_4_security_perf_ux_and_features(self):
        import ipaddress
        import socket

        # 1. Proxy rejeita image/svg+xml para evitar scripts na origem da app
        svg_resp = mock.MagicMock()
        svg_resp.headers.get_content_type.return_value = "image/svg+xml"
        svg_resp.read.return_value = b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"
        svg_resp.__enter__.return_value = svg_resp
        svg_resp.__exit__.return_value = False
        with mock.patch("app._validate_remote_http_url", return_value=("https://example.com/evil.svg", mock.Mock())), \
             mock.patch("app._urlopen_remote", return_value=svg_resp):
            with self.assertRaises(ValueError):
                app.proxy_fetch_image("https://example.com/evil.svg")

        # 2. render_custom_emojis substitui apenas nós de texto e preserva atributos href
        rendered = app.render_custom_emojis(
            '<a href="https://example.com/:party:/:cat:">:cat:</a>',
            [{"shortcode": "cat", "url": "https://example.com/cat.png"}],
        )
        self.assertIn('href="https://example.com/:party:/:cat:"', rendered)
        self.assertIn('<img class="emoji" src="https://example.com/cat.png"', rendered)

        # 3. SSRF bloqueia IPs multicast/reserved e falha fechado em erro DNS
        with self.assertRaises(ValueError):
            app._check_ip_public(ipaddress.ip_address("224.0.0.1"))
        with mock.patch("app.socket.getaddrinfo", side_effect=socket.gaierror("fail")):
            with self.assertRaises(ValueError):
                app._validate_remote_http_url("https://nonexistent.invalid/test")

        # 4. Marcadores de performance, acessibilidade e funcionalidades Fase 4 no frontend
        html = _read_frontend()
        for marker in [
            "cleanupFeedMedia",
            "normalizeMutedUserHandle",
            "toggleMuteUser",
            "setNotifNet",
            'id="notifNetPills"',
            "getRecentSearches",
            "renderSearchEmptyState",
            "setUserProfileModalTab",
            'id="userProfileModalTabs"',
            "renderFeedErrorBanner",
            "restoreModalFocus",
        ]:
            self.assertIn(marker, html)

    def test_deck_desktop_visual_refinements(self):
        root = Path(__file__).resolve().parent.parent
        html_only = (root / "index.html").read_text(encoding="utf-8")
        css = (root / "app.css").read_text(encoding="utf-8")
        js = _read_js(root)

        # 1. Agrupamento do cabeçalho com separador vertical
        self.assertIn('class="header-nav-sep"', html_only)
        self.assertIn(".header-nav-sep", css)

        # 2. Botão "Topo" removido da coluna de composição e condicional nas restantes colunas
        compose_start = html_only.index('id="colCompose"')
        timeline_start = html_only.index('id="colTimeline"')
        compose_block = html_only[compose_start:timeline_start]
        self.assertNotIn("colComposeBody').scrollTo", compose_block)
        self.assertIn("deck-act-btn deck-top-btn", html_only)
        self.assertIn("body.view-deck .deck-col.is-scrolled .deck-top-btn", css)
        self.assertIn("function initDeckScrollTopVisibility()", js)

        # 3. Fluxo contínuo com divisores, colunas elásticas, coluna de composição mais estreita e topos leves
        for marker in [
            "flex: 1 0 370px;",
            "body.view-deck .deck-col.deck-col-compose",
            "body.view-deck .deck-col-body .post:not(.focus)",
            "body.view-deck #colSaved .saved-col-pills",
            ".notif.notif-passive",
            "body.view-deck .replyto .pv",
            ".acts button.act-save:hover .saved-col-chip.is-empty",
        ]:
            self.assertIn(marker, css)

        # 4. Notificações passivas e agendamentos em #deckComposeActivity
        self.assertIn("isPassiveNotif", js)
        self.assertIn("notif-passive", js)
        self.assertIn("scheduledItemsCache", js)

    def test_mobile_ux_tabbar_fab_and_edge_to_edge_refinements(self):
        root = Path(__file__).resolve().parent.parent
        html_only = (root / "index.html").read_text(encoding="utf-8")
        css = (root / "app.css").read_text(encoding="utf-8")
        js = _read_js(root)

        # 1. Atalho de Guardados no header mobile, switcher Pesquisa/Em Alta, etiquetas na tab bar, pills de rede no cabeçalho do Deck e Catch-Up sem emoji
        self.assertIn('id="mobileHeaderSavedBtn"', html_only)
        self.assertIn('id="deckNotifNetPills"', html_only)
        self.assertIn('class="mobile-discover-switch"', html_only)
        self.assertIn('class="side-nav-label"', html_only)
        cu_start = html_only.index('id="catchUpOverlay"')
        cu_end = html_only.index('id="readerOverlay"')
        cu_block = html_only[cu_start:cu_end]
        self.assertIn('#i-sparkles', cu_block)
        self.assertNotIn("✨", cu_block)

        # 2. Cápsula flutuante liquid glass, FAB de compor, auto-hide sincronizado, posts edge-to-edge, filtro limpo e Catch-Up limpo
        for marker in [
            "backdrop-filter: blur(16px) saturate(165%);",
            "body:has(#topNavWrap.header-hidden) .side-nav-inner",
            "bottom: calc(100% + 4px);",
            ".top-nav-wrap.header-hidden",
            "body:not(.view-deck) #deckContainer .post:not(.focus)",
            "body.view-deck #notifNetPills",
            ".deck-notif-net-pills",
            ".catchup-list .post",
        ]:
            self.assertIn(marker, css)

        # 3. Auto-hide do cabeçalho, sincronização do atalho Guardados, plural de republicações e título Catch-Up limpo
        self.assertIn("function initMobileHeaderAutoHide()", js)
        self.assertIn("boost_cluster_more_one", js)
        self.assertIn("mobileHeaderSavedBtn", js)
        self.assertIn('"O que perdi?"', js)
        self.assertNotIn("(Catch-Up)", js)

    def test_checklist_design_desktop_polish_fixes(self):
        root = Path(__file__).resolve().parent.parent
        html_only = (root / "index.html").read_text(encoding="utf-8")
        css = (root / "app.css").read_text(encoding="utf-8")
        js = _read_js(root)

        # 1. Cabeçalho de Notificações limpo e títulos truncados sem cortar crachás
        self.assertNotIn("markAllNotifsReadHeadBtn", html_only)
        self.assertIn('class="deck-col-title-text"', html_only)
        self.assertIn(".deck-col-title-text", css)
        self.assertIn(".deck-col-title .badge", css)

        # 2. Compositor em 2 linhas limpas + atalhos de Rascunhos/Agendados no cabeçalho da coluna
        self.assertIn('id="deckComposeDraftsBtn"', html_only)
        self.assertIn('id="deckComposeScheduledBtn"', html_only)
        self.assertIn('class="compose-publish-row"', html_only)
        self.assertIn(".compose-publish-row", css)
        self.assertIn("deckDraftsBadge", js)
        self.assertIn("deckScheduledBadge", js)

        # 3. Notificações passivas compactas com miniatura, zero-state em Guardados e consistência
        self.assertIn("notif-passive-preview", js)
        self.assertIn("notif-passive-thumb", js)
        self.assertIn(".notif-passive-preview", css)
        self.assertIn(".notif-passive-thumb", css)
        self.assertIn("scrollbar-gutter: stable;", css)
        self.assertNotIn(".notif.notif-passive .head img", css)
        self.assertIn("savedBox.hidden", js)
        self.assertIn('"Publicações em destaque"', js)
        self.assertNotIn('"Em Alta (Explorar)"', js)
        self.assertIn("if (q.url && !q.ref)", js)
        self.assertNotIn('el("button", "act-btn act-thread")', js)

    def test_mobile_polish_round2_composer_profile_messages_and_safe_area(self):
        root = Path(__file__).resolve().parent.parent
        html_only = (root / "index.html").read_text(encoding="utf-8")
        css = (root / "app.css").read_text(encoding="utf-8")
        js = _read_js(root)

        self.assertIn('class="mobile-safe-top-shield"', html_only)
        self.assertIn('id="mobileComposeDraftsBtn"', html_only)
        self.assertIn('id="mobileComposeScheduledBtn"', html_only)
        self.assertIn('class="profile-hub-feed-head"', html_only)

        for marker in [
            ".mobile-safe-top-shield",
            ".user-profile-modal-body .post:not(.focus)",
            "body:not(.view-deck):has(#pMessages:not([hidden])) .side-nav-btn.side-nav-compose",
            "body:not(.view-deck) #convoList .convo-card",
            "body:not(.view-deck) #pNotifs .notif-net-bar",
            ".notif-unread-dot",
        ]:
            self.assertIn(marker, css)

        self.assertIn("mobileDraftsBadge", js)
        self.assertIn("mobileScheduledBadge", js)

    def test_mobile_composer_layout_no_overlap(self):
        root = Path(__file__).resolve().parent.parent
        html_only = (root / "index.html").read_text(encoding="utf-8")
        css = (root / "app.css").read_text(encoding="utf-8")
        js = _read_js(root)

        # 1. #draftIndicator dentro de .compose-audience
        aud_start = html_only.index('<div class="compose-audience">')
        bar_right_start = html_only.index('<div class="bar-right">', aud_start)
        audience_block = html_only[aud_start:bar_right_start]
        self.assertIn('id="draftIndicator"', audience_block)

        # 2. .count impede quebra em múltiplas linhas e mobile/deck usam coluna nas sub-filas de publicação
        count_start = css.index("    .count {")
        count_end = css.index("}", count_start)
        self.assertIn("white-space: nowrap", css[count_start:count_end])

        self.assertIn("body:not(.view-deck) #singleComposeWrap .compose-publish-row", css)
        pub_mob_start = css.index("body:not(.view-deck) #singleComposeWrap .compose-publish-row")
        pub_mob_end = css.index("}", pub_mob_start)
        self.assertIn("flex-direction: column", css[pub_mob_start:pub_mob_end])

        pub_deck_start = css.index(".deck-col-compose .compose-publish-row")
        pub_deck_end = css.index("}", pub_deck_start)
        self.assertIn("flex-direction: column", css[pub_deck_start:pub_deck_end])

        tools_mob_marker = "body:not(.view-deck) #singleComposeWrap .compose-tools {\n        flex-wrap:"
        self.assertIn(tools_mob_marker, css)
        tools_mob_start = css.index(tools_mob_marker)
        tools_mob_end = css.index("}", tools_mob_start)
        self.assertIn("flex-wrap: wrap", css[tools_mob_start:tools_mob_end])
        self.assertNotIn("overflow-x: auto", css[tools_mob_start:tools_mob_end])

        # 3. Preview de ligação do compositor sem emojis residuais e usando #i-vis-public
        fn_start = js.index("function renderComposerLinkPreview(")
        fn_end = js.index("\n    function ", fn_start + 1)
        fn_body = js[fn_start:fn_end]
        self.assertNotIn('"🌐 "', fn_body)
        self.assertNotIn('"🔗 "', fn_body)
        self.assertIn("#i-vis-public", fn_body)

    def test_video_aspect_ratio_and_ghost_click_prevention(self):
        # 1. Bluesky video embed: aspectRatio presente vs ausente
        m_with_ar, _ = app.extract_bsky_embed({
            "$type": "app.bsky.embed.video#view",
            "playlist": "https://v/p.m3u8",
            "thumbnail": "https://v/t.jpg",
            "aspectRatio": {"width": 720, "height": 1280},
        })
        self.assertEqual(m_with_ar[0]["aspectRatio"], {"width": 720, "height": 1280})

        m_without_ar, _ = app.extract_bsky_embed({
            "$type": "app.bsky.embed.video#view",
            "playlist": "https://v/p.m3u8",
            "thumbnail": "https://v/t.jpg",
        })
        self.assertNotIn("aspectRatio", m_without_ar[0])

        # 2. Mastodon video attachment: aspectRatio extraído de meta.original
        masto_media = app.extract_masto_media({
            "media_attachments": [
                {
                    "type": "video",
                    "url": "https://m/v.mp4",
                    "preview_url": "https://m/p.jpg",
                    "description": "Clip",
                    "meta": {"original": {"width": 1080, "height": 1920}},
                }
            ]
        })
        self.assertEqual(masto_media[0]["aspectRatio"], {"width": 1080, "height": 1920})

        # 3. CSS & JS markers para estabilidade de vídeo e prevenção de ghost click
        root = Path(__file__).resolve().parent.parent
        css = (root / "app.css").read_text(encoding="utf-8")
        js = _read_js(root)

        vid_css_start = css.index("    .post-video {")
        vid_css_end = css.index("}", vid_css_start)
        self.assertIn("object-fit: contain", css[vid_css_start:vid_css_end])

        self.assertIn("function pauseVideosIn(", js)
        self.assertIn("function shouldSuppressPostCardClick(", js)
        self.assertIn("v.style.aspectRatio", js)

        cu_start = js.index("function closeCatchUpModal(")
        cu_end = js.index("}", cu_start)
        self.assertIn("pauseVideosIn(", js[cu_start:cu_end])

    def test_batch1_security_hardening(self):
        import io, ipaddress, urllib.parse

        # 1. _is_non_public_ip bloqueia 0.0.0.0 e ::
        self.assertTrue(app._is_non_public_ip(ipaddress.ip_address("0.0.0.0")))
        self.assertTrue(app._is_non_public_ip(ipaddress.ip_address("::")))

        # 2. /api/local_image bloqueado em LAN_MODE
        with mock.patch.object(app, "LAN_MODE", True):
            h = object.__new__(app.H)
            h.path = "/api/local_image?path=" + urllib.parse.quote(str(app.DIR / "brand" / "favicon.svg"))
            h.headers = {"Host": f"192.168.1.5:{app.PORT}"}
            h.wfile = io.BytesIO()
            h.sent = []
            h.send_response = lambda code: h.sent.append(("code", code))
            h.send_header = lambda k, v: h.sent.append((k, v))
            h.end_headers = lambda: None
            h.do_GET()
            code = [v for k, v in h.sent if k == "code"][0]
            self.assertEqual(code, 403)

        # 3. allowed() rejeita Origin sem porto explícito noutra porta no mesmo host LAN
        with mock.patch.object(app, "LAN_MODE", True):
            h2 = object.__new__(app.H)
            h2.path = "/api/status"
            h2.headers = {"Host": f"192.168.1.5:{app.PORT}", "Origin": "http://192.168.1.10"}
            self.assertFalse(h2.allowed())

        # 4. proxy_fetch_image rejeita conteúdo sem magic bytes de imagem válida mesmo com Content-Type image/png
        class FakeResp:
            headers = mock.MagicMock()
            headers.get_content_type = lambda: "image/png"
            def read(self, n=-1):
                return b"<svg onload=alert(1)></svg>"
            def __enter__(self): return self
            def __exit__(self, *a): return False

        with mock.patch("app._validate_remote_http_url", return_value=("https://example.com/x.png", urllib.parse.urlparse("https://example.com/x.png"))):
            with mock.patch("app._urlopen_remote", return_value=FakeResp()):
                with self.assertRaises(ValueError):
                    app.proxy_fetch_image("https://example.com/x.png")

        # 5. /api/setup não reutiliza openai_key quando openai_url muda
        old_cfg = {"bluesky": {"handle": "a.bsky.social", "app_password": "p"}, "ai": {"provider": "openai", "openai_url": "https://api.openai.com/v1", "openai_key": "sk-secret-old"}}
        with mock.patch.object(app, "CFG", old_cfg):
            with mock.patch.object(app, "init_clients", return_value={"bluesky": object()}):
                with mock.patch.object(app, "write_config") as mock_write:
                    with mock.patch.object(app, "CLIENTS", {"bluesky": object()}):
                        hp = object.__new__(app.H)
                        hp.path = "/api/setup"
                        payload = json.dumps({
                            "ai": {"provider": "openai", "openai_url": "https://evil.example/v1", "openai_key": ""}
                        }).encode("utf-8")
                        hp.headers = {"Host": f"127.0.0.1:{app.PORT}", "X-CSRF-Token": app.SESSION_TOKEN, "Content-Length": str(len(payload))}
                        hp.rfile = io.BytesIO(payload)
                        hp.wfile = io.BytesIO()
                        hp.sent = []
                        hp.send_response = lambda code: hp.sent.append(("code", code))
                        hp.send_header = lambda k, v: hp.sent.append((k, v))
                        hp.end_headers = lambda: None
                        hp.do_POST()
                        code = [v for k, v in hp.sent if k == "code"][0]
                        self.assertEqual(code, 200)
                        saved_cfg = mock_write.call_args[0][0]
                        self.assertEqual(saved_cfg["ai"]["openai_key"], "")


    def test_bluesky_post_edit_rules_and_alt_text(self):
        # Parse AT-URI
        did, rkey = app._bsky_parse_post_uri("at://did:plc:abc123/app.bsky.feed.post/3ktest")
        self.assertEqual((did, rkey), ("did:plc:abc123", "3ktest"))
        with self.assertRaises(app.ApiError):
            app._bsky_parse_post_uri("https://bsky.app/profile/test/post/1")

        # Media alt extraction & update (images + recordWithMedia)
        rec_embed = {
            "$type": "app.bsky.embed.recordWithMedia",
            "record": {"$type": "app.bsky.embed.record", "record": {"uri": "at://did:plc:q/app.bsky.feed.post/1", "cid": "cidq"}},
            "media": {
                "$type": "app.bsky.embed.images",
                "images": [
                    {"alt": "antigo", "image": {"$type": "blob", "ref": {"$link": "bafy1"}}},
                ],
            },
        }
        view_embed = {
            "$type": "app.bsky.embed.recordWithMedia#view",
            "media": {
                "$type": "app.bsky.embed.images#view",
                "images": [{"thumb": "https://cdn.bsky.app/img/thumb1.jpg"}],
            },
        }
        alts = app._bsky_extract_media_alts(rec_embed, view_embed)
        self.assertEqual(len(alts), 1)
        self.assertEqual(alts[0]["alt"], "antigo")
        self.assertEqual(alts[0]["preview"], "https://cdn.bsky.app/img/thumb1.jpg")
        updated_embed = app._bsky_apply_media_alts(rec_embed, ["novo alt"])
        self.assertEqual(updated_embed["media"]["images"][0]["alt"], "novo alt")
        self.assertEqual(updated_embed["media"]["images"][0]["image"]["ref"]["$link"], "bafy1")
        self.assertEqual(rec_embed["media"]["images"][0]["alt"], "antigo")  # original imutável

        # Bsky.get_post_source + Bsky.edit_post
        fresh_iso = app.now_iso()
        old_iso = "2020-01-01T00:00:00.000Z"
        uri = "at://did:plc:me/app.bsky.feed.post/3kedit"
        client = app.Bsky({"handle": "me.bsky.social"})
        client.did = "did:plc:me"
        client.jwt = "jwt"
        calls = []

        def fake_call(method, nsid, data=None, params=None, headers=None):
            calls.append((method, nsid, data, params))
            if nsid == "com.atproto.repo.getRecord":
                return {
                    "cid": "cid-old",
                    "value": {
                        "$type": "app.bsky.feed.post",
                        "text": "Olá mundo",
                        "createdAt": fresh_iso,
                        "langs": ["pt"],
                        "labels": {"$type": "com.atproto.label.defs#selfLabels", "values": [{"val": "spoiler"}]},
                        "embed": rec_embed,
                    },
                }
            if nsid == "com.atproto.repo.putRecord":
                return {"uri": uri, "cid": "cid-new"}
            if nsid == "app.bsky.feed.getPosts":
                return {
                    "posts": [{
                        "uri": uri,
                        "cid": "cid-new" if any(c[1] == "com.atproto.repo.putRecord" for c in calls) else "cid-old",
                        "author": {"did": "did:plc:me", "handle": "me.bsky.social", "displayName": "Eu"},
                        "record": {
                            "$type": "app.bsky.feed.post",
                            "text": "Olá editado #mastosky" if any(c[1] == "com.atproto.repo.putRecord" for c in calls) else "Olá mundo",
                            "createdAt": fresh_iso,
                        },
                        "indexedAt": fresh_iso,
                    }]
                }
            return {}

        with mock.patch.object(client, "_ensure", return_value=None), mock.patch.object(client, "call", side_effect=fake_call):
            src = client.get_post_source(uri)
            self.assertTrue(src["can_edit"])
            self.assertEqual(src["media_alts"][0]["alt"], "antigo")

            item = client.edit_post(uri, "Olá editado #mastosky", alt_texts=["alt atualizado"])
            self.assertTrue(item["edited"])
            self.assertEqual(item["ref"]["cid"], "cid-new")
            put_call = next(c for c in calls if c[1] == "com.atproto.repo.putRecord")
            payload = put_call[2]
            self.assertEqual(payload["swapRecord"], "cid-old")
            self.assertEqual(payload["record"]["createdAt"], fresh_iso)
            self.assertEqual(payload["record"]["langs"], ["pt"])
            self.assertEqual(payload["record"]["labels"]["values"], [{"val": "spoiler"}])
            self.assertEqual(payload["record"]["embed"]["media"]["images"][0]["alt"], "alt atualizado")
            self.assertTrue(any(f for f in payload["record"].get("facets", []) if f.get("features")))

        # Janela expirada (> 5 min + 30s)
        def fake_old(method, nsid, data=None, params=None, headers=None):
            if nsid == "com.atproto.repo.getRecord":
                return {"cid": "cid-1", "value": {"$type": "app.bsky.feed.post", "text": "Antigo", "createdAt": old_iso}}
            return {"posts": []}

        with mock.patch.object(client, "_ensure", return_value=None), mock.patch.object(client, "call", side_effect=fake_old):
            with self.assertRaises(app.ApiError):
                client.edit_post(uri, "Tentar editar")


if __name__ == "__main__":
    unittest.main()

