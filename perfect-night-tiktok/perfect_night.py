#!/usr/bin/env python3
"""
LE SSERAFIM - Perfect Night | TikTok Terminal Lyrics Script
Jalankan langsung di terminal VS Code atau gunakan render_video.py untuk membuat .mp4 TikTok.

Penggunaan:
  python perfect_night.py                  # Default: Verse 1 -> Midnight (~52s)
  python perfect_night.py --mode chorus    # Chorus -> Midnight (~31s)
  python perfect_night.py --mode full      # Full song (00:00 -> 02:39)
"""

import argparse
import os
import sys
import time

# Aktifkan warna ANSI di terminal Windows
if os.name == "nt":
    os.system("")

# Warna ANSI Neon (LE SSERAFIM Perfect Night palette)
RESET = "\033[0m"
BOLD = "\033[1m"
DIM = "\033[2m"
PINK = "\033[95m"
CYAN = "\033[96m"
WHITE = "\033[97m"
GOLD = "\033[93m"
PURPLE = "\033[38;5;141m"
GRAY = "\033[38;5;244m"

# Format: (timestamp_detik, teks_lirik, durasi_ketik_detik, aksen_warna)
# Disinkronkan ke audio resmi "Perfect Night - LE SSERAFIM" (136 BPM, 2:39)
LYRICS = [
    # Verse 1
    (14.30, "Me and my girlies", 0.85, PINK),
    (15.40, "We gon' party 'til it's early", 1.25, WHITE),
    (17.20, "Got me feelin' otherworldly tonight", 2.10, CYAN),
    (20.90, "Caught in some traffic", 1.00, WHITE),
    (22.40, "But the radio is blastin'", 1.25, WHITE),
    (24.20, "Drop a red light and we'll sing it goodbye", 2.25, PINK),
    # Pre-Chorus 1
    (28.10, "Ooh, ooh-ooh-ooh", 1.70, PURPLE),
    (31.50, "By the mornin', feel like magic", 2.00, CYAN),
    # Chorus 1
    (35.10, "I got all I need", 0.95, WHITE),
    (36.50, "You know nothing else can beat", 1.35, WHITE),
    (38.30, "The way that I feel when I'm dancin' with my girls", 2.45, PINK),
    (42.00, "Perfect energy", 0.95, CYAN),
    (43.40, "Yeah, we flawless, yeah, we free", 1.40, WHITE),
    (45.30, "There's no better feelin' in the whole wide world", 2.45, PINK),
    # Post-Chorus 1
    (49.00, "Tonight", 0.75, CYAN),
    (50.70, "I don't care what's wrong or right", 2.00, WHITE),
    (54.30, "Don't start blowin' up my line", 2.00, WHITE),
    (57.70, "I'd care at 11:59", 1.90, GOLD),
    (61.00, "But nothing counts after midnight", 2.30, PINK),
    # Verse 2
    (64.50, "Come and take a ride with me", 1.35, WHITE),
    (66.40, "I got a credit card and some good company", 2.20, CYAN),
    (69.80, "So come through, make the fit real good", 1.95, WHITE),
    (72.50, "Why you still stuck on loading? Waitin' on you, babe", 2.75, PINK),
    # Pre-Chorus 2
    (77.50, "Ooh, ooh-ooh-ooh", 1.70, PURPLE),
    (80.80, "Night to mornin', live slow motion", 2.10, CYAN),
    # Chorus 2
    (84.60, "I got all I need", 0.95, WHITE),
    (85.90, "You know nothing else can beat", 1.35, WHITE),
    (87.70, "The way that I feel when I'm dancin' with my girls", 2.45, PINK),
    (91.50, "Perfect energy", 0.95, CYAN),
    (92.90, "Yeah, we flawless, yeah, we free", 1.40, WHITE),
    (94.70, "There's no better feelin' in the whole wide world", 2.45, PINK),
    # Post-Chorus 2
    (98.60, "Tonight", 0.75, CYAN),
    (99.90, "I don't care what's wrong or right", 2.00, WHITE),
    (103.40, "Don't start blowin' up my line", 2.00, WHITE),
    (107.00, "I'd care at 11:59", 1.90, GOLD),
    (110.30, "But nothin' counts after midnight", 2.30, PINK),
    # Bridge / Outro
    (113.70, "Oh, oh, oh", 1.60, PURPLE),
    (120.00, "Ooh, ooh-ooh-ooh", 1.70, PURPLE),
    (123.10, "By the mornin', feel like magic", 2.00, CYAN),
    (127.00, "I got all I need", 0.95, WHITE),
    (128.30, "You know nothing else can beat", 1.35, WHITE),
    (130.00, "The way that I feel when I'm dancin' with my girls (Yeah)", 2.55, PINK),
    (134.00, "Perfect energy (Uh-huh)", 1.15, CYAN),
    (135.40, "Yeah, we flawless, yeah, we free", 1.40, WHITE),
    (137.10, "There's no better feelin' in the whole wide world", 2.45, PINK),
    (140.90, "Tonight", 0.75, CYAN),
    (141.90, "I don't care what's wrong or right", 2.00, WHITE),
    (145.50, "Don't start blowin' up my line", 2.00, WHITE),
    (149.00, "I'd care at 11:59", 1.90, GOLD),
    (152.40, "But nothin' counts after midnight", 2.30, PINK),
]


def get_clock_label(ts: float) -> str:
    if ts >= 152.4 or (61.0 <= ts < 64.5) or (110.3 <= ts < 113.7):
        return f"{PINK}{BOLD}00:00 AFTER MIDNIGHT{RESET}"
    if ts >= 149.0 or (57.7 <= ts < 61.0) or (107.0 <= ts < 110.3):
        return f"{GOLD}{BOLD}11:59 PM{RESET}"
    return f"{PURPLE}23:58{RESET}"


def type_line(text: str, duration: float, color: str) -> None:
    if not text:
        return
    char_delay = duration / max(len(text), 1)
    sys.stdout.write(f"  {PINK}›{RESET} {color}{BOLD}")
    sys.stdout.flush()
    for ch in text:
        sys.stdout.write(ch)
        sys.stdout.flush()
        time.sleep(char_delay)
    sys.stdout.write(f"{RESET}\n")
    sys.stdout.flush()


def run_lyrics(mode: str = "tiktok", fast: bool = False) -> None:
    if mode == "chorus":
        start_offset = 34.10
        end_offset = 65.50
        subset = [item for item in LYRICS if 35.0 <= item[0] <= 62.0]
    elif mode == "full":
        start_offset = 0.0
        end_offset = 158.0
        subset = LYRICS
    else:  # tiktok (Verse 1 -> Midnight)
        start_offset = 13.10
        end_offset = 65.50
        subset = [item for item in LYRICS if 14.0 <= item[0] <= 62.0]

    speed_mult = 0.15 if fast else 1.0

    print()
    print(f"  {PURPLE}{BOLD}♪ LE SSERAFIM — Perfect Night{RESET}  {GRAY}(136 BPM){RESET}")
    print(f"  {DIM}{'─' * 48}{RESET}")
    print()

    t0 = time.perf_counter()
    for ts, line, type_dur, color in subset:
        target = (ts - start_offset) * speed_mult
        while True:
            now = time.perf_counter() - t0
            rem = target - now
            if rem <= 0:
                break
            time.sleep(min(rem, 0.02))

        clock = get_clock_label(ts)
        mm, ss = divmod(int(ts), 60)
        sys.stdout.write(f"  {GRAY}[{mm:02d}:{ss:02d}]{RESET} {clock}\n")
        type_line(line, type_dur * speed_mult, color)

    rem_end = (end_offset - start_offset) * speed_mult - (time.perf_counter() - t0)
    if rem_end > 0 and not fast:
        time.sleep(rem_end)

    print(f"\n  {CYAN}✨ Nothing counts after midnight.{RESET}\n")


def main() -> None:
    parser = argparse.ArgumentParser(description="LE SSERAFIM - Perfect Night Terminal Lyrics")
    parser.add_argument(
        "--mode",
        choices=["tiktok", "chorus", "full"],
        default="tiktok",
        help="Bagian lagu yang diputar (default: tiktok)",
    )
    parser.add_argument(
        "--fast",
        action="store_true",
        help="Preview cepat (7x lebih cepat) untuk testing",
    )
    args = parser.parse_args()
    try:
        run_lyrics(mode=args.mode, fast=args.fast)
    except KeyboardInterrupt:
        print(f"\n{RESET}  Stopped.")


if __name__ == "__main__":
    main()
