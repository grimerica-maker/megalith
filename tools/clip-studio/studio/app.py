"""Clip Studio: the web pages. Setup (link your accounts), upload an episode, review the clips, see the schedule."""
import hashlib
import hmac
import html
import os
import secrets
import shutil
import threading
import time
from pathlib import Path

import httpx
from urllib.parse import quote_plus
from fastapi import FastAPI, Form, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, PlainTextResponse, RedirectResponse

from . import pipeline, posters, store

BASE_URL = os.environ.get("STUDIO_URL", "http://localhost:8090").rstrip("/")
SETUP_CODE = os.environ.get("STUDIO_SETUP_CODE", "")
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
E = html.escape
PLATFORM_NAME = {'youtube': 'YouTube', 'facebook': 'Facebook', 'instagram': 'Instagram'}


# ------------------------------------------------------------------ sign-in
def _secret():
    s = store.get("cookie_secret")
    if not s:
        s = secrets.token_hex(32)
        store.put("cookie_secret", s)
    return s.encode()


def _sign(msg):
    return hmac.new(_secret(), msg.encode(), hashlib.sha256).hexdigest()


def _cookie():
    exp = int(time.time()) + 60 * 86400
    return f"{exp}.{_sign(str(exp))}"


def signed_in(req):
    c = req.cookies.get("cs", "")
    try:
        exp, sig = c.split(".")
        return int(exp) > time.time() and hmac.compare_digest(sig, _sign(exp))
    except ValueError:
        return False


def _hash(pw, salt=None):
    salt = salt or secrets.token_hex(16)
    return salt + "$" + hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), 200_000).hex()


def _pw_ok(pw):
    h = store.get("password")
    if not h:
        return False
    salt = h.split("$")[0]
    return hmac.compare_digest(_hash(pw, salt), h)


@app.middleware("http")
async def guard(req: Request, call_next):
    open_paths = ("/login", "/first", "/media/", "/robots.txt", "/health", "/oauth/", "/about", "/privacy", "/terms")
    if not any(req.url.path.startswith(p) for p in open_paths) and not signed_in(req):
        return RedirectResponse("/first" if not store.get("password") else "/login", 303)
    return await call_next(req)


# ------------------------------------------------------------------ page frame
CSS = """
:root{--bg:#17110d;--card:#231a14;--ink:#f1e6d2;--muted:#c4b296;--gold:#e7b84a;--ok:#8fc46a;--bad:#e8735c;--line:#3a2c22}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
header{display:flex;gap:14px;align-items:center;flex-wrap:wrap;padding:12px 16px;border-bottom:1px solid var(--line);background:#120d0a;position:sticky;top:0;z-index:5}
header b{color:var(--gold);font-size:18px;margin-right:8px}header a{color:var(--ink);text-decoration:none;padding:6px 2px}header a.on{color:var(--gold);border-bottom:2px solid var(--gold)}
main{max-width:980px;margin:0 auto;padding:16px}h1{font-size:24px;margin:8px 0 14px}h2{font-size:19px;margin:0 0 8px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px;margin:0 0 14px}
.muted,small{color:var(--muted)}a{color:var(--gold)}label{display:block;margin:10px 0 4px;color:var(--muted);font-size:14px}
input,select,textarea{width:100%;background:#120d0a;color:var(--ink);border:1px solid #4a3a2c;border-radius:8px;padding:10px;font:inherit}
textarea{min-height:70px}button,.btn{display:inline-block;background:var(--gold);color:#1b130c;border:0;border-radius:8px;padding:10px 16px;font:600 15px system-ui;cursor:pointer;text-decoration:none;margin:8px 8px 0 0}
button.ghost,.btn.ghost{background:transparent;color:var(--ink);border:1px solid #5a4636}button.bad{background:var(--bad)}
.ok{color:var(--ok)}.bad{color:var(--bad)}.pill{display:inline-block;padding:2px 9px;border-radius:99px;background:#33261c;font-size:13px;margin:2px 4px 2px 0}
.step{display:flex;gap:10px;align-items:baseline}.step .n{flex:none;width:28px;height:28px;border-radius:50%;background:#33261c;display:grid;place-items:center;font-weight:700}
.step.done .n{background:var(--ok);color:#10240a}code,.copy{background:#0e0a08;border:1px solid var(--line);border-radius:6px;padding:2px 6px;font:13px ui-monospace,Consolas,monospace;word-break:break-all}
ol li,ul li{margin:4px 0}.clips{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px}
.clip video{width:100%;border-radius:8px;background:#000;max-height:420px}.clip.done{opacity:.6}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{border-bottom:1px solid var(--line);padding:8px 6px;text-align:left;vertical-align:top}
.bar{height:10px;background:#120d0a;border-radius:99px;overflow:hidden;border:1px solid var(--line)}.bar i{display:block;height:100%;background:var(--gold);width:0}
.row{display:flex;gap:12px;flex-wrap:wrap}.row>*{flex:1 1 220px}
"""


def page(title, body, on=""):
    nav = "".join(f'<a href="{u}" class="{"on" if on == k else ""}">{t}</a>' for k, u, t in
                  [("home", "/", "Episodes"), ("upload", "/upload", "Upload"), ("schedule", "/schedule", "Schedule")]
                  + ([("youtube", "/youtube", "YouTube uploads")] if pipeline.youtube_by_hand() else [])
                  + [("setup", "/setup", "Setup")])
    return HTMLResponse(f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{E(title)} · Clip Studio</title><style>{CSS}</style></head><body><header><b>Clip Studio</b>{nav}</header><main>{body}</main></body></html>""")


def go(url):
    return RedirectResponse(url, 303)


def when(ts):
    from zoneinfo import ZoneInfo
    import datetime as dt
    tz = ZoneInfo(store.get("timezone", "America/Regina"))
    return dt.datetime.fromtimestamp(ts, tz).strftime("%a %b %-d, %-I:%M %p")


# ------------------------------------------------------------------ first run and sign-in
@app.get("/first")
def first():
    if store.get("password"):
        return go("/login")
    return page("Welcome", f"""<div class="card"><h1>Welcome to Clip Studio</h1>
<p>Pick a password for this page. You'll use it to sign in from your PC or phone.</p>
<form method="post"><label>Setup code (the installer printed it)</label><input name="code" autocomplete="off" required>
<label>New password (at least 10 characters)</label><input name="pw" type="password" minlength="10" required>
<button>Save and continue</button></form></div>""")


@app.post("/first")
def first_post(code: str = Form(...), pw: str = Form(...)):
    if store.get("password"):
        return go("/login")
    if not SETUP_CODE or not hmac.compare_digest(code.strip(), SETUP_CODE):
        return page("Welcome", '<div class="card"><p class="bad">That setup code doesn\'t match. It is in the installer\'s last lines, '
                    'or run <code>sudo cat /etc/clip-studio.env</code> on the server.</p><a href="/first">Try again</a></div>')
    if len(pw) < 10:
        return go("/first")
    store.put("password", _hash(pw))
    r = go("/setup")
    r.set_cookie("cs", _cookie(), max_age=60 * 86400, httponly=True, secure=BASE_URL.startswith("https"), samesite="lax")
    return r


@app.get("/login")
def login():
    return page("Sign in", """<div class="card" style="max-width:420px"><h1>Sign in</h1><form method="post">
<label>Password</label><input name="pw" type="password" required autofocus><button>Sign in</button></form></div>""")


_fails = {}


@app.post("/login")
def login_post(req: Request, pw: str = Form(...)):
    ip = req.headers.get("x-forwarded-for", req.client.host if req.client else "?").split(",")[0]
    n, t = _fails.get(ip, (0, 0))
    if n >= 5 and time.time() - t < 900:
        return page("Sign in", '<div class="card"><p class="bad">Too many tries. Wait 15 minutes.</p></div>')
    if not _pw_ok(pw):
        _fails[ip] = (n + 1, time.time())
        return page("Sign in", '<div class="card"><p class="bad">Wrong password.</p><a href="/login">Try again</a></div>')
    _fails.pop(ip, None)
    r = go("/")
    r.set_cookie("cs", _cookie(), max_age=60 * 86400, httponly=True, secure=BASE_URL.startswith("https"), samesite="lax")
    return r


@app.get("/health")
def health():
    return {"ok": True}


@app.get("/robots.txt")
def robots():
    # Facebook's fetcher must be allowed to read the clip files it is given.
    return PlainTextResponse("User-agent: facebookexternalhit\nAllow: /media/\n\n"
                             "User-agent: *\nAllow: /about\nAllow: /privacy\nAllow: /terms\nDisallow: /\n")


# ------------------------------------------------------------------ public pages (Google and Meta ask for these)
def public(title, body):
    return HTMLResponse(f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{E(title)} · Clip Studio</title><style>{CSS}</style></head><body><header><b>Clip Studio</b>
<a href="/about">About</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></header><main>{body}</main></body></html>""")


CONTACT = "darren@grimerica.ca"


@app.get("/about")
def about():
    return public("About", f"""<h1>Clip Studio</h1><div class="card">
<p>Clip Studio is a private tool run by Grimerica (Darren Grimes, Alberta, Canada). It turns full episodes of
The Grimerica Show and Grimerica Outlawed into short clips and posts them to Grimerica's own YouTube channels,
Facebook Pages and Instagram accounts on a schedule.</p>
<p>It is not offered to the public. Only Grimerica's own accounts are connected to it.</p>
<p>Contact: <a style="color:var(--gold)" href="mailto:{CONTACT}">{CONTACT}</a></p></div>""")


@app.get("/privacy")
def privacy():
    return public("Privacy policy", f"""<h1>Privacy policy</h1><div class="card">
<p>Last updated December 13, 2026.</p>
<h2>Who runs it</h2><p>Clip Studio is a private tool run by Grimerica (Darren Grimes) for posting Grimerica's own videos.
It is used only by its owner.</p>
<h2>What it uses from Google, Facebook and Instagram</h2>
<p>When the owner connects an account, Clip Studio receives an access token from that service. It uses it only to:
upload videos to the owner's YouTube channels (YouTube Data API, youtube.upload scope) and read the channel's name;
publish videos to the owner's Facebook Pages and to the Instagram accounts linked to them, and read their names.</p>
<p>It does not read, store or share anyone's personal information, subscribers, viewers, comments or messages.</p>
<h2>What it keeps</h2><p>Tokens, video files and posting history are stored on the owner's own server only. Video files are deleted
after 14 days. Nothing is sold, shared with third parties or used for advertising. Episode transcripts and a few still frames are sent to
Anthropic's Claude API only to choose clip times.</p>
<h2>Removing access</h2><p>Access can be removed at any time from Google Account permissions
(myaccount.google.com/permissions) or Facebook's Business Integrations settings; the stored tokens then stop working.
To ask for any stored data to be deleted, email <a style="color:var(--gold)" href="mailto:{CONTACT}">{CONTACT}</a>.</p>
<h2>YouTube API Services</h2><p>Clip Studio uses YouTube API Services to upload videos to the owner's YouTube channels.
By connecting a YouTube channel you agree to be bound by the
<a style="color:var(--gold)" href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>, and Google's handling of data is
described in the <a style="color:var(--gold)" href="https://policies.google.com/privacy">Google Privacy Policy</a>.
Clip Studio stores only the channel's ID, name and access token; it does not store or share any other YouTube data.
You can revoke Clip Studio's access at any time at
<a style="color:var(--gold)" href="https://security.google.com/settings/security/permissions">Google's security settings page</a>.</p>
<p>Clip Studio's use of information received from Google APIs adheres to the Google API Services User Data Policy,
including the Limited Use requirements.</p></div>""")


@app.get("/terms")
def terms():
    return public("Terms", f"""<h1>Terms</h1><div class="card">
<p>Clip Studio is a private tool for Grimerica's own accounts and is provided as is, with no service offered to others.
Use of YouTube through it is also subject to the <a style="color:var(--gold)" href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>.
Questions: <a style="color:var(--gold)" href="mailto:{CONTACT}">{CONTACT}</a>.</p></div>""")


# ------------------------------------------------------------------ setup: linking accounts
def _state(kind):
    s = secrets.token_urlsafe(24)
    store.put(f"oauth_state_{kind}", {"s": s, "t": int(time.time())})
    return s


def _state_ok(kind, s):
    v = store.get(f"oauth_state_{kind}") or {}
    return v.get("s") and hmac.compare_digest(v["s"], s or "") and time.time() - v.get("t", 0) < 1800


def accounts(platform=None):
    if platform:
        return store.q("SELECT * FROM accounts WHERE platform = ? ORDER BY name", platform)
    return store.q("SELECT * FROM accounts ORDER BY platform, name")


@app.get("/setup")
def setup(msg: str = "", err: str = ""):
    g, m = store.get("google", {}), store.get("meta", {})
    yt, fb, ig = accounts("youtube"), accounts("facebook"), accounts("instagram")
    have_claude = bool(store.get("claude_key"))
    routing = store.get("routing", {}) or {}
    google_redirect, meta_redirect = f"{BASE_URL}/oauth/google", f"{BASE_URL}/oauth/meta"

    def step(n, done, title, body):
        return f'<div class="card"><div class="step {"done" if done else ""}"><span class="n">{"✓" if done else n}</span><h2>{title}</h2></div>{body}</div>'

    def acct_list(lst):
        return "".join(f'<span class="pill">{E(a["name"])}</span>' for a in lst) or '<span class="muted">None yet.</span>'

    def sel(home, platform, lst):
        cur = str((routing.get(home) or {}).get(platform, ""))
        opts = '<option value="">(don\'t post)</option>' + "".join(
            f'<option value="{a["id"]}" {"selected" if cur == str(a["id"]) else ""}>{E(a["name"])}</option>' for a in lst)
        return f'<label>{PLATFORM_NAME[platform]}</label><select name="{home}__{platform}">{opts}</select>'

    note = (f'<div class="card ok">{E(msg)}</div>' if msg else "") + (f'<div class="card bad">{E(err)}</div>' if err else "")
    s = store.get("slots", {"short": ["09:00", "13:00", "18:00"], "long": ["11:00"]})
    auto_on = bool(store.get("youtube_auto", False))
    youtube_mode = (
        '<form method="post" action="/setup/youtube-mode"><label>YouTube uploads</label><select name="auto">'
        f'<option value="1" {"selected" if auto_on else ""}>Automatic: Clip Studio uploads at the scheduled times</option>'
        f'<option value="0" {"" if auto_on else "selected"}>By hand: clips wait on the YouTube uploads page</option></select>'
        '<p class="muted">Switching to Automatic also puts clips that were waiting for a hand upload back on the schedule; '
        'any that are overdue go up within a minute.</p><button class="ghost">Save</button></form>')
    body = f"""<h1>Setup</h1>{note}
<p class="muted">Work down the steps once. Everything is saved on this server only. You can come back any time to add a channel or a Page.</p>
{step(1, have_claude, "Claude picks the clips", f'''
<p>Clip Studio sends each transcript to Claude to pick the Shorts and cuts. That needs an API key, which is billed by use
(well under a dollar an episode).</p><ol><li>Go to <a href="https://console.anthropic.com/settings/keys" target="_blank">console.anthropic.com → API keys</a>
and click <b>Create key</b>. Name it "Clip Studio".</li><li>Copy the key and paste it here. You can set a monthly spending limit on that site under Limits.</li></ol>
<form method="post" action="/setup/claude"><label>Claude API key {"(saved: paste a new one to replace it)" if have_claude else ""}</label>
<input name="key" type="password" placeholder="sk-ant-..." autocomplete="off"><button>Save and test</button></form>''')}
{step(2, bool(yt), "YouTube channels", f'''
<p>Connected: {acct_list(yt)}</p>
<details {"open" if not g.get("client_id") else ""}><summary><b>First time only: make a Google key</b></summary><ol>
<li>Open <a href="https://console.cloud.google.com/auth/clients" target="_blank">Google Cloud → Clients</a> in the project
"Shorts Scheduler" (top bar), then <b>Create client</b>.</li>
<li>Application type: <b>Web application</b>. Name: Clip Studio.</li>
<li>Under <b>Authorized redirect URIs</b> click Add URI and paste exactly: <span class="copy">{E(google_redirect)}</span></li>
<li>Click Create. Copy the <b>Client ID</b> and <b>Client secret</b> into the boxes below.</li>
<li>On the <a href="https://console.cloud.google.com/auth/audience" target="_blank">Audience page</a>, click <b>Publish app</b>
so it says "In production". Otherwise Google cuts the connection every 7 days. You don't need Google's review for your own channels;
you'll just see a "Google hasn't verified this app" notice when connecting: click Advanced, then Continue.</li></ol>
<form method="post" action="/setup/google"><label>Client ID</label><input name="client_id" value="{E(g.get("client_id", ""))}">
<label>Client secret {"(saved)" if g.get("client_secret") else ""}</label><input name="client_secret" type="password" autocomplete="off">
<button>Save Google key</button></form></details>
{'<a class="btn" href="/connect/google">Connect a YouTube channel</a><p class="muted">Do this once per channel (Grimerica, Outlawed, Eh List). When Google asks, pick the channel, not just the account.</p>' if g.get("client_id") else ""}
{youtube_mode}''')}
{step(3, bool(fb), "Facebook Pages and Instagram", f'''
<p>Facebook: {acct_list(fb)}<br>Instagram: {acct_list(ig)}</p>
<details {"open" if not m.get("app_id") else ""}><summary><b>First time only: make a Meta app</b></summary><ol>
<li>Each Instagram account must be a <b>Business or Creator</b> account and linked to its Facebook Page
(Instagram app → Settings → Account type and tools; and the Page's Settings → Linked accounts).</li>
<li>Open <a href="https://developers.facebook.com/apps/creation/" target="_blank">developers.facebook.com → Create app</a>.
Name it "Clip Studio". When asked for a use case, pick <b>Manage everything on your Page</b>, and also
<b>Manage messaging and content on Instagram</b> if it offers it. Connect it to your business portfolio if asked.</li>
<li>In the app, under <b>Facebook Login for Business → Settings</b>, add this to <b>Valid OAuth Redirect URIs</b>:
<span class="copy">{E(meta_redirect)}</span> and save.</li>
<li>Under <b>App settings → Basic</b>, set the Privacy policy and Terms of Service links to
<span class="copy">{E(BASE_URL)}/privacy</span> and <span class="copy">{E(BASE_URL)}/terms</span>, pick a category and save.
Copy the <b>App ID</b> and <b>App secret</b> into the boxes below.</li>
<li>Click <b>Publish</b> in the app's menu and publish it. While it is in Development mode, its posts are seen only by you.</li></ol>
<form method="post" action="/setup/meta"><label>App ID</label><input name="app_id" value="{E(m.get("app_id", ""))}">
<label>App secret {"(saved)" if m.get("app_secret") else ""}</label><input name="app_secret" type="password" autocomplete="off">
<button>Save Meta app</button></form></details>
{'<a class="btn" href="/connect/meta">Connect Facebook and Instagram</a><p class="muted">When Facebook asks which Pages and Instagram accounts to allow, tick all the ones you post to. Do it again any time to add more.</p>' if m.get("app_id") else ""}''')}
{step(4, bool(routing), "Where each show's clips go", f'''
<form method="post" action="/setup/routing"><div class="row">
{"".join(f'<div class="card" style="margin:0"><b>{E(name)}</b>{sel(home, "youtube", yt)}{sel(home, "facebook", fb)}{sel(home, "instagram", ig)}</div>' for home, name in pipeline.HOMES.items())}
</div><p class="muted">Claude marks each clip as Grimerica (interviews), Outlawed or Eh List (Round Ups). Instagram only gets the Shorts.
Long cuts go to YouTube only.</p><button>Save</button></form>''')}
{step(5, True, "Posting times", f'''
<form method="post" action="/setup/times"><div class="row">
<div><label>Shorts: times each day, per account</label><input name="short" value="{E(", ".join(s["short"]))}"></div>
<div><label>Long cuts: times each day, per channel</label><input name="long" value="{E(", ".join(s["long"]))}"></div>
<div><label>Time zone</label><input name="tz" value="{E(store.get("timezone", "America/Regina"))}"></div></div>
<div class="row"><div><label>Transcription model</label><select name="model">
{"".join(f'<option value="{v}" {"selected" if store.get("whisper_model", "small.en") == v else ""}>{t}</option>' for v, t in [("base.en", "Fast (base)"), ("small.en", "Good (small, recommended)"), ("medium.en", "Best (medium, needs 4 GB memory, slow)")])}
</select></div><div><label>Delete each episode file once its clips are cut</label><select name="delete_source">
<option value="1" {"selected" if store.get("delete_source", True) else ""}>Yes (saves disk space)</option>
<option value="0" {"" if store.get("delete_source", True) else "selected"}>No, keep it</option></select></div></div>
<button>Save</button></form>''')}
<div class="card"><h2>Change password</h2><form method="post" action="/setup/password"><div class="row">
<div><label>Current</label><input name="old" type="password"></div><div><label>New (10+ characters)</label><input name="new" type="password" minlength="10"></div></div>
<button class="ghost">Change</button></form></div>"""
    return page("Setup", body, "setup")


@app.post("/setup/claude")
def setup_claude(key: str = Form("")):
    key = key.strip()
    if key:
        store.put("claude_key", key)
    try:
        out = posters.claude([{"role": "user", "content": "Reply with the single word: ready"}], "Be brief.", max_tokens=10)
        return go("/setup?msg=" + quote_plus(f"Claude answered: {out.strip()[:40]}"))
    except Exception as e:
        return go("/setup?err=" + quote_plus(f"Claude test failed: {e}"))


@app.post("/setup/google")
def setup_google(client_id: str = Form(""), client_secret: str = Form("")):
    g = store.get("google", {})
    if client_id.strip():
        g["client_id"] = client_id.strip()
    if client_secret.strip():
        g["client_secret"] = client_secret.strip()
    store.put("google", g)
    return go("/setup?msg=Google+key+saved.+Now+connect+a+channel.")


@app.post("/setup/meta")
def setup_meta(app_id: str = Form(""), app_secret: str = Form("")):
    m = store.get("meta", {})
    if app_id.strip():
        m["app_id"] = app_id.strip()
    if app_secret.strip():
        m["app_secret"] = app_secret.strip()
    store.put("meta", m)
    return go("/setup?msg=Meta+app+saved.+Now+connect+Facebook+and+Instagram.")


@app.post("/setup/routing")
async def setup_routing(req: Request):
    form = await req.form()
    routing = {}
    for k, v in form.items():
        home, platform = k.split("__")
        if v:
            routing.setdefault(home, {})[platform] = int(v)
    store.put("routing", routing)
    return go("/setup?msg=Saved+where+the+clips+go.")


@app.post("/setup/times")
def setup_times(short: str = Form(""), long: str = Form(""), tz: str = Form("America/Regina"),
                model: str = Form("small.en"), delete_source: str = Form("1")):
    import re
    from zoneinfo import ZoneInfo
    norm = lambda s: sorted({f"{int(h):02d}:{m}" for h, m in re.findall(r"(\d{1,2}):(\d{2})", s) if int(h) < 24 and int(m) < 60})
    try:
        ZoneInfo(tz.strip())
    except Exception:
        return go("/setup?err=Unknown+time+zone.+Use+a+name+like+America/Regina.")
    store.put("slots", {"short": norm(short) or ["09:00"], "long": norm(long) or ["11:00"]})
    store.put("timezone", tz.strip())
    store.put("whisper_model", model if model in ("base.en", "small.en", "medium.en") else "small.en")
    store.put("delete_source", delete_source == "1")
    return go("/setup?msg=Saved.")


@app.post("/setup/password")
def setup_password(old: str = Form(""), new: str = Form("")):
    if not _pw_ok(old) or len(new) < 10:
        return go("/setup?err=Password+not+changed:+the+current+one+is+wrong+or+the+new+one+is+too+short.")
    store.put("password", _hash(new))
    return go("/setup?msg=Password+changed.")


@app.get("/connect/google")
def connect_google():
    if not store.get("google", {}).get("client_id"):
        return go("/setup?err=Save+the+Google+key+first.")
    return go(posters.google_auth_url(f"{BASE_URL}/oauth/google", _state("google")))


@app.get("/oauth/google")
def oauth_google(req: Request, code: str = "", state: str = "", error: str = ""):
    if not signed_in(req):
        return go("/login")
    if error or not _state_ok("google", state):
        return go("/setup?err=" + quote_plus(f"Google connection cancelled {error}".strip()))
    try:
        aid = posters.google_finish(code, f"{BASE_URL}/oauth/google")
        name = store.one("SELECT name FROM accounts WHERE id = ?", aid)["name"]
        return go("/setup?msg=" + quote_plus(f"Connected YouTube channel {name}."))
    except Exception as e:
        return go("/setup?err=" + quote_plus(str(e)[:300]))


@app.get("/connect/meta")
def connect_meta():
    if not store.get("meta", {}).get("app_id"):
        return go("/setup?err=Save+the+Meta+app+first.")
    return go(posters.meta_auth_url(f"{BASE_URL}/oauth/meta", _state("meta")))


@app.get("/oauth/meta")
def oauth_meta(req: Request, code: str = "", state: str = "", error: str = "", error_description: str = ""):
    if not signed_in(req):
        return go("/login")
    if error or not _state_ok("meta", state):
        return go("/setup?err=" + quote_plus(f"Facebook connection cancelled. {error_description}".strip()))
    try:
        found = posters.meta_finish(code, f"{BASE_URL}/oauth/meta")
        return go("/setup?msg=" + quote_plus("Connected: " + ", ".join(found)))
    except Exception as e:
        return go("/setup?err=" + quote_plus(str(e)[:300]))


# ------------------------------------------------------------------ episodes: upload and review
STATUS_WORDS = {"uploading": "Uploading", "queued": "Waiting its turn", "transcribing": "Transcribing", "picking": "Picking clips",
                "cutting": "Cutting clips", "review": "Ready for your OK", "done": "All clips sorted", "failed": "Stopped"}


@app.get("/")
def home():
    if not store.get("routing") and not accounts():
        return go("/setup")
    eps = store.q("SELECT * FROM episodes ORDER BY id DESC LIMIT 40")
    for e in eps:
        if e["status"] == "uploading" and _stalled(e):
            e["note"] = _stalled(e)
    rows = "".join(f"""<tr><td><a href="/episode/{e['id']}">{E(e['title'])}</a><br><small>{E(pipeline.KINDS.get(e['kind'], e['kind']))}</small></td>
<td><span class="{'bad' if e['status'] == 'failed' else 'ok' if e['status'] in ('review', 'done') else ''}">{STATUS_WORDS.get(e['status'], e['status'])}</span><br><small>{E(e['note'])}</small></td>
<td><small>{when(e['created_at'])}</small></td></tr>""" for e in eps)
    free = pipeline.disk_free() / 1e9
    body = f"""<h1>Episodes</h1><a class="btn" href="/upload">Upload an episode</a>
<div class="card" style="margin-top:14px">{f'<table><tr><th>Episode</th><th>Status</th><th>Added</th></tr>{rows}</table>' if eps else '<p class="muted">No episodes yet.</p>'}</div>
<p class="muted">{free:.0f} GB free on the server.</p>
<script>if([...document.querySelectorAll('td span')].some(s=>!/Ready|sorted|Stopped/.test(s.textContent)))setTimeout(()=>location.reload(),20000)</script>"""
    return page("Episodes", body, "home")


def _stalled(ep):
    """For an upload nothing has arrived for in an hour: what to tell Darren. Empty while it's still coming in."""
    f = Path(ep["file"]) if ep["file"] else None
    have = f.stat().st_size if f and f.exists() else 0
    last = f.stat().st_mtime if f and f.exists() else ep["created_at"]
    if time.time() - last < 3600:
        return ""
    return (f"Stopped partway ({have / 1e9:.1f} of {ep['size'] / 1e9:.1f} GB). Pick the same file on the Upload page "
            "to carry on, or open it to delete it.")


DELETABLE = ("uploading", "queued", "failed")


@app.get("/upload")
def upload():
    kinds = "".join(f'<option value="{k}">{E(v)}</option>' for k, v in pipeline.KINDS.items())
    layouts = "".join(f'<option value="{k}" {"selected" if k == "auto" else ""}>{E(v)}</option>' for k, v in pipeline.LAYOUT_PRESETS.items())
    body = f"""<h1>Upload an episode</h1><div class="card"><form id="f">
<label>Title</label><input name="title" required placeholder="Outlawed Round Up 12.9.26">
<div class="row"><div><label>Kind of episode</label><select name="kind">{kinds}</select></div>
<div><label>Screen layout</label><select name="layout">{layouts}</select></div></div>
<label>Link to the full episode (goes in every clip's description)</label><input name="link" placeholder="https://youtu.be/...">
<label>Video or audio file</label><input name="file" type="file" accept="video/*,audio/*" required>
<button id="go">Upload and start</button></form>
<div id="prog" hidden><p id="ptext">Uploading…</p><div class="bar"><i id="pbar"></i></div><p class="muted">Keep this page open until it says done. If the connection drops, pick the same file again: it carries on where it stopped.</p></div></div>
<script>
const f=document.getElementById('f');
f.onsubmit=async e=>{{e.preventDefault();const fd=new FormData(f),file=fd.get('file');
document.getElementById('go').disabled=true;document.getElementById('prog').hidden=false;
const start=await fetch('/api/upload/start',{{method:'POST',headers:{{'content-type':'application/json'}},body:JSON.stringify({{title:fd.get('title'),kind:fd.get('kind'),layout:fd.get('layout'),link:fd.get('link'),name:file.name,size:file.size}})}}).then(r=>r.json());
if(start.error){{document.getElementById('ptext').textContent=start.error;return}}
let off=start.have||0;const CH=16*1024*1024;
while(off<file.size){{const part=file.slice(off,off+CH);let ok=false;
for(let t=0;t<5&&!ok;t++){{try{{const r=await fetch(`/api/upload/${{start.id}}?offset=${{off}}`,{{method:'POST',body:part}});const j=await r.json();if(j.have!==undefined){{off=j.have;ok=true}}}}catch(err){{await new Promise(r=>setTimeout(r,3000))}}}}
if(!ok){{document.getElementById('ptext').textContent='The upload stopped. Pick the same file and press Upload again to carry on.';document.getElementById('go').disabled=false;return}}
const pct=Math.round(100*off/file.size);document.getElementById('pbar').style.width=pct+'%';document.getElementById('ptext').textContent=`Uploading… ${{pct}}%`}}
await fetch(`/api/upload/${{start.id}}/done`,{{method:'POST'}});location.href=`/episode/${{start.id}}`}};
</script>"""
    return page("Upload", body, "upload")


@app.post("/api/upload/start")
async def upload_start(req: Request):
    j = await req.json()
    size = int(j.get("size", 0))
    if size <= 0:
        return JSONResponse({"error": "That file is empty."})
    if pipeline.disk_free() < size * 1.6 + 2e9:
        return JSONResponse({"error": "Not enough free space on the server for that file. Delete old episodes or resize the disk."})
    # Same name, same size, not finished: carry on with that upload.
    old = store.one("SELECT * FROM episodes WHERE status = 'uploading' AND size = ? AND file LIKE ?", size, "%/" + Path(j["name"]).name)
    if old:
        p = Path(old["file"])
        return {"id": old["id"], "have": p.stat().st_size if p.exists() else 0}
    t = store.now()
    eid = store.run("INSERT INTO episodes (title, kind, layout, link, file, size, status, created_at, updated_at) VALUES (?, ?, ?, ?, '', ?, 'uploading', ?, ?)",
                    (j.get("title") or j["name"])[:200], j.get("kind") if j.get("kind") in pipeline.KINDS else "other",
                    j.get("layout") if j.get("layout") in pipeline.LAYOUT_PRESETS else "auto", (j.get("link") or "").strip()[:300], size, t, t)
    d = pipeline.episode_dir(eid)
    d.mkdir(parents=True, exist_ok=True)
    ext = Path(j["name"]).suffix.lower() if Path(j["name"]).suffix.lower() in (".mp4", ".mov", ".mkv", ".m4a", ".mp3", ".wav", ".webm") else ".mp4"
    path = d / ("episode" + ext)
    store.set_episode(eid, file=str(path))
    return {"id": eid, "have": 0}


@app.post("/api/upload/{eid}")
async def upload_chunk(eid: int, req: Request, offset: int = 0):
    ep = store.one("SELECT * FROM episodes WHERE id = ? AND status = 'uploading'", eid)
    if not ep:
        return JSONResponse({"error": "no such upload"}, 404)
    p = Path(ep["file"])
    have = p.stat().st_size if p.exists() else 0
    if offset != have:
        return {"have": have}
    with open(p, "ab") as f:
        async for chunk in req.stream():
            f.write(chunk)
    return {"have": p.stat().st_size}


@app.post("/api/upload/{eid}/done")
def upload_done(eid: int):
    ep = store.one("SELECT * FROM episodes WHERE id = ?", eid)
    if ep and ep["status"] == "uploading" and Path(ep["file"]).stat().st_size == ep["size"]:
        store.set_episode(eid, status="queued", note="Uploaded. Waiting its turn.")
        pipeline.wake()
    return {"ok": True}


@app.get("/episode/{eid}")
def episode(eid: int):
    ep = store.one("SELECT * FROM episodes WHERE id = ?", eid)
    if not ep:
        return go("/")
    clips = store.q("SELECT * FROM clips WHERE episode_id = ? ORDER BY kind DESC, id", eid)
    accs = {a["id"]: a for a in accounts()}
    icon = {"youtube": "YouTube", "facebook": "Facebook", "instagram": "Instagram"}

    def clip_card(c):
        posts = store.q("SELECT * FROM posts WHERE clip_id = ?", c["id"])
        length = c["end"] - c["start"]
        if c["status"] == "review":
            dests = pipeline.default_destinations(c)
            boxes = "".join(f'<label style="display:inline-block;margin-right:12px"><input type="checkbox" name="acc" value="{a["id"]}" '
                            f'{"checked" if a["id"] in dests else ""} style="width:auto"> {icon[a["platform"]]}: {E(a["name"])}</label>'
                            for a in accs.values() if not (a["platform"] == "instagram" and c["kind"] != "short"))
            ctl = f"""<form method="post" action="/clip/{c['id']}"><label>Title</label><input name="title" value="{E(c['title'])}" maxlength="100">
<label>Description</label><textarea name="description">{E(c['description'])}</textarea><div>{boxes or '<span class="muted">Link accounts on the Setup page first.</span>'}</div>
<button name="do" value="approve">Approve</button><button name="do" value="skip" class="ghost">Skip</button></form>"""
        else:
            ctl = f'<p><b>{E(c["title"])}</b></p>' + ("".join(
                f'<div><small>{icon[accs[p["account_id"]]["platform"]] if p["account_id"] in accs else "?"}: '
                f'{"<span class=ok>posted</span> " + (f"<a href={E(p["result"])} target=_blank>open</a>" if p["result"].startswith("http") else E(p["result"])) if p["status"] == "posted" else "<span class=bad>failed</span> " + E(p["result"]) if p["status"] == "failed" else "due " + when(p["due_at"])}</small></div>'
                for p in posts) or '<small class="muted">Skipped.</small>')
        vid = f'<video src="/clip/{c["id"]}.mp4" controls preload="metadata" playsinline></video>' if c["file"] else '<p class="muted">File deleted after posting.</p>'
        return (f'<div class="card clip {"" if c["status"] == "review" else "done"}">{vid}'
                f'<p><span class="pill">{"Short" if c["kind"] == "short" else "Long cut" if c["kind"] == "ehlist" else "Highlight"}</span>'
                f'<span class="pill">{E(pipeline.HOMES.get(c["home"], c["home"]))}</span><span class="pill">{int(length // 60)}:{int(length % 60):02d}</span></p>{ctl}</div>')

    waiting = sum(1 for c in clips if c["status"] == "review")
    body = f"""<h1>{E(ep['title'])}</h1><div class="card"><b>{STATUS_WORDS.get(ep['status'], ep['status'])}</b> · <span class="muted">{E(ep['note'])}</span>
{'<form method="post" action="/episode/' + str(eid) + '/retry"><button class="ghost">Try again</button></form>' if ep['status'] == 'failed' else ''}
{f'<form method="post" action="/episode/{eid}/delete" style="margin-top:10px"><label style="display:inline-block;margin-right:12px"><input type="checkbox" name="sure" value="1" required style="width:auto"> Yes, delete this episode and its file from the server</label><button class="ghost">Delete</button></form>' if ep['status'] in DELETABLE else ''}
{f'<form method="post" action="/episode/{eid}/approve-all"><button>Approve all {waiting} with the ticked accounts</button></form>' if waiting else ''}</div>
<div class="clips">{"".join(clip_card(c) for c in clips)}</div>
{'<script>setTimeout(()=>location.reload(),20000)</script>' if ep['status'] in ('uploading', 'queued', 'transcribing', 'picking', 'cutting') else ''}"""
    return page(ep["title"], body, "home")


@app.post("/episode/{eid}/delete")
def episode_delete(eid: int, sure: str = Form("")):
    ep = store.one("SELECT * FROM episodes WHERE id = ?", eid)
    if not ep or sure != "1" or ep["status"] not in DELETABLE:
        return go(f"/episode/{eid}")
    shutil.rmtree(pipeline.episode_dir(eid), ignore_errors=True)
    store.run("DELETE FROM clips WHERE episode_id = ?", eid)
    store.run("DELETE FROM episodes WHERE id = ?", eid)
    return go("/")


@app.post("/episode/{eid}/retry")
def episode_retry(eid: int):
    store.put(f"pickups_{eid}", 0)
    store.set_episode(eid, status="queued", note="Trying again.")
    pipeline.wake()
    return go(f"/episode/{eid}")


@app.post("/episode/{eid}/approve-all")
def approve_all(eid: int):
    for c in store.q("SELECT * FROM clips WHERE episode_id = ? AND status = 'review'", eid):
        pipeline.schedule_clip(c["id"], pipeline.default_destinations(c))
    _maybe_done(eid)
    return go(f"/episode/{eid}")


@app.post("/clip/{cid}")
async def clip_action(cid: int, req: Request):
    form = await req.form()
    c = store.one("SELECT * FROM clips WHERE id = ?", cid)
    if not c or c["status"] != "review":
        return go("/")
    store.run("UPDATE clips SET title = ?, description = ? WHERE id = ?", str(form.get("title", c["title"]))[:100],
              str(form.get("description", c["description"]))[:4900], cid)
    if form.get("do") == "skip":
        store.run("UPDATE clips SET status = 'skipped' WHERE id = ?", cid)
    else:
        pipeline.schedule_clip(cid, [int(x) for x in form.getlist("acc")])
    _maybe_done(c["episode_id"])
    return go(f"/episode/{c['episode_id']}#")


def _maybe_done(eid):
    if not store.one("SELECT 1 FROM clips WHERE episode_id = ? AND status = 'review'", eid):
        store.set_episode(eid, status="done", note="Every clip is approved or skipped.")


def safe_name(title, n=None):
    keep = "".join(ch if ch.isalnum() or ch in " -_" else " " for ch in title)
    keep = " ".join(keep.split())[:80] or "clip"
    return f"{n:02d} {keep}" if n is not None else keep


@app.get("/clip/{cid}.mp4")
def clip_file(cid: int, dl: int = 0):
    c = store.one("SELECT file, title FROM clips WHERE id = ?", cid)
    if not c or not c["file"] or not Path(c["file"]).exists():
        return PlainTextResponse("gone", 404)
    if dl:
        return FileResponse(c["file"], media_type="video/mp4", filename=safe_name(c["title"]) + ".mp4")
    return FileResponse(c["file"], media_type="video/mp4")


# A public, expiring link to one clip, for Instagram to fetch it.
def media_url(cid):
    exp = int(time.time()) + 6 * 3600
    return f"{BASE_URL}/media/{cid}/{exp}/{_sign(f'media:{cid}:{exp}')[:32]}.mp4"


@app.get("/media/{cid}/{exp}/{sig}.mp4")
def media(cid: int, exp: int, sig: str):
    if exp < time.time() or not hmac.compare_digest(sig, _sign(f"media:{cid}:{exp}")[:32]):
        return PlainTextResponse("expired", 403)
    return clip_file(cid)


# ------------------------------------------------------------------ schedule
@app.get("/schedule")
def schedule():
    rows = store.q("""SELECT p.*, c.title, c.kind, a.name AS acc, a.platform FROM posts p JOIN clips c ON c.id = p.clip_id
                      JOIN accounts a ON a.id = p.account_id ORDER BY CASE p.status WHEN 'failed' THEN 0 WHEN 'posting' THEN 1
                      WHEN 'manual' THEN 2 WHEN 'scheduled' THEN 2 ELSE 3 END, p.due_at LIMIT 300""")

    def row(p):
        st = {"scheduled": "Scheduled", "posting": "Posting now", "posted": "<span class=ok>Posted</span>",
              "failed": "<span class=bad>Failed</span>",
              "manual": '<a href="/youtube">Upload by hand</a>'}[p["status"]]
        extra = ""
        if p["status"] == "failed":
            extra = f'<form method="post" action="/post/{p["id"]}/retry" style="display:inline"><button class="ghost">Retry</button></form>'
        if p["status"] == "scheduled":
            extra = f'<form method="post" action="/post/{p["id"]}/now" style="display:inline"><button class="ghost">Post now</button></form>' \
                    f'<form method="post" action="/post/{p["id"]}/cancel" style="display:inline"><button class="ghost">Cancel</button></form>'
        res = p["result"]
        res = f'<a href="{E(res.split(" ")[0])}" target="_blank">open</a>' if res.startswith("http") else E(res)
        return f"<tr><td>{E(p['title'])}</td><td>{PLATFORM_NAME[p['platform']]}: {E(p['acc'])}</td><td>{when(p['posted_at'] or p['due_at'])}</td><td>{st} {res}{extra}</td></tr>"

    body = f"""<h1>Schedule</h1><div class="card">{f'<table><tr><th>Clip</th><th>Where</th><th>When</th><th></th></tr>{"".join(row(p) for p in rows)}</table>' if rows else '<p class="muted">Nothing scheduled yet. Approve some clips first.</p>'}</div>"""
    return page("Schedule", body, "schedule")


@app.post("/post/{pid}/{action}")
def post_action(pid: int, action: str):
    if action == "retry":
        store.run("UPDATE posts SET status = 'scheduled', tries = 0, due_at = ?, result = '' WHERE id = ? AND status = 'failed'", store.now(), pid)
    elif action == "now":
        store.run("UPDATE posts SET due_at = ? WHERE id = ? AND status = 'scheduled'", store.now(), pid)
    elif action == "cancel":
        store.run("DELETE FROM posts WHERE id = ? AND status IN ('scheduled', 'manual')", pid)
    elif action == "uploaded":
        store.run("UPDATE posts SET status = 'posted', result = 'Uploaded by hand', posted_at = ? WHERE id = ? AND status = 'manual'",
                  store.now(), pid)
        return go("/youtube")
    elif action == "auto" and not pipeline.youtube_by_hand():
        store.run("UPDATE posts SET status = 'scheduled', due_at = ? WHERE id = ? AND status = 'manual'", store.now(), pid)
    return go("/schedule")


# ------------------------------------------------------------------ YouTube by hand (until YouTube's API audit passes)
def _manual(aid=None):
    sql = """SELECT p.*, c.title, c.description, c.kind, c.file, a.name AS acc FROM posts p JOIN clips c ON c.id = p.clip_id
             JOIN accounts a ON a.id = p.account_id WHERE p.status = 'manual' AND a.platform = 'youtube'"""
    return store.q(sql + (" AND a.id = ?" if aid else "") + " ORDER BY a.name, p.due_at", *([aid] if aid else []))


def _manual_item(i, p):
    dl = (f'<a class="btn ghost" href="/clip/{p["clip_id"]}.mp4?dl=1">Download</a>' if p["file"]
          else '<span class="muted">File already deleted.</span>')
    return (f'<div class="card" style="background:#1b140f"><b>{i}. {E(p["title"])}</b> '
            f'<span class="pill">{"Short" if p["kind"] == "short" else "Long"}</span>'
            f'<span class="pill">Suggested: {when(p["due_at"])}</span>'
            f'<label>Title</label><input readonly value="{E(p["title"])}" onclick="this.select()">'
            f'<label>Description</label><textarea readonly onclick="this.select()">{E(p["description"])}</textarea>{dl}'
            f'<form method="post" action="/post/{p["id"]}/uploaded" style="display:inline"><button>Mark uploaded</button></form>'
            f'<form method="post" action="/post/{p["id"]}/cancel" style="display:inline"><button class="ghost">Don\'t post</button></form></div>')


@app.get("/youtube")
def youtube_page():
    groups = {}
    for p in _manual():
        groups.setdefault((p["account_id"], p["acc"]), []).append(p)
    cards = []
    for (aid, name), posts in groups.items():
        items = "".join(_manual_item(i, p) for i, p in enumerate(posts, 1))
        cards.append(f'<div class="card"><h2>{E(name)}: {len(posts)} to upload</h2>'
                     f'<a class="btn" href="/youtube/{aid}.zip">Download all {len(posts)} (zip, with titles.txt)</a>{items}</div>')
    intro = ('<div class="card"><p>YouTube uploads are set to "By hand" in Setup step 2, so YouTube clips wait here for you. '
             "Download them, drag them into "
             '<a href="https://studio.youtube.com" target="_blank">YouTube Studio</a>, paste the titles and descriptions, and '
             'schedule them for the suggested times. Then click <b>Mark uploaded</b>. Facebook and Instagram still post on their own.</p>'
             '<p class="muted">To have Clip Studio upload them itself, switch YouTube uploads to Automatic in Setup step 2.</p></div>')
    empty = '<div class="card muted">Nothing waiting. New YouTube clips show up here once you approve them.</div>'
    return page("YouTube uploads", f"<h1>YouTube uploads</h1>{intro}{''.join(cards) or empty}", "youtube")


@app.get("/youtube/{aid}.zip")
def youtube_zip(aid: int):
    import tempfile
    import zipfile
    from starlette.background import BackgroundTask
    posts = [p for p in _manual(aid) if p["file"] and Path(p["file"]).exists()]
    if not posts:
        return go("/youtube")
    tmp = tempfile.NamedTemporaryFile(suffix=".zip", delete=False, dir=str(store.DATA))
    tmp.close()
    notes = []
    with zipfile.ZipFile(tmp.name, "w", zipfile.ZIP_STORED) as z:
        for i, p in enumerate(posts, 1):
            name = safe_name(p["title"], i) + ".mp4"
            z.write(p["file"], name)
            notes.append(f"{name}\nSuggested time: {when(p['due_at'])}\nTitle: {p['title']}\nDescription:\n{p['description']}\n")
        z.writestr("titles.txt", ("\n" + "-" * 40 + "\n").join(notes))
    return FileResponse(tmp.name, media_type="application/zip", filename=safe_name(posts[0]["acc"]) + " uploads.zip",
                        background=BackgroundTask(os.unlink, tmp.name))


@app.post("/setup/youtube-mode")
def setup_youtube_mode(auto: str = Form("")):
    store.put("youtube_auto", auto == "1")
    if auto == "1":   # clips waiting for a hand upload go back on the schedule (overdue ones post within a minute)
        store.run("UPDATE posts SET status = 'scheduled' WHERE status = 'manual' AND account_id IN "
                  "(SELECT id FROM accounts WHERE platform = 'youtube')")
    pipeline.hold_youtube()
    return go("/setup?msg=" + quote_plus("YouTube clips now upload automatically, including the ones that were waiting." if auto == "1" else
                                          "YouTube clips now wait on the YouTube uploads page."))


# ------------------------------------------------------------------ start the background threads
@app.on_event("startup")
def start_threads():
    threading.Thread(target=pipeline.worker, daemon=True).start()
    threading.Thread(target=pipeline.poster, args=(media_url,), daemon=True).start()
