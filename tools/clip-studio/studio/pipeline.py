"""The background work: episode -> transcript -> clips picked by Claude -> clips cut; and the posting schedule.

Two threads. The worker takes one episode at a time through the steps; the poster checks every minute for posts
that are due. Both run at low priority (the service itself is niced), so the game on the same server comes first.
"""
import base64
import datetime as dt
import json
import os
import re
import shutil
import threading
import time
import traceback
from pathlib import Path
from zoneinfo import ZoneInfo

from . import clipper, posters, store

EPISODES = store.DATA / "episodes"
KINDS = {  # what kind of episode, and where its clips go by default
    "roundup": "Round Up (news and clips, Darren and Graham)",
    "interview": "Interview (Darren, Graham and a guest)",
    "other": "Other",
}
HOMES = {"grimerica": "The Grimerica Show", "outlawed": "Grimerica Outlawed", "ehlist": "Eh List"}
LAYOUT_PRESETS = {
    "auto": "Let Claude work it out from the video",
    "roundup_screen": "Screen share on the left, Darren and Graham stacked on the right",
    "grid3": "Three cameras side by side (interview grid)",
    "audio": "Sound only (waveform)",
}
PRESET_BOXES = {
    "roundup_screen": {"screen": [0.003, 0.139, 0.723, 0.717], "cam": [0.729, 0.25, 0.266, 0.5]},
    "grid3": {"left": [0.0, 0.0, 0.333, 1.0], "right": [0.667, 0.0, 0.333, 1.0], "screen": [0.333, 0.0, 0.334, 1.0],
              "cam": [0.0, 0.0, 0.333, 1.0]},
}
_wake = threading.Event()


def wake():
    _wake.set()


def log(*a):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *a, flush=True)


def episode_dir(eid):
    return EPISODES / str(eid)


# ------------------------------------------------------------------ the worker
def worker():
    clipper.FFMPEG, clipper.FFPROBE = clipper.find_tool("ffmpeg"), clipper.find_tool("ffprobe")
    for e in store.q("SELECT id FROM episodes WHERE status IN ('transcribing', 'picking', 'cutting')"):
        store.set_episode(e["id"], status="queued", note="Picked up again after a restart.")
    while True:
        ep = store.one("SELECT * FROM episodes WHERE status = 'queued' ORDER BY id LIMIT 1")
        if not ep:
            _wake.wait(30)
            _wake.clear()
            continue
        try:
            process(ep)
        except Exception as e:
            log("episode", ep["id"], "failed:", traceback.format_exc())
            store.set_episode(ep["id"], status="failed", note=str(e)[:500])


def process(ep):
    video = Path(ep["file"])
    p = clipper.paths(video)
    if not p["words"].exists():
        store.set_episode(ep["id"], status="transcribing", note="Writing down every word. About as long as the episode itself on this server.")
        model = store.get("whisper_model", "small.en")
        transcribe(video, model)
    store.set_episode(ep["id"], status="picking", note="Claude is reading the transcript and picking the clips.")
    if not p["clips"].exists():
        spec = pick(ep, video)
        p["clips"].write_text(json.dumps(spec, indent=1), encoding="utf-8")
    spec = json.loads(p["clips"].read_text(encoding="utf-8"))
    store.set_episode(ep["id"], status="cutting", note=f"Cutting {len(spec['clips'])} clips.")
    clipper.render(video)
    add_clips(ep, video, spec)
    # The source file is no longer needed once the clips exist: free the disk.
    if store.get("delete_source", True):
        try:
            video.unlink()
        except FileNotFoundError:
            pass
    store.set_episode(ep["id"], status="review", note="Clips are ready for your OK.")


def transcribe(video, model):
    """Like clipper.transcribe, but on this server's processor with the chosen model."""
    w, h, dur = clipper.probe(video)
    Model = clipper._whisper()
    audio = clipper.load_audio(video)
    threads = max(1, (os.cpu_count() or 1))
    words, lines = clipper._do_transcribe(lambda *a, **k: Model(*a, **k, cpu_threads=threads), audio, "cpu", model, "int8", dur)
    p = clipper.paths(video)
    p["words"].write_text(json.dumps(words), encoding="utf-8")
    size = f"{w}x{h}" if w else "audio only"
    p["txt"].write_text(f"SOURCE {video.name}  {size}  {clipper.stamp(dur)}\n" + "\n".join(lines), encoding="utf-8")
    for i, frac in enumerate((0.15, 0.5, 0.85) if w else (), 1):
        clipper.run([clipper.FFMPEG, "-y", "-ss", str(dur * frac), "-i", str(video), "-frames:v", "1", "-vf", "scale=960:-2",
                     str(video.with_suffix("")) + f".frame{i}.jpg"], check=False)


PICK_RULES = """You pick clips from one episode of Darren Grimes's podcast for his channels. Darren co-hosts with Graham Dunlop.

Return only JSON, no other text:
{"layouts": {...}, "clips": [{"type": "short"|"ehlist"|"highlight", "home": "grimerica"|"outlawed"|"ehlist",
  "start": seconds, "end": seconds, "title": "...", "description": "...", "layout": "screen"|"left"|"right"|"stack"|"full"}]}

What to pick:
- Shorts: 8 to 12 of them, 20 to 58 seconds each. Each must stand on its own: start on the first word of a sentence that
  sets up the point (the hook first), end right after the punchline or the point lands. Prefer moments where Darren and
  Graham react, joke or explain over stretches that are only someone else's video playing.
- Long cuts ("ehlist" for Canadian topics in a Round Up, "highlight" for an interview): one per clear single-topic stretch,
  3 to 12 minutes for Round Ups, 5 to 15 minutes for interviews. Start where the topic is introduced, end where it wraps up.
- Never start or end mid-word. Use the transcript's own timestamps; the word timings will snap them.
- Leave out slurs and anything likely to break YouTube's advertiser rules: end a clip before such a word.
- home: in a Round Up, Canadian politics and news go to "ehlist", everything else to "outlawed". In an interview everything
  goes to "grimerica".
- title: plain and specific, under 70 characters, no clickbait words like SHOCKING, no emoji. description: one or two
  plain sentences about what happens in the clip.
- layout for Shorts: "screen" when a screen share or video is on screen and the hosts are in small boxes beside it;
  "stack" when two people talk with no screen share; "left"/"right" to show one person; "full" when nothing else fits.

layouts: boxes as [x, y, width, height], fractions of the frame (0 to 1), for these names, read from the frames:
"screen" (the shared screen), "cam" (the hosts' camera boxes together), "left" and "right" (the two main faces for "stack").
Only include layouts if you were asked to work them out."""


def pick(ep, video):
    p = clipper.paths(video)
    transcript = p["txt"].read_text(encoding="utf-8")
    preset = ep["layout"]
    content = []
    want_layout = preset == "auto"
    if want_layout:
        for i in (1, 2, 3):
            f = Path(str(video.with_suffix("")) + f".frame{i}.jpg")
            if f.exists():
                content.append({"type": "image", "source": {"type": "base64", "media_type": "image/jpeg",
                                                             "data": base64.b64encode(f.read_bytes()).decode()}})
    content.append({"type": "text", "text":
                    f"Episode: {ep['title']}\nKind: {KINDS.get(ep['kind'], ep['kind'])}\n"
                    f"{'Work out the layouts from the frames above.' if want_layout else 'Layouts are already set; leave them out.'}"
                    f"{' It is sound only: use layout full for every Short.' if preset == 'audio' else ''}\n\n"
                    f"TRANSCRIPT (timestamps are hours:minutes:seconds)\n{transcript}"})
    text = posters.claude([{"role": "user", "content": content}], PICK_RULES)
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise RuntimeError("Claude's answer had no clip list in it.")
    spec = json.loads(m.group(0))
    words = json.loads(p["words"].read_text(encoding="utf-8"))
    _, _, dur = clipper.probe(video)
    clips = []
    for c in spec.get("clips", []):
        try:
            s, e = snap(words, clipper.secs(c["start"]), clipper.secs(c["end"]), dur)
        except Exception:
            continue
        if e - s < 5:
            continue
        kind = c.get("type") if c.get("type") in ("short", "ehlist", "highlight") else "short"
        home = c.get("home") if c.get("home") in HOMES else ("grimerica" if ep["kind"] == "interview" else "outlawed")
        clips.append({"type": kind, "home": home, "start": round(s, 2), "end": round(e, 2),
                      "title": str(c.get("title", "Clip"))[:100], "description": str(c.get("description", ""))[:1000],
                      "layout": c.get("layout", "screen") if preset != "audio" else "full"})
    layouts = PRESET_BOXES.get(preset) or {k: v for k, v in (spec.get("layouts") or {}).items()
                                           if isinstance(v, list) and len(v) == 4}
    return {"layouts": layouts, "clips": clips}


def snap(words, start, end, dur):
    """Start on the first word at or after the start, end just after the last word before the end."""
    first = min((w for w in words if w["s"] >= start - 0.3), key=lambda w: w["s"])
    last = max((w for w in words if w["e"] <= end + 0.3), key=lambda w: w["e"])
    return max(0.0, first["s"] - 0.15), min(dur, last["e"] + 0.25)


def add_clips(ep, video, spec):
    p = clipper.paths(video)
    counts = {}
    store.run("DELETE FROM clips WHERE episode_id = ? AND status = 'review'", ep["id"])
    for c in spec["clips"]:
        kind = c.get("type", "short")
        counts[kind] = counts.get(kind, 0) + 1
        stem = f"{counts[kind]:02d} - {clipper.safe(c.get('title', 'clip'))}"
        f = p["out"] / clipper.FOLDERS.get(kind, kind) / (stem + ".mp4")
        if not f.exists():
            continue
        desc = c.get("description", "")
        if ep["link"]:
            desc = (desc + f"\n\nFull episode: {ep['link']}").strip()
        store.run("INSERT INTO clips (episode_id, kind, home, title, description, start, end, file, status, created_at) "
                  "VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'review', ?)", ep["id"], kind, c.get("home", "outlawed"),
                  c.get("title", "Clip"), desc, clipper.secs(c["start"]), clipper.secs(c["end"]), str(f), store.now())


# ------------------------------------------------------------------ scheduling
def default_destinations(clip):
    """Which linked accounts a clip goes to: from the routing set on the Setup page."""
    route = (store.get("routing", {}) or {}).get(clip["home"], {})
    ids = []
    for platform in ("youtube", "facebook", "instagram"):
        aid = route.get(platform)
        if not aid:
            continue
        if platform == "instagram" and clip["kind"] != "short":
            continue                          # Instagram takes Reels only
        if platform == "facebook" and clip["kind"] != "short" and not store.get("long_to_facebook", False):
            continue
        ids.append(int(aid))
    return ids


def slots():
    s = store.get("slots", {"short": ["09:00", "13:00", "18:00"], "long": ["11:00"]})
    return s


def next_free_time(account_id, kind, after):
    """The next posting slot for this account and kind of clip that nothing else has taken."""
    tz = ZoneInfo(store.get("timezone", "America/Regina"))
    times = sorted(slots()["short" if kind == "short" else "long"])
    taken = {r["due_at"] for r in store.q("SELECT due_at FROM posts WHERE account_id = ? AND status != 'failed'", account_id)}
    day = dt.datetime.fromtimestamp(after, tz).date()
    for d in range(0, 120):
        date = day + dt.timedelta(days=d)
        for t in times:
            hh, mm = map(int, t.split(":"))
            when = int(dt.datetime(date.year, date.month, date.day, hh, mm, tzinfo=tz).timestamp())
            if when > after + 600 and when not in taken:
                return when
    return after + 86400


def youtube_by_hand():
    """Until YouTube's API audit passes, its uploads would be locked private, so YouTube clips wait for an upload by hand."""
    return not store.get("youtube_auto", False)


def hold_youtube():
    """Turn any YouTube post that is waiting to go out into one for upload by hand."""
    if youtube_by_hand():
        store.run("UPDATE posts SET status = 'manual', result = '' WHERE status = 'scheduled' AND account_id IN "
                  "(SELECT id FROM accounts WHERE platform = 'youtube')")


def schedule_clip(clip_id, account_ids):
    clip = store.one("SELECT * FROM clips WHERE id = ?", clip_id)
    for aid in account_ids:
        if store.one("SELECT 1 FROM posts WHERE clip_id = ? AND account_id = ?", clip_id, aid):
            continue
        due = next_free_time(aid, clip["kind"], store.now())
        store.run("INSERT INTO posts (clip_id, account_id, due_at) VALUES (?, ?, ?)", clip_id, aid, due)
    hold_youtube()
    store.run("UPDATE clips SET status = 'approved' WHERE id = ?", clip_id)


# ------------------------------------------------------------------ the poster
def poster(public_url_for):
    while True:
        try:
            hold_youtube()
            due = store.q("SELECT * FROM posts WHERE status = 'scheduled' AND due_at <= ? ORDER BY due_at LIMIT 5", store.now())
            for post in due:
                post_one(post, public_url_for)
            cleanup()
        except Exception:
            log("poster:", traceback.format_exc())
        time.sleep(60)


def post_one(post, public_url_for):
    clip = store.one("SELECT * FROM clips WHERE id = ?", post["clip_id"])
    acc = store.one("SELECT * FROM accounts WHERE id = ?", post["account_id"])
    if not clip or not acc or not Path(clip["file"]).exists():
        store.run("UPDATE posts SET status = 'failed', result = ? WHERE id = ?", "The clip or the account is gone.", post["id"])
        return
    if acc["platform"] == "youtube" and youtube_by_hand():
        store.run("UPDATE posts SET status = 'manual' WHERE id = ?", post["id"])
        return
    store.run("UPDATE posts SET status = 'posting', tries = tries + 1 WHERE id = ?", post["id"])
    try:
        if acc["platform"] == "youtube":
            res = posters.post_youtube(acc, clip, clip["file"])
        elif acc["platform"] == "facebook":
            res = posters.post_facebook(acc, clip, clip["file"])
        else:
            res = posters.post_instagram(acc, clip, clip["file"], public_url_for(clip["id"]))
        store.run("UPDATE posts SET status = 'posted', result = ?, posted_at = ? WHERE id = ?", res, store.now(), post["id"])
        log("posted", clip["title"], "to", acc["name"], res)
    except posters.PostError as e:
        again = e.retry and post["tries"] + 1 < 4
        store.run("UPDATE posts SET status = ?, result = ?, due_at = ? WHERE id = ?", "scheduled" if again else "failed",
                  str(e)[:600], store.now() + 1800 * (post["tries"] + 1), post["id"])
        log("post failed:", clip["title"], acc["name"], e)
    except Exception as e:
        again = post["tries"] + 1 < 4
        store.run("UPDATE posts SET status = ?, result = ?, due_at = ? WHERE id = ?", "scheduled" if again else "failed",
                  f"{type(e).__name__}: {str(e)[:500]}", store.now() + 1800 * (post["tries"] + 1), post["id"])
        log("post error:", traceback.format_exc())


def cleanup():
    """Clips posted everywhere more than two weeks ago, and skipped clips, are deleted from the disk."""
    old = store.now() - 14 * 86400
    for c in store.q("""SELECT c.* FROM clips c WHERE c.file != '' AND (
                          (c.status = 'skipped' AND c.created_at < ?) OR
                          (c.status = 'approved' AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.clip_id = c.id AND
                             (p.status IN ('scheduled', 'posting', 'manual') OR p.posted_at > ?))))""", old, old):
        try:
            Path(c["file"]).unlink()
        except FileNotFoundError:
            pass
        store.run("UPDATE clips SET file = '' WHERE id = ?", c["id"])


def disk_free():
    EPISODES.mkdir(parents=True, exist_ok=True)
    return shutil.disk_usage(EPISODES).free
