"""Grimerica Clipper - turns one episode into Shorts, Eh List cuts and interview highlights.

Step 1  transcribe : episode -> <name>.transcript.txt, <name>.words.json, frames (local Whisper, GPU if available)
Step 2  (Claude)   : reads the transcript, writes <name>.clips.json next to the episode
Step 3  render     : cuts every clip in clips.json into  <episode folder>/<name>_clips/{shorts,ehlist,highlights}

Usage:  python clipper.py auto "episode.mp4"     (transcribes, or renders if clips.json exists)
"""
import json, os, re, shutil, subprocess, sys, tempfile
from pathlib import Path

W, H = 1080, 1920
FONT = os.environ.get("CLIPPER_FONT") or ("Arial Black" if os.name == "nt" else "Noto Sans Black")
DEFAULT_LAYOUTS = {            # boxes are [x, y, w, h] as fractions of the source frame
    "left":   [0.0, 0.0, 0.5, 1.0],
    "right":  [0.5, 0.0, 0.5, 1.0],
    "screen": [0.0, 0.0, 0.75, 1.0],
    "cam":    [0.75, 0.0, 0.25, 0.5],
}
MAX_LONG_H = None   # set by the server: long cuts from a taller video are scaled down to this height
FOLDERS = {"short": "shorts", "ehlist": "ehlist", "highlight": "highlights"}


def find_tool(name):
    p = shutil.which(name)
    if p:
        return p
    exe = name + (".exe" if os.name == "nt" else "")
    for root in [Path.home() / "ffmpeg", Path(__file__).parent]:
        if root.exists():
            for hit in root.rglob(exe):
                return str(hit)
    sys.exit(f"Could not find {name}. Put ffmpeg in {Path.home() / 'ffmpeg'} or on PATH.")


FFMPEG = FFPROBE = None


def run(cmd, cwd=None, check=True):
    r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, errors="replace")
    if check and r.returncode != 0:
        raise RuntimeError(r.stderr[-1500:])
    return r


def probe(video):
    """(width, height, duration). Width and height are None for a sound-only file (an .mp3, .m4a or audio .mp4)."""
    r = run([FFPROBE, "-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration",
             "-of", "json", str(video)])
    j = json.loads(r.stdout)
    vids = [s for s in j.get("streams", []) if s.get("codec_type") == "video" and s.get("width")]
    if not any(s.get("codec_type") == "audio" for s in j.get("streams", [])):
        sys.exit(f"{Path(video).name} has no sound track, so there is nothing to transcribe.")
    dur = float(j["format"]["duration"])
    return (vids[0]["width"], vids[0]["height"], dur) if vids else (None, None, dur)


def secs(t):
    if isinstance(t, (int, float)):
        return float(t)
    parts = [float(p) for p in str(t).strip().split(":")]
    return sum(p * 60 ** i for i, p in enumerate(reversed(parts)))


def stamp(t):
    t = int(t)
    return f"{t // 3600}:{t % 3600 // 60:02d}:{t % 60:02d}"


def paths(video):
    video = Path(video)
    base = video.with_suffix("")
    return {"words": Path(str(base) + ".words.json"), "txt": Path(str(base) + ".transcript.txt"),
            "clips": Path(str(base) + ".clips.json"), "out": Path(str(base) + "_clips")}


# ---------------------------------------------------------------- transcribe
def _add_nvidia_dlls():
    if os.name != "nt":
        return
    try:
        import nvidia
        for root in nvidia.__path__:
            for b in Path(root).glob("*/bin"):
                os.add_dll_directory(str(b))
                os.environ["PATH"] = str(b) + os.pathsep + os.environ["PATH"]
    except Exception:
        pass


def _whisper():
    try:
        import faster_whisper
    except ImportError:
        print("Installing faster-whisper (first run only)...")
        pkgs = ["faster-whisper"]
        if os.name == "nt":
            pkgs += ["nvidia-cublas-cu12", "nvidia-cudnn-cu12"]
        subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", *pkgs])
        import faster_whisper
    _add_nvidia_dlls()
    return faster_whisper.WhisperModel


def load_audio(video):
    """The episode's sound as 16 kHz mono samples, read with ffmpeg (so faster-whisper never has to open the file itself;
    its own reader breaks when the PyAV library installed is a different version than it expects)."""
    import numpy as np
    print("Reading the sound...")
    r = subprocess.run([FFMPEG, "-nostdin", "-v", "error", "-i", str(video), "-vn", "-ac", "1", "-ar", "16000",
                        "-f", "s16le", "-"], capture_output=True)
    if r.returncode != 0 or not r.stdout:
        raise RuntimeError("ffmpeg could not read the sound: " + r.stderr.decode(errors="replace")[-800:])
    return np.frombuffer(r.stdout, np.int16).astype(np.float32) / 32768.0


def _do_transcribe(Model, audio, device, model, compute, duration):
    print(f"Transcribing on {device} with {model}...")
    m = Model(model, device=device, compute_type=compute)
    segs, _ = m.transcribe(audio, word_timestamps=True, vad_filter=True, language="en")
    words, lines, last = [], [], -1
    for s in segs:
        lines.append(f"[{stamp(s.start)}] {s.text.strip()}")
        for w in s.words or []:
            words.append({"w": w.word.strip(), "s": round(w.start, 2), "e": round(w.end, 2)})
        pct = int(100 * s.end / duration)
        if pct >= last + 5:
            last = pct
            print(f"  {pct}%  ({stamp(s.end)})", flush=True)
    return words, lines


def transcribe(video):
    p = paths(video)
    w, h, dur = probe(video)
    Model = _whisper()
    audio = load_audio(video)
    try:
        words, lines = _do_transcribe(Model, audio, "cuda", "large-v3-turbo", "float16", dur)
    except Exception as e:
        print(f"GPU transcription failed ({str(e)[:200]}). Falling back to CPU (slower).")
        words, lines = _do_transcribe(Model, audio, "cpu", "small.en", "int8", dur)
    p["words"].write_text(json.dumps(words), encoding="utf-8")
    size = f"{w}x{h}" if w else "audio only"
    p["txt"].write_text(f"SOURCE {Path(video).name}  {size}  {stamp(dur)}\n" + "\n".join(lines), encoding="utf-8")
    for i, frac in enumerate((0.1, 0.35, 0.6, 0.85) if w else (), 1):      # frames so the layout boxes can be set
        run([FFMPEG, "-y", "-ss", str(dur * frac), "-i", str(video), "-frames:v", "1", "-vf", "scale=960:-2",
             str(Path(str(Path(video).with_suffix("")) + f".frame{i}.jpg"))], check=False)
    print(f"\nDone. Transcript: {p['txt']}\nNow tell Claude it's ready and it will pick the clips.")


# ---------------------------------------------------------------- render
def box_px(box, sw, sh):
    x, y, w, h = box
    even = lambda v: max(2, int(v) // 2 * 2)
    return f"crop={even(w * sw)}:{even(h * sh)}:{int(x * sw)}:{int(y * sh)}"


def cover(tw, th):
    return f"scale={tw}:{th}:force_original_aspect_ratio=increase,crop={tw}:{th}"


def vertical_graph(layout, L, sw, sh):
    """returns (filtergraph ending in [v], caption_y)"""
    if layout in ("left", "right") or (layout in L and layout not in ("screen", "cam", "stack", "full")):
        return f"[0:v]{box_px(L[layout], sw, sh)},{cover(W, H)}[v0]", 1300
    if layout == "stack":
        return (f"[0:v]split[a][b];[a]{box_px(L['left'], sw, sh)},{cover(W, H // 2)}[t];"
                f"[b]{box_px(L['right'], sw, sh)},{cover(W, H // 2)}[u];[t][u]vstack[v0]"), H // 2
    if layout == "screen":
        x, y, bw, bh = L["screen"]          # the top panel takes the screen's own shape, so there are no black bars
        top = max(480, min(1100, int(W * (bh * sh) / (bw * sw)) // 2 * 2))
        return (f"[0:v]split[a][b];[a]{box_px(L['screen'], sw, sh)},scale={W}:{top}:force_original_aspect_ratio=decrease,"
                f"pad={W}:{top}:(ow-iw)/2:(oh-ih)/2[t];[b]{box_px(L['cam'], sw, sh)},{cover(W, H - top)}[u];"
                f"[t][u]vstack[v0]"), top
    # full: whole frame over a blurred copy of itself
    return (f"[0:v]split[a][b];[a]{cover(W, H)},boxblur=30:5,eq=brightness=-0.15[bg];"
            f"[b]scale={W}:-2[fg];[bg][fg]overlay=0:(H-h)/2[v0]"), 1380


def audio_graph(tw, th, length, wave_h):
    """For a sound-only episode: a dark background with the voice drawn as a moving waveform. Ends in [v0]."""
    return (f"color=c=0x15100c:s={tw}x{th}:d={length:.2f}[bg];"
            f"[0:a]showwaves=s={tw}x{wave_h}:mode=cline:draw=full:rate=30:scale=sqrt:colors=white,"
            f"format=rgba,colorchannelmixer=rr=0.94:gg=0.77:bb=0.25[wav];"
            f"[bg][wav]overlay=0:(H-h)/2:shortest=1[v0]")


def ass_time(t):
    t = max(0, t)
    return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}"


def make_ass(words, start, end, y, path):
    ws = [w for w in words if w["s"] >= start - 0.05 and w["e"] <= end + 0.3]
    groups, cur = [], []
    for w in ws:                                   # up to 3 words per caption, break on pauses and punctuation
        if cur and (len(cur) == 3 or w["s"] - cur[-1]["e"] > 0.6):
            groups.append(cur); cur = []
        cur.append(w)
        if re.search(r"[.?!,]$", w["w"]) and len(cur) >= 2:
            groups.append(cur); cur = []
    if cur:
        groups.append(cur)
    head = (f"[Script Info]\nScriptType: v4.00+\nPlayResX: {W}\nPlayResY: {H}\nWrapStyle: 2\n\n[V4+ Styles]\n"
            "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, "
            "Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n"
            f"Style: C,{FONT},84,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,7,2,5,60,60,0,1\n\n"
            "[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n")
    out = []
    for gi, g in enumerate(groups):
        g_end = min(groups[gi + 1][0]["s"], g[-1]["e"] + 0.8) if gi + 1 < len(groups) else g[-1]["e"] + 0.3
        for i, w in enumerate(g):                  # one event per word so the spoken word is highlighted yellow
            a = w["s"]
            b = g[i + 1]["s"] if i + 1 < len(g) else g_end
            text = " ".join(("{\\c&H00E5FF&}" + x["w"].upper() + "{\\c&HFFFFFF&}") if j == i else x["w"].upper()
                            for j, x in enumerate(g))
            out.append(f"Dialogue: 0,{ass_time(a - start)},{ass_time(b - start)},C,,0,0,0,,{{\\pos({W // 2},{y})}}{text}")
    Path(path).write_text(head + "\n".join(out) + "\n", encoding="utf-8")


def encoders():
    r = run([FFMPEG, "-hide_banner", "-encoders"], check=False)
    nv = ["-c:v", "h264_nvenc", "-preset", "p5", "-rc", "vbr", "-cq", "21", "-b:v", "0"]
    cpu = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20"]
    return ([nv] if "h264_nvenc" in r.stdout else []) + [cpu]


def safe(name):
    return re.sub(r'[\\/:*?"<>|]+', "", name).strip()[:90] or "clip"


def render(video):
    p = paths(video)
    spec = json.loads(p["clips"].read_text(encoding="utf-8"))
    words = json.loads(p["words"].read_text(encoding="utf-8")) if p["words"].exists() else []
    L = {**DEFAULT_LAYOUTS, **spec.get("layouts", {})}
    sw, sh, dur = probe(video)
    encs = encoders()
    counts, made = {}, 0
    for c in spec["clips"]:
        kind = c.get("type", "short")
        start, end = secs(c["start"]), min(secs(c["end"]), dur)
        counts[kind] = counts.get(kind, 0) + 1
        folder = p["out"] / FOLDERS.get(kind, kind)
        folder.mkdir(parents=True, exist_ok=True)
        stem = f"{counts[kind]:02d} - {safe(c.get('title', 'clip'))}"
        out = folder / (stem + ".mp4")
        note = "\n\n".join(x for x in [c.get("title", ""), c.get("description", ""),
                                       f"Source: {Path(video).name}  {stamp(start)} - {stamp(end)}"] if x)
        (folder / (stem + ".txt")).write_text(note, encoding="utf-8")
        if out.exists() and not spec.get("overwrite"):
            print(f"skip (exists)  {out.name}"); continue
        base = [FFMPEG, "-y", "-hide_banner", "-loglevel", "error", "-ss", f"{start:.2f}", "-i", str(Path(video).resolve()),
                "-t", f"{end - start:.2f}"]
        with tempfile.TemporaryDirectory() as tmp:
            if kind == "short":
                if sw:
                    graph, y = vertical_graph(c.get("layout", "full"), L, sw, sh)
                else:
                    graph, y = audio_graph(W, H, end - start, 500), 1450
                if words and c.get("captions", True):
                    make_ass(words, start, end, c.get("caption_y", y), Path(tmp) / "c.ass")
                    graph += ";[v0]subtitles=c.ass[v]"       # relative path + cwd avoids Windows drive-letter escaping
                else:
                    graph += ";[v0]null[v]"
                mid = ["-filter_complex", graph, "-map", "[v]", "-map", "0:a:0?"]
            elif sw:
                mid = ["-map", "0:v:0", "-map", "0:a:0?"] + (["-vf", f"scale=-2:{MAX_LONG_H}"] if MAX_LONG_H and sh > MAX_LONG_H else [])
            else:   # a sound-only episode: a landscape waveform video for the cuts and highlights
                mid = ["-filter_complex", audio_graph(1280, 720, end - start, 360) + ";[v0]null[v]",
                       "-map", "[v]", "-map", "0:a:0"]
            tail = ["-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(out.resolve())]
            err = None
            for enc in encs:
                try:
                    run(base + mid + enc + tail, cwd=tmp); err = None; break
                except RuntimeError as e:
                    err = e
            if err:
                print(f"FAILED  {out.name}\n{err}"); continue
        made += 1
        print(f"made  {FOLDERS.get(kind, kind)}/{out.name}", flush=True)
    print(f"\n{made} clips written to {p['out']}")


def main():
    global FFMPEG, FFPROBE
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    mode, video = sys.argv[1], Path(sys.argv[2])
    if not video.exists():
        sys.exit(f"Not found: {video}")
    FFMPEG, FFPROBE = find_tool("ffmpeg"), find_tool("ffprobe")
    if mode == "auto":
        mode = "render" if paths(video)["clips"].exists() else "transcribe"
    {"transcribe": transcribe, "render": render}[mode](video)


if __name__ == "__main__":
    main()
