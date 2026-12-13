#!/usr/bin/env python3
"""
Renderer Video Kodingan Lirik TikTok (1080x1920, 60fps, H.264 MP4)
Lagu: LE SSERAFIM - Perfect Night (136 BPM)

Membuat video kodingan estetik siap upload TikTok (format vertikal 9:16)
dengan tampilan VS Code Editor + Terminal Live Lyrics + Equalizer 136 BPM
+ animasi jam 11:59 -> 00:00 AFTER MIDNIGHT.

Penggunaan:
  python render_video.py                             # Render mode tiktok (~52.7s)
  python render_video.py --mode chorus               # Render mode chorus (~31.7s)
  python render_video.py --mode full                 # Render lagu penuh (~2m39s)
  python render_video.py --audio "PerfectNight.mp3"  # Gabung file audio MP3 kamu (auto-sync)
"""

import argparse
import math
import os
import subprocess
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from perfect_night import LYRICS

# ==============================================================================
# Konfigurasi Canvas & Warna (Midnight Neon IDE Palette)
# ==============================================================================
W, H = 1080, 1920
BPM = 136.0
BEAT_SEC = 60.0 / BPM

C_BG_TOP = (8, 8, 18)
C_BG_MID = (15, 11, 34)
C_BG_BOT = (8, 10, 22)

C_CARD_IDE = (16, 17, 31, 240)
C_CARD_IDE_BAR = (22, 24, 43, 255)
C_CARD_TERM = (11, 12, 23, 242)
C_CARD_TERM_BAR = (18, 20, 37, 255)
C_CARD_PLAYER = (17, 17, 34, 242)

C_PINK = (255, 92, 168)
C_CYAN = (92, 225, 230)
C_PURPLE = (157, 123, 255)
C_GOLD = (255, 209, 102)
C_GREEN = (74, 222, 128)
C_RED = (255, 95, 86)
C_WHITE = (248, 247, 255)
C_MUTED = (140, 136, 176)
C_DIM = (82, 80, 112)

FONT_DIR = Path(r"C:\Windows\Fonts")


def load_font(name: str, size: int) -> ImageFont.FreeTypeFont:
    path = FONT_DIR / name
    if path.exists():
        return ImageFont.truetype(str(path), size)
    return ImageFont.load_default()


# ==============================================================================
# Font Set
# ==============================================================================
F_CODE = load_font("consola.ttf", 22)
F_CODE_BOLD = load_font("consolab.ttf", 22)
F_TERM_CMD = load_font("consola.ttf", 24)
F_TERM_CMD_BOLD = load_font("consolab.ttf", 24)
F_LYRIC_ACTIVE = load_font("consolab.ttf", 36)
F_LYRIC_PAST = load_font("consolab.ttf", 28)
F_LYRIC_TAG = load_font("consola.ttf", 19)
F_UI_BOLD = load_font("segoeuib.ttf", 24)
F_UI_TITLE = load_font("segoeuib.ttf", 27)
F_UI_SEMI = load_font("seguisb.ttf", 20)
F_UI_SMALL = load_font("seguisb.ttf", 17)
F_CLOCK = load_font("consolab.ttf", 22)


# ==============================================================================
# Kata-kata Sorotan Neon dalam Lirik
# ==============================================================================
HIGHLIGHT_WORDS: Dict[str, Tuple[int, int, int]] = {
    "girlies": C_PINK,
    "otherworldly": C_CYAN,
    "tonight": C_CYAN,
    "Tonight": C_CYAN,
    "red light": C_RED,
    "goodbye": C_PINK,
    "Ooh": C_PURPLE,
    "ooh-ooh-ooh": C_PURPLE,
    "magic": C_CYAN,
    "dancin'": C_PINK,
    "girls": C_PINK,
    "Perfect energy": C_CYAN,
    "flawless": C_PINK,
    "free": C_CYAN,
    "whole wide world": C_PINK,
    "wrong or right": C_PURPLE,
    "11:59": C_GOLD,
    "midnight": C_PINK,
    "credit card": C_CYAN,
    "good company": C_PINK,
    "loading?": C_GOLD,
    "babe": C_PINK,
    "slow motion": C_CYAN,
}


def clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else (hi if v > hi else v)


def ease_out_cubic(x: float) -> float:
    x = clamp(x, 0.0, 1.0)
    return 1.0 - (1.0 - x) ** 3


def lerp_color(c1: Tuple[int, int, int], c2: Tuple[int, int, int], t: float) -> Tuple[int, int, int]:
    t = clamp(t, 0.0, 1.0)
    return (
        int(c1[0] + (c2[0] - c1[0]) * t),
        int(c1[1] + (c2[1] - c1[1]) * t),
        int(c1[2] + (c2[2] - c1[2]) * t),
    )


def get_section_label(ts: float) -> Tuple[str, Tuple[int, int, int]]:
    if (61.0 <= ts < 64.5) or (110.3 <= ts < 113.7) or ts >= 152.4:
        return "AFTER MIDNIGHT", C_PINK
    if (57.7 <= ts < 61.0) or (107.0 <= ts < 110.3) or (149.0 <= ts < 152.4):
        return "11:59 PM", C_GOLD
    if (49.0 <= ts < 64.5) or (98.6 <= ts < 113.7) or ts >= 140.9:
        return "POST-CHORUS", C_CYAN
    if (35.1 <= ts < 49.0) or (84.6 <= ts < 98.6) or (127.0 <= ts < 140.9):
        return "CHORUS", C_PINK
    if (28.1 <= ts < 35.1) or (77.5 <= ts < 84.6) or (120.0 <= ts < 127.0):
        return "PRE-CHORUS", C_PURPLE
    if ts < 14.3:
        return "INTRO", C_MUTED
    return "VERSE", C_PURPLE


def get_clock_state(ts: float) -> Tuple[str, Tuple[int, int, int], str]:
    if (61.0 <= ts < 64.5) or (110.3 <= ts < 113.7) or ts >= 152.4:
        return "00:00  AFTER MIDNIGHT", C_PINK, "00:00"
    if (57.7 <= ts < 61.0) or (107.0 <= ts < 110.3) or (149.0 <= ts < 152.4):
        return "11:59 PM", C_GOLD, "11:59"
    if ts >= 49.0:
        return "23:58 PM", C_CYAN, "23:58"
    return "23:58 PM", C_PURPLE, "23:58"


def tokenize_lyric(text: str, base_color: Tuple[int, int, int]) -> List[Tuple[str, Tuple[int, int, int]]]:
    """Memecah kalimat lirik menjadi segmen (teks, warna) berdasarkan kata sorotan."""
    n = len(text)
    colors = [base_color] * n
    # Urutkan frasa dari terpanjang agar frasa multi-kata diprioritaskan
    for phrase in sorted(HIGHLIGHT_WORDS.keys(), key=len, reverse=True):
        col = HIGHLIGHT_WORDS[phrase]
        start = 0
        while True:
            idx = text.find(phrase, start)
            if idx == -1:
                break
            for k in range(idx, idx + len(phrase)):
                colors[k] = col
            start = idx + len(phrase)

    segments: List[Tuple[str, Tuple[int, int, int]]] = []
    if not text:
        return segments
    cur_col = colors[0]
    buf = [text[0]]
    for i in range(1, n):
        if colors[i] == cur_col:
            buf.append(text[i])
        else:
            segments.append(("".join(buf), cur_col))
            cur_col = colors[i]
            buf = [text[i]]
    segments.append(("".join(buf), cur_col))
    return segments


def wrap_lyric(text: str, font: ImageFont.FreeTypeFont, max_w: int) -> List[Tuple[int, str]]:
    """Word-wrap teks menjadi list (start_char_index, substring) yang muat di max_w."""
    words = text.split(" ")
    lines: List[Tuple[int, str]] = []
    cur = ""
    cur_start = 0
    cursor = 0

    dummy = ImageDraw.Draw(Image.new("RGB", (10, 10)))
    for wi, w in enumerate(words):
        candidate = w if not cur else f"{cur} {w}"
        if dummy.textlength(candidate, font=font) <= max_w or not cur:
            if not cur:
                cur_start = cursor
            cur = candidate
        else:
            lines.append((cur_start, cur))
            cur_start = cursor
            cur = w
        cursor += len(w) + 1
    if cur:
        lines.append((cur_start, cur))
    return lines


def draw_python_icon(draw: ImageDraw.ImageDraw, cx: int, cy: int, scale: float = 1.0) -> None:
    s = scale
    draw.rounded_rectangle(
        [cx - 10 * s, cy - 10 * s, cx + 4 * s, cy + 2 * s],
        radius=int(4 * s),
        fill=(55, 118, 171),
    )
    draw.rounded_rectangle(
        [cx - 4 * s, cy - 2 * s, cx + 10 * s, cy + 10 * s],
        radius=int(4 * s),
        fill=(255, 212, 59),
    )


def draw_music_note(draw: ImageDraw.ImageDraw, cx: int, cy: int, size: float, color: Tuple[int, int, int]) -> None:
    # Gambar not balok ganda vektor agar bebas dari glyph missing
    s = size
    draw.line([(cx - 0.35 * s, cy + 0.35 * s), (cx - 0.35 * s, cy - 0.55 * s)], fill=color, width=max(2, int(0.14 * s)))
    draw.line([(cx + 0.45 * s, cy + 0.25 * s), (cx + 0.45 * s, cy - 0.65 * s)], fill=color, width=max(2, int(0.14 * s)))
    draw.polygon(
        [
            (cx - 0.42 * s, cy - 0.55 * s),
            (cx + 0.52 * s, cy - 0.72 * s),
            (cx + 0.52 * s, cy - 0.44 * s),
            (cx - 0.42 * s, cy - 0.27 * s),
        ],
        fill=color,
    )
    draw.ellipse([cx - 0.70 * s, cy + 0.14 * s, cx - 0.20 * s, cy + 0.58 * s], fill=color)
    draw.ellipse([cx + 0.10 * s, cy + 0.04 * s, cx + 0.60 * s, cy + 0.48 * s], fill=color)


def build_static_base() -> Image.Image:
    """Membuat background gradient, glow, dan frame kartu dengan 2x supersampling."""
    S = 2
    bw, bh = W * S, H * S

    # Vertical gradient via numpy (cepat dan mulus)
    y_norm = np.linspace(0.0, 1.0, bh, dtype=np.float32)[:, None]
    bg = np.zeros((bh, bw, 3), dtype=np.uint8)
    for ch in range(3):
        top_mid = C_BG_TOP[ch] * (1.0 - np.clip(y_norm * 2.0, 0, 1)) + C_BG_MID[ch] * np.clip(y_norm * 2.0, 0, 1)
        mid_bot = C_BG_MID[ch] * (1.0 - np.clip((y_norm - 0.5) * 2.0, 0, 1)) + C_BG_BOT[ch] * np.clip((y_norm - 0.5) * 2.0, 0, 1)
        col = np.where(y_norm < 0.5, top_mid, mid_bot)
        bg[:, :, ch] = col.astype(np.uint8)

    base = Image.fromarray(bg, mode="RGB").convert("RGBA")

    # Ambient glowing blobs
    glow_layer = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow_layer)
    gd.ellipse([-300 * S, -100 * S, 900 * S, 1100 * S], fill=(123, 63, 228, 70))
    gd.ellipse([300 * S, 780 * S, 1380 * S, 1850 * S], fill=(255, 62, 157, 55))
    gd.ellipse([-200 * S, 1100 * S, 650 * S, 1950 * S], fill=(56, 189, 248, 36))
    glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(radius=140 * S))
    base = Image.alpha_composite(base, glow_layer)

    # Dot-grid halus di background
    grid = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    gr = ImageDraw.Draw(grid)
    step = 48 * S
    r_dot = 2 * S
    for gx in range(24 * S, bw, step):
        for gy in range(24 * S, bh, step):
            gr.ellipse([gx - r_dot, gy - r_dot, gx + r_dot, gy + r_dot], fill=(255, 255, 255, 10))
    base = Image.alpha_composite(base, grid)

    # Helper menggambar kartu kaca dengan shadow halus
    cards = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    cd = ImageDraw.Draw(cards)

    def draw_card(x1: int, y1: int, x2: int, y2: int, radius: int, fill, border_col, bar_h: int = 0, bar_fill=None):
        # Soft drop shadow
        sh = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sh)
        sd.rounded_rectangle(
            [x1 * S, (y1 + 12) * S, x2 * S, (y2 + 18) * S],
            radius=radius * S,
            fill=(0, 0, 0, 125),
        )
        sh = sh.filter(ImageFilter.GaussianBlur(radius=22 * S))
        nonlocal cards
        cards = Image.alpha_composite(cards, sh)
        cd2 = ImageDraw.Draw(cards)
        cd2.rounded_rectangle([x1 * S, y1 * S, x2 * S, y2 * S], radius=radius * S, fill=fill, outline=border_col, width=2 * S)
        if bar_h > 0 and bar_fill is not None:
            cd2.rounded_rectangle([x1 * S, y1 * S, x2 * S, (y1 + bar_h) * S], radius=radius * S, fill=bar_fill)
            cd2.rectangle([x1 * S, (y1 + radius) * S, x2 * S, (y1 + bar_h) * S], fill=bar_fill)
            cd2.line([(x1 + 1) * S, (y1 + bar_h) * S, (x2 - 1) * S, (y1 + bar_h) * S], fill=(255, 255, 255, 18), width=2 * S)
        return cd2

    # 1. Top Header Pill
    draw_card(64, 168, 1016, 242, 22, (20, 19, 39, 232), (157, 123, 255, 70))

    # 2. VS Code Editor Card
    cd = draw_card(64, 266, 1016, 746, 26, C_CARD_IDE, (157, 123, 255, 72), bar_h=54, bar_fill=C_CARD_IDE_BAR)
    # macOS traffic lights
    for idx, col in enumerate([(255, 95, 86), (255, 189, 46), (39, 201, 63)]):
        cx = (104 + idx * 28) * S
        cy = 293 * S
        cd.ellipse([cx - 8 * S, cy - 8 * S, cx + 8 * S, cy + 8 * S], fill=col)
    # Active Editor Tab
    cd.rounded_rectangle([186 * S, 274 * S, 456 * S, 320 * S], radius=12 * S, fill=C_CARD_IDE)
    cd.rectangle([186 * S, 304 * S, 456 * S, 320 * S], fill=C_CARD_IDE)
    cd.rounded_rectangle([186 * S, 274 * S, 456 * S, 278 * S], radius=2 * S, fill=C_PINK)
    draw_python_icon(cd, 214 * S, 296 * S, scale=1.0 * S)

    # 3. Terminal Card
    cd = draw_card(64, 770, 1016, 1434, 26, C_CARD_TERM, (255, 92, 168, 82), bar_h=54, bar_fill=C_CARD_TERM_BAR)
    cd.rounded_rectangle([92 * S, 783 * S, 214 * S, 811 * S], radius=9 * S, fill=(36, 38, 66, 255))
    cd.line([92 * S, 902 * S, 988 * S, 902 * S], fill=(255, 255, 255, 22), width=2 * S)

    # 4. Bottom Player Card
    cd = draw_card(64, 1458, 1016, 1602, 26, C_CARD_PLAYER, (157, 123, 255, 68))

    # Downsample 2x -> 1x agar super halus
    combined = Image.alpha_composite(base, cards).resize((W, H), Image.Resampling.LANCZOS)
    return combined


def draw_static_labels(img: Image.Image) -> Image.Image:
    """Menggambar teks statis beresolusi penuh pada base image."""
    d = ImageDraw.Draw(img)

    # Top pill text
    d.ellipse([92, 198, 106, 212], fill=C_PINK)
    d.text((120, 190), "PERFECT NIGHT", font=F_UI_BOLD, fill=C_WHITE)
    d.ellipse([322, 202, 328, 208], fill=C_MUTED)
    d.text((342, 192), "LE SSERAFIM", font=F_UI_SEMI, fill=C_MUTED)

    # VS Code tab & right info
    d.text((234, 284), "perfect_night.py", font=F_UI_SEMI, fill=C_WHITE)
    d.text((826, 286), "Python 3.13  |  UTF-8", font=F_UI_SMALL, fill=C_DIM)

    # Terminal tab bar
    d.text((106, 786), "TERMINAL", font=F_UI_SMALL, fill=C_CYAN)
    d.text((230, 786), "zsh", font=F_UI_SMALL, fill=C_MUTED)
    d.ellipse([274, 794, 279, 799], fill=C_DIM)
    d.text((290, 786), "~/music/lesserafim", font=F_UI_SMALL, fill=C_DIM)

    # Player static text
    d.text((198, 1482), "Perfect Night", font=F_UI_TITLE, fill=C_WHITE)
    d.text((198, 1516), "LE SSERAFIM", font=F_UI_SEMI, fill=C_MUTED)
    d.ellipse([328, 1527, 334, 1533], fill=C_DIM)
    d.text((346, 1516), "136 BPM", font=F_UI_SEMI, fill=C_CYAN)
    return img


# Kode Python yang ditampilkan di VS Code Editor (12 baris)
# Format tiap baris: list of (teks, warna)
def get_code_lines(clock_str: str) -> List[List[Tuple[str, Tuple[int, int, int]]]]:
    KW = (199, 146, 234)
    STR = (92, 225, 230)
    FN = (130, 170, 255)
    VAR = (255, 209, 102)
    CMT = (102, 106, 148)
    DEF = (226, 224, 248)
    CLK_COL = C_PINK if clock_str == "00:00" else (C_GOLD if clock_str == "11:59" else STR)

    return [
        [("# perfect_night.py - LE SSERAFIM (136 BPM)", CMT)],
        [("import ", KW), ("sys, time", DEF)],
        [],
        [("TRACK ", VAR), ("= ", DEF), ('"Perfect Night"', STR)],
        [("CLOCK ", VAR), ("= ", DEF), (f'"{clock_str}"', CLK_COL), ("   # -> 11:59 -> 00:00", CMT)],
        [],
        [("def ", KW), ("sing", FN), ("(lyrics):", DEF)],
        [("    ", DEF), ("for ", KW), ("line, wait, cps ", DEF), ("in ", KW), ("lyrics:", DEF)],
        [("        ", DEF), ("for ", KW), ("ch ", DEF), ("in ", KW), ("line:", DEF)],
        [("            sys.stdout.", DEF), ("write", FN), ("(ch); sys.stdout.", DEF), ("flush", FN), ("()", DEF)],
        [("            time.", DEF), ("sleep", FN), ("(1 / cps)", DEF)],
        [("        time.", DEF), ("sleep", FN), ("(wait)", DEF)],
    ]


def render_code_panel(clock_str: str, active_line_idx: int) -> Image.Image:
    """Pre-render konten editor VS Code (ukuran 920 x 400) agar sangat cepat saat frame loop."""
    pw, ph = 920, 405
    panel = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
    d = ImageDraw.Draw(panel)
    line_h = 32
    y0 = 8
    lines = get_code_lines(clock_str)

    for idx, tokens in enumerate(lines):
        ly = y0 + idx * line_h
        if idx == active_line_idx:
            d.rounded_rectangle([4, ly - 3, pw - 8, ly + line_h - 5], radius=6, fill=(255, 92, 168, 28))
            d.rectangle([4, ly - 1, 8, ly + line_h - 7], fill=C_PINK)

        # Line number
        num_col = C_PINK if idx == active_line_idx else C_DIM
        d.text((16, ly), f"{idx + 1:2d}", font=F_CODE, fill=num_col)

        # Code tokens
        cx = 64
        for text, col in tokens:
            d.text((cx, ly), text, font=F_CODE, fill=col)
            cx += int(d.textlength(text, font=F_CODE))
    return panel


def render_video(mode: str, fps: int, audio_path: Optional[str], out_path: Path) -> None:
    if mode == "chorus":
        start_offset = 34.00
        end_offset = 65.80
        subset = [item for item in LYRICS if 35.0 <= item[0] <= 62.0]
    elif mode == "full":
        start_offset = 0.00
        end_offset = 158.00
        subset = list(LYRICS)
    else:  # tiktok (Verse 1 -> Post-Chorus Midnight)
        start_offset = 13.05
        end_offset = 65.80
        subset = [item for item in LYRICS if 14.0 <= item[0] <= 62.0]

    total_dur = end_offset - start_offset
    total_frames = int(math.ceil(total_dur * fps))

    print(f"[1/3] Menyiapkan aset & layout ({mode}, {total_dur:.1f}s @ {fps}fps = {total_frames} frames)...")
    base = draw_static_labels(build_static_base())

    # Pre-wrap seluruh lirik & hitung tingginya agar animasi scroll mulus
    max_lyric_w = 800
    line_h_active = 48
    line_h_past = 38
    gap_active = 26
    gap_past = 18

    prepared = []
    for ts, text, type_dur, accent in subset:
        wrapped_active = wrap_lyric(text, F_LYRIC_ACTIVE, max_lyric_w)
        wrapped_past = wrap_lyric(text, F_LYRIC_PAST, max_lyric_w)
        tokens = tokenize_lyric(text, C_WHITE)
        prepared.append({
            "ts": ts,
            "text": text,
            "type_dur": type_dur,
            "accent": accent,
            "wrapped_active": wrapped_active,
            "wrapped_past": wrapped_past,
            "tokens": tokens,
            "h_active": len(wrapped_active) * line_h_active + gap_active,
            "h_past": len(wrapped_past) * line_h_past + gap_past,
        })

    # Cache 3 state clock x 3 active code line -> 9 panel saja!
    code_cache: Dict[Tuple[str, int], Image.Image] = {}
    for clk in ("23:58", "11:59", "00:00"):
        for act_ln in (4, 9, 11):  # baris CLOCK, sys.stdout.write, time.sleep
            code_cache[(clk, act_ln)] = render_code_panel(clk, act_ln)

    # Siapkan FFmpeg command
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg",
        "-y",
        "-f", "rawvideo",
        "-vcodec", "rawvideo",
        "-pix_fmt", "rgb24",
        "-s", f"{W}x{H}",
        "-r", str(fps),
        "-i", "-",
    ]

    if audio_path:
        cmd.extend([
            "-ss", f"{start_offset:.3f}",
            "-t", f"{total_dur:.3f}",
            "-i", str(audio_path),
            "-map", "0:v:0",
            "-map", "1:a:0",
            "-c:a", "aac",
            "-b:a", "192k",
        ])
    else:
        # Silent AAC stream supaya kompatibel penuh dengan TikTok / CapCut / mobile player
        cmd.extend([
            "-f", "lavfi",
            "-i", "anullsrc=channel_layout=stereo:sample_rate=44100",
            "-map", "0:v:0",
            "-map", "1:a:0",
            "-c:a", "aac",
            "-b:a", "128k",
            "-shortest",
        ])

    cmd.extend([
        "-c:v", "libx264",
        "-preset", "medium",
        "-crf", "17",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(out_path),
    ])

    print(f"[2/3] Merender {total_frames} frame ke {out_path.name}...")
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

    cmd_str = "python perfect_night.py"
    lyric_top_y = 918
    lyric_bot_y = 1410
    anchor_y = 1235  # posisi baseline lirik aktif

    # Reusable RGBA glow canvas kecil untuk teks aktif (lebih cepat daripada full-screen)
    glow_w, glow_h = 920, 180

    for fi in range(total_frames):
        vid_t = fi / fps
        song_t = start_offset + vid_t

        # 136 BPM beat phase & kick envelope
        beat_pos = song_t / BEAT_SEC
        beat_phase = beat_pos % 1.0
        beat_kick = (1.0 - beat_phase) ** 2.6

        frame = base.copy()
        draw = ImageDraw.Draw(frame)

        # --- Top Clock Pill ---
        clock_label, clock_col, short_clk = get_clock_state(song_t)
        clk_tw = int(draw.textlength(clock_label, font=F_CLOCK))
        pill_x2 = 988
        pill_x1 = pill_x2 - clk_tw - 36
        pill_bg = (
            clock_col[0] // 5,
            clock_col[1] // 5,
            clock_col[2] // 5,
            235,
        )
        draw.rounded_rectangle([pill_x1, 183, pill_x2, 227], radius=14, fill=pill_bg, outline=(*clock_col, 190), width=2)
        draw.text((pill_x1 + 18, 193), clock_label, font=F_CLOCK, fill=clock_col)

        # --- Cari lirik aktif ---
        active_idx = -1
        for i, item in enumerate(prepared):
            if song_t >= item["ts"]:
                active_idx = i
            else:
                break

        # --- Tentukan baris kode aktif di VS Code ---
        if active_idx == -1:
            active_code_line = 4
        else:
            cur_item = prepared[active_idx]
            elapsed_in_line = song_t - cur_item["ts"]
            if elapsed_in_line <= cur_item["type_dur"] + 0.15:
                active_code_line = 9  # sys.stdout.write
            else:
                active_code_line = 11  # time.sleep(wait)

        code_panel = code_cache[(short_clk, active_code_line)]
        frame.alpha_composite(code_panel, dest=(80, 332))

        # --- Terminal Status Badge (kanan header terminal) ---
        sec_label, sec_col = get_section_label(song_t)
        dot_alpha = int(160 + 95 * beat_kick)
        stat_tw = int(draw.textlength(sec_label, font=F_UI_SMALL))
        draw.ellipse([968 - stat_tw - 22, 790, 968 - stat_tw - 10, 802], fill=(*sec_col, dot_alpha))
        draw.text((968 - stat_tw, 785), sec_label, font=F_UI_SMALL, fill=sec_col)

        # --- Command prompt line ---
        cmd_prog = clamp(vid_t / 0.80, 0.0, 1.0)
        cmd_chars = int(round(cmd_prog * len(cmd_str)))
        px = 96
        py = 856
        draw.text((px, py), "razan@dev", font=F_TERM_CMD_BOLD, fill=C_CYAN)
        px += int(draw.textlength("razan@dev", font=F_TERM_CMD_BOLD))
        draw.text((px, py), ":", font=F_TERM_CMD, fill=C_DIM)
        px += int(draw.textlength(":", font=F_TERM_CMD))
        draw.text((px, py), "~/music", font=F_TERM_CMD, fill=C_PURPLE)
        px += int(draw.textlength("~/music", font=F_TERM_CMD))
        draw.text((px, py), " $ ", font=F_TERM_CMD_BOLD, fill=C_PINK)
        px += int(draw.textlength(" $ ", font=F_TERM_CMD_BOLD))
        typed_cmd = cmd_str[:cmd_chars]
        draw.text((px, py), typed_cmd, font=F_TERM_CMD, fill=C_WHITE)
        if cmd_prog < 1.0:
            cx_cmd = px + int(draw.textlength(typed_cmd, font=F_TERM_CMD)) + 2
            draw.rectangle([cx_cmd, py + 2, cx_cmd + 13, py + 26], fill=C_PINK)

        # --- Terminal Lyrics Viewport (di-render ke layer terpisah agar clean clip) ---
        term_vp = Image.new("RGBA", (W, lyric_bot_y - lyric_top_y), (0, 0, 0, 0))
        td = ImageDraw.Draw(term_vp)

        if active_idx == -1:
            # Countdown / menunggu lirik pertama masuk
            wait_dots = "." * (int(vid_t * 4) % 4)
            td.text((96, 120), f"> syncing beat (136 BPM){wait_dots}", font=F_LYRIC_PAST, fill=C_MUTED)
        else:
            cur_item = prepared[active_idx]
            trans_prog = ease_out_cubic((song_t - cur_item["ts"]) / 0.28)
            # Hitung offset geser halus dari baris sebelumnya ke posisi saat ini
            prev_h = prepared[active_idx - 1]["h_past"] if active_idx > 0 else 0
            slide_y = (1.0 - trans_prog) * prev_h

            # Posisi Y lokal di dalam term_vp
            cur_local_y = (anchor_y - lyric_top_y) - (len(cur_item["wrapped_active"]) - 1) * 18

            # 1) Gambar baris-baris sebelumnya ke atas
            y_cursor = cur_local_y + slide_y
            for i in range(active_idx - 1, max(-1, active_idx - 6), -1):
                p_item = prepared[i]
                y_cursor -= p_item["h_past"]
                if y_cursor + p_item["h_past"] < -10:
                    break
                age = active_idx - i
                fade = clamp(1.0 - (age - 1) * 0.27, 0.20, 0.78)
                past_col = lerp_color(C_DIM, (195, 192, 232), fade)
                prefix_col = lerp_color(C_DIM, C_PURPLE, fade)
                td.text((94, int(y_cursor)), ">", font=F_LYRIC_PAST, fill=prefix_col)
                for sl_idx, (_, sub_txt) in enumerate(p_item["wrapped_past"]):
                    td.text((130, int(y_cursor) + sl_idx * line_h_past), sub_txt, font=F_LYRIC_PAST, fill=past_col)

            # 2) Gambar baris aktif dengan karakter per-ketik + neon glow
            type_prog = clamp((song_t - cur_item["ts"]) / cur_item["type_dur"], 0.0, 1.0)
            total_chars = len(cur_item["text"])
            shown_chars = max(1, int(round(type_prog * total_chars)))

            # Timestamp tag tipis di atas baris aktif
            mm_t, ss_t = divmod(cur_item["ts"], 60.0)
            tag_str = f"[{int(mm_t):02d}:{ss_t:04.1f}]"
            td.text((130, int(cur_local_y) - 28), tag_str, font=F_LYRIC_TAG, fill=(*cur_item["accent"], 180))

            # Glowing layer untuk baris aktif
            glow_box = Image.new("RGBA", (glow_w, glow_h), (0, 0, 0, 0))
            gb_d = ImageDraw.Draw(glow_box)
            gb_d.text((34, 16), ">", font=F_LYRIC_ACTIVE, fill=(*C_PINK, 180))

            # Hitung posisi kursor & gambar karakter aktif per segmen warna
            cursor_x = 130
            cursor_y = int(cur_local_y)

            # Siapkan mapping warna tiap karakter dari tokens
            char_colors: List[Tuple[int, int, int]] = []
            for seg_txt, seg_col in cur_item["tokens"]:
                char_colors.extend([seg_col] * len(seg_txt))

            for sl_idx, (line_start_idx, sub_txt) in enumerate(cur_item["wrapped_active"]):
                line_end_idx = line_start_idx + len(sub_txt)
                if shown_chars <= line_start_idx:
                    break
                vis_len = min(len(sub_txt), shown_chars - line_start_idx)
                vis_txt = sub_txt[:vis_len]

                draw_x = 130
                draw_y = int(cur_local_y) + sl_idx * line_h_active
                # Gambar karakter berkelompok warna agar spacing persis Consolas
                run_start = 0
                while run_start < len(vis_txt):
                    c_col = char_colors[line_start_idx + run_start]
                    run_end = run_start + 1
                    while run_end < len(vis_txt) and char_colors[line_start_idx + run_end] == c_col:
                        run_end += 1
                    chunk = vis_txt[run_start:run_end]
                    gb_d.text((draw_x - 60, 16 + sl_idx * line_h_active), chunk, font=F_LYRIC_ACTIVE, fill=(*cur_item["accent"], 155))
                    draw_x += int(td.textlength(chunk, font=F_LYRIC_ACTIVE))
                    run_start = run_end

                cursor_x = draw_x
                cursor_y = draw_y

            # Blur glow lalu composite di belakang teks tajam
            glow_box = glow_box.filter(ImageFilter.GaussianBlur(radius=9))
            term_vp.alpha_composite(glow_box, dest=(60, int(cur_local_y) - 16))

            # Gambar teks aktif tajam di depan glow
            td.text((94, int(cur_local_y)), ">", font=F_LYRIC_ACTIVE, fill=C_PINK)
            for sl_idx, (line_start_idx, sub_txt) in enumerate(cur_item["wrapped_active"]):
                if shown_chars <= line_start_idx:
                    break
                vis_len = min(len(sub_txt), shown_chars - line_start_idx)
                vis_txt = sub_txt[:vis_len]
                draw_x = 130
                draw_y = int(cur_local_y) + sl_idx * line_h_active
                run_start = 0
                while run_start < len(vis_txt):
                    c_col = char_colors[line_start_idx + run_start]
                    run_end = run_start + 1
                    while run_end < len(vis_txt) and char_colors[line_start_idx + run_end] == c_col:
                        run_end += 1
                    chunk = vis_txt[run_start:run_end]
                    td.text((draw_x, draw_y), chunk, font=F_LYRIC_ACTIVE, fill=c_col)
                    draw_x += int(td.textlength(chunk, font=F_LYRIC_ACTIVE))
                    run_start = run_end

            # Blinking neon block cursor
            blink_on = type_prog < 1.0 or (int(vid_t * 3.2) % 2 == 0)
            if blink_on:
                cur_col = cur_item["accent"]
                td.rounded_rectangle([cursor_x + 4, cursor_y + 4, cursor_x + 22, cursor_y + 38], radius=4, fill=(*cur_col, 235))

        frame.alpha_composite(term_vp, dest=(0, lyric_top_y))

        # --- Bottom Player & 136 BPM Equalizer ---
        # Pulsing album badge
        pulse_px = int(round(beat_kick * 3))
        ax1, ay1 = 94 - pulse_px, 1488 - pulse_px
        ax2, ay2 = 174 + pulse_px, 1568 + pulse_px
        badge_col = C_PINK if (61.0 <= song_t < 65.8 or song_t >= 152.4) else C_PURPLE
        draw.rounded_rectangle([ax1, ay1, ax2, ay2], radius=18, fill=(*badge_col, 230), outline=(255, 255, 255, 90), width=2)
        draw_music_note(draw, (ax1 + ax2) // 2, (ay1 + ay2) // 2 + 2, size=24, color=C_WHITE)

        # 24-bar Equalizer (mengikuti beat 136 BPM)
        num_bars = 24
        eq_x0 = 540
        eq_base_y = 1546
        bar_w = 10
        bar_gap = 8
        for bi in range(num_bars):
            norm = bi / (num_bars - 1)
            wave = (
                0.45 * math.sin(song_t * 7.5 + bi * 0.55)
                + 0.35 * math.cos(song_t * 11.2 - bi * 0.38)
                + 0.20 * math.sin(song_t * 17.0 + bi * 1.1)
            )
            env = 0.28 + 0.50 * beat_kick * (1.0 - 0.45 * abs(norm - 0.5)) + 0.22 * (wave * 0.5 + 0.5)
            bh_px = int(clamp(env, 0.14, 1.0) * 58)
            bx1 = eq_x0 + bi * (bar_w + bar_gap)
            bx2 = bx1 + bar_w
            by1 = eq_base_y - bh_px
            bar_col = lerp_color(C_PURPLE, C_PINK, norm * 1.2) if norm < 0.6 else lerp_color(C_PINK, C_CYAN, (norm - 0.6) / 0.4)
            draw.rounded_rectangle([bx1, by1, bx2, eq_base_y], radius=5, fill=(*bar_col, 235))

        # Progress bar & timestamp
        prog = clamp(vid_t / total_dur, 0.0, 1.0)
        pb_x1, pb_x2, pb_y = 198, 868, 1564
        draw.rounded_rectangle([pb_x1, pb_y, pb_x2, pb_y + 7], radius=4, fill=(40, 39, 68, 255))
        fill_x2 = max(pb_x1 + 8, int(pb_x1 + (pb_x2 - pb_x1) * prog))
        fill_col = lerp_color(C_PURPLE, C_PINK, prog)
        draw.rounded_rectangle([pb_x1, pb_y, fill_x2, pb_y + 7], radius=4, fill=fill_col)
        draw.ellipse([fill_x2 - 6, pb_y - 3, fill_x2 + 6, pb_y + 10], fill=C_WHITE)

        cur_mm, cur_ss = divmod(int(song_t), 60)
        end_mm, end_ss = divmod(int(end_offset), 60)
        time_label = f"{cur_mm}:{cur_ss:02d} / {end_mm}:{end_ss:02d}"
        draw.text((884, 1556), time_label, font=F_UI_SMALL, fill=C_MUTED)

        # Tulis RGB bytes langsung ke FFmpeg
        rgb_bytes = frame.convert("RGB").tobytes()
        assert proc.stdin is not None
        proc.stdin.write(rgb_bytes)

        if fi % (fps * 10) == 0 and fi > 0:
            print(f"  ... {fi}/{total_frames} frames ({int(100 * fi / total_frames)}%)")

    assert proc.stdin is not None
    proc.stdin.close()
    stderr_out = proc.stderr.read().decode("utf-8", errors="replace") if proc.stderr else ""
    ret = proc.wait()
    if ret != 0:
        raise RuntimeError(f"FFmpeg gagal (exit {ret}):\n{stderr_out}")

    print(f"[3/3] Selesai! Video tersimpan di: {out_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Render TikTok coding lyric video - Perfect Night (LE SSERAFIM)")
    parser.add_argument("--mode", choices=["tiktok", "chorus", "full"], default="tiktok")
    parser.add_argument("--fps", type=int, default=60)
    parser.add_argument("--audio", type=str, default=None, help="Path file MP3/WAV opsional untuk digabung")
    parser.add_argument("--out", type=str, default=None, help="Path file output MP4")
    args = parser.parse_args()

    out_dir = Path(__file__).resolve().parent / "output"
    default_name = f"perfect_night_{args.mode}.mp4"
    out_path = Path(args.out) if args.out else (out_dir / default_name)

    render_video(mode=args.mode, fps=args.fps, audio_path=args.audio, out_path=out_path)


if __name__ == "__main__":
    main()
