"""Linking accounts and posting: YouTube (Google OAuth), Facebook Pages and Instagram (Facebook Login).

Every call goes straight to the platform's own official API with httpx; nothing passes through anyone else.
"""
import os
import time
import urllib.parse

import httpx

from . import store

GRAPH = "v25.0"
GRAPH_URL = f"https://graph.facebook.com/{GRAPH}"
TIMEOUT = httpx.Timeout(60.0, read=600.0, write=600.0)


class PostError(Exception):
    """A post failed. 'retry' says whether trying again later could help."""

    def __init__(self, msg, retry=True):
        super().__init__(msg)
        self.retry = retry


def _check(r, what):
    if r.status_code >= 400:
        try:
            j = r.json()
            msg = (j.get("error") or {}).get("message") if isinstance(j.get("error"), dict) else j.get("error_description") or j.get("error")
        except Exception:
            msg = None
        msg = msg or r.text[:400]
        # 4xx other than rate limits and timeouts will fail the same way next time.
        raise PostError(f"{what}: {msg}", retry=r.status_code in (408, 429) or r.status_code >= 500)
    return r.json() if r.content else {}


# ------------------------------------------------------------------ Google / YouTube
GOOGLE_SCOPES = "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly"


def google_auth_url(redirect, state):
    g = store.get("google", {})
    return "https://accounts.google.com/o/oauth2/v2/auth?" + urllib.parse.urlencode({
        "client_id": g["client_id"], "redirect_uri": redirect, "response_type": "code", "scope": GOOGLE_SCOPES,
        "access_type": "offline", "prompt": "consent select_account", "state": state, "include_granted_scopes": "true"})


def google_finish(code, redirect):
    """Swap the sign-in code for tokens, find the channel, and save it as a linked account."""
    g = store.get("google", {})
    r = httpx.post("https://oauth2.googleapis.com/token", data={
        "code": code, "client_id": g["client_id"], "client_secret": g["client_secret"],
        "redirect_uri": redirect, "grant_type": "authorization_code"}, timeout=TIMEOUT)
    tok = _check(r, "Google sign-in")
    if not tok.get("refresh_token"):
        raise PostError("Google did not give a long-lasting token. Remove Clip Studio from your Google account's "
                        "third-party access page and connect again.", retry=False)
    r = httpx.get("https://www.googleapis.com/youtube/v3/channels", params={"part": "snippet", "mine": "true"},
                  headers={"Authorization": f"Bearer {tok['access_token']}"}, timeout=TIMEOUT)
    items = _check(r, "Reading the channel").get("items") or []
    if not items:
        raise PostError("That Google account has no YouTube channel. Pick the channel's account when signing in.", retry=False)
    ch = items[0]
    return store.save_account("youtube", ch["id"], ch["snippet"]["title"], {"refresh_token": tok["refresh_token"]})


def _google_access(acc):
    g = store.get("google", {})
    sec = store.account_secret(acc)
    r = httpx.post("https://oauth2.googleapis.com/token", data={
        "client_id": g["client_id"], "client_secret": g["client_secret"],
        "refresh_token": sec["refresh_token"], "grant_type": "refresh_token"}, timeout=TIMEOUT)
    if r.status_code == 400 and "invalid_grant" in r.text:
        raise PostError("YouTube access has expired or was removed. Reconnect this channel on the Accounts page. "
                        "(If this keeps happening every 7 days, set the Google app to 'In production'.)", retry=False)
    return _check(r, "YouTube sign-in")["access_token"]


def post_youtube(acc, clip, path):
    token = _google_access(acc)
    title = clip["title"][:100]
    meta = {"snippet": {"title": title, "description": clip["description"][:4900], "categoryId": "25"},
            "status": {"privacyStatus": "public", "selfDeclaredMadeForKids": False}}
    size = os.path.getsize(path)
    r = httpx.post("https://www.googleapis.com/upload/youtube/v3/videos",
                   params={"uploadType": "resumable", "part": "snippet,status"}, json=meta,
                   headers={"Authorization": f"Bearer {token}", "X-Upload-Content-Type": "video/mp4",
                            "X-Upload-Content-Length": str(size)}, timeout=TIMEOUT)
    _check(r, "Starting the YouTube upload")
    url = r.headers["Location"]
    with open(path, "rb") as f:
        r = httpx.put(url, content=f, headers={"Authorization": f"Bearer {token}", "Content-Type": "video/mp4",
                                              "Content-Length": str(size)}, timeout=TIMEOUT)
    j = _check(r, "Uploading to YouTube")
    vid = j["id"]
    privacy = (j.get("status") or {}).get("privacyStatus")
    note = "" if privacy == "public" else f" (YouTube set it to {privacy})"
    return f"https://youtu.be/{vid}{note}"


# ------------------------------------------------------------------ Meta: Facebook Pages and Instagram
META_SCOPES = ",".join(["pages_show_list", "pages_read_engagement", "pages_manage_posts", "business_management",
                        "instagram_basic", "instagram_content_publish"])


def meta_auth_url(redirect, state):
    m = store.get("meta", {})
    return f"https://www.facebook.com/{GRAPH}/dialog/oauth?" + urllib.parse.urlencode({
        "client_id": m["app_id"], "redirect_uri": redirect, "state": state, "scope": META_SCOPES,
        "response_type": "code"})


def meta_finish(code, redirect):
    """Swap the code for a long-lived token, then save every Page (and its Instagram account) it can post to."""
    m = store.get("meta", {})
    r = httpx.get(f"{GRAPH_URL}/oauth/access_token", params={
        "client_id": m["app_id"], "client_secret": m["app_secret"], "redirect_uri": redirect, "code": code}, timeout=TIMEOUT)
    short = _check(r, "Facebook sign-in")["access_token"]
    r = httpx.get(f"{GRAPH_URL}/oauth/access_token", params={
        "grant_type": "fb_exchange_token", "client_id": m["app_id"], "client_secret": m["app_secret"],
        "fb_exchange_token": short}, timeout=TIMEOUT)
    long_user = _check(r, "Facebook long-lived token")["access_token"]
    # Page tokens fetched with a long-lived user token don't expire.
    r = httpx.get(f"{GRAPH_URL}/me/accounts", params={
        "access_token": long_user, "limit": 100,
        "fields": "id,name,access_token,instagram_business_account{id,username}"}, timeout=TIMEOUT)
    pages = _check(r, "Listing your Facebook Pages").get("data") or []
    found = []
    for p in pages:
        store.save_account("facebook", p["id"], p["name"], {"page_token": p["access_token"]})
        found.append(f"Facebook: {p['name']}")
        ig = p.get("instagram_business_account")
        if ig:
            store.save_account("instagram", ig["id"], "@" + (ig.get("username") or ig["id"]),
                               {"page_token": p["access_token"], "page_id": p["id"]})
            found.append(f"Instagram: @{ig.get('username')}")
    if not pages:
        raise PostError("Facebook didn't share any Pages. When Facebook asks which Pages to allow, tick them all.", retry=False)
    return found


def post_facebook(acc, clip, path):
    """A Facebook Page Reel (3 to 90 seconds, vertical). Longer clips go up as an ordinary Page video."""
    sec = store.account_secret(acc)
    tok, page = sec["page_token"], acc["ext_id"]
    size = os.path.getsize(path)
    desc = (clip["title"] + "\n\n" + clip["description"]).strip()
    if clip["kind"] != "short" or clip["end"] - clip["start"] > 90:
        with open(path, "rb") as f:
            r = httpx.post(f"https://graph-video.facebook.com/{GRAPH}/{page}/videos",
                           data={"access_token": tok, "title": clip["title"][:250], "description": desc},
                           files={"source": ("clip.mp4", f, "video/mp4")}, timeout=TIMEOUT)
        j = _check(r, "Posting the video to Facebook")
        return f"https://www.facebook.com/{page}/videos/{j.get('id', '')}"
    r = httpx.post(f"{GRAPH_URL}/{page}/video_reels", json={"upload_phase": "start", "access_token": tok}, timeout=TIMEOUT)
    vid = _check(r, "Starting the Facebook Reel")["video_id"]
    with open(path, "rb") as f:
        r = httpx.post(f"https://rupload.facebook.com/video-upload/{GRAPH}/{vid}", content=f, timeout=TIMEOUT,
                       headers={"Authorization": f"OAuth {tok}", "offset": "0", "file_size": str(size),
                                "Content-Type": "application/octet-stream"})
    _check(r, "Uploading the Facebook Reel")
    r = httpx.post(f"{GRAPH_URL}/{page}/video_reels", params={
        "access_token": tok, "video_id": vid, "upload_phase": "finish", "video_state": "PUBLISHED",
        "description": desc[:2200]}, timeout=TIMEOUT)
    _check(r, "Publishing the Facebook Reel")
    return f"https://www.facebook.com/reel/{vid}"


def post_instagram(acc, clip, path, public_url):
    """An Instagram Reel. Instagram fetches the video itself from a web address this server hands out."""
    if clip["kind"] != "short":
        raise PostError("Instagram only takes the Shorts (Reels), not the long cuts.", retry=False)
    sec = store.account_secret(acc)
    tok, ig = sec["page_token"], acc["ext_id"]
    caption = (clip["title"] + "\n\n" + clip["description"]).strip()[:2200]
    r = httpx.post(f"{GRAPH_URL}/{ig}/media", data={
        "media_type": "REELS", "video_url": public_url, "caption": caption, "share_to_feed": "true",
        "access_token": tok}, timeout=TIMEOUT)
    container = _check(r, "Starting the Instagram Reel")["id"]
    for _ in range(60):                                   # Instagram processes the video: wait up to 10 minutes
        time.sleep(10)
        r = httpx.get(f"{GRAPH_URL}/{container}", params={"fields": "status_code,status", "access_token": tok}, timeout=TIMEOUT)
        st = _check(r, "Checking the Instagram Reel")
        if st.get("status_code") == "FINISHED":
            break
        if st.get("status_code") in ("ERROR", "EXPIRED"):
            raise PostError(f"Instagram couldn't process the video: {st.get('status')}", retry=True)
    else:
        raise PostError("Instagram took too long to process the video.", retry=True)
    r = httpx.post(f"{GRAPH_URL}/{ig}/media_publish", data={"creation_id": container, "access_token": tok}, timeout=TIMEOUT)
    mid = _check(r, "Publishing the Instagram Reel")["id"]
    r = httpx.get(f"{GRAPH_URL}/{mid}", params={"fields": "permalink", "access_token": tok}, timeout=TIMEOUT)
    try:
        return r.json().get("permalink") or f"Instagram media {mid}"
    except Exception:
        return f"Instagram media {mid}"


# ------------------------------------------------------------------ Claude
def claude(messages, system, max_tokens=8000):
    key = store.get("claude_key")
    if not key:
        raise PostError("No Claude API key yet. Add it on the Setup page.", retry=False)
    model = store.get("claude_model", "claude-sonnet-5-5")
    r = httpx.post("https://api.anthropic.com/v1/messages", json={
        "model": model, "max_tokens": max_tokens, "system": system, "messages": messages},
        headers={"x-api-key": key, "anthropic-version": "2023-06-01"}, timeout=httpx.Timeout(60.0, read=900.0))
    j = _check(r, "Claude")
    return "".join(b.get("text", "") for b in j.get("content", []) if b.get("type") == "text")
