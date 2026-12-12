#!/usr/bin/env python3
"""Generate shared external woodcut landscape SVG assets in web/assets/landscapes/.

Derived directly from the woodcut landscape renderer in Long-Hikes-Guide /
Long-Hikes-Emblems so list rows and detail pages share cached external SVG files
instead of repeating inline SVG markup per trail.

    python3 web/tools/make_landscapes.py
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.dirname(HERE)
sys.path.insert(0, WEB)

from olt import art  # noqa: E402

OUT_DIR = os.path.join(WEB, "assets", "landscapes")

ROCK_BACKDROP = (
    '<path fill="#d87e46" d="M0 61L18 56 21 31 28 30 32 10 49 10 54 37 67 40 71 59 101 64 104 37 '
    '126 37 131 18 149 18 152 40 164 41 168 63 180 54V120H0Z"/>'
    '<path fill="#ab4932" d="M0 24H18L23 56 47 62 51 73 84 80 118 73 123 52H137L146 27H180V120H0Z"/>'
    '<path fill="#f7b165" d="M39 10L49 10 54 37 67 40 71 59 59 52 56 43 45 40ZM124 46L131 18 138 18 136 52Z"/>'
)
SNOW_BACKDROP = (
    '<path fill="#77999b" d="M0 70L33 41 48 47 78 14 92 29 101 23 134 57 157 35 180 53V120H0Z"/>'
    '<path fill="#fff7dc" d="M32 56L78 14 92 29 101 23 128 51 102 32 108 44 84 28 92 47 76 27 65 53 68 33Z"/>'
    '<path fill="#416c70" d="M0 55L34 71 45 61 58 67 78 38 69 65 112 52 145 73 180 56V120H0Z"/>'
)
HILLS_BACKDROP = (
    '<path fill="#a6aa81" d="M0 57Q33 32 76 62T180 42V120H0Z"/>'
    '<path fill="#6b9078" d="M0 44Q55 83 87 63T180 65V120H0Z"/>'
)
WATER_LAYER = (
    '<path fill="#6da6a5" d="M0 72H180V120H0Z"/>'
    '<path stroke="#ffedbd" stroke-width="2" d="M40 79H105M77 85H142M58 92H83M90 99H120"/>'
)

SKY_COLORS = {
    "rock": "#ffdda1",
    "snow": "#c4dcd9",
    "water": "#f8cb99",
    "forest": "#f9e0ae",
    "plain": "#eddfad",
    "hills": "#f5d5ab",
}

SPECS = (
    # (key, sky_kind, backdrop_kind, water, forest)
    ("rock", "rock", "rock", False, False),
    ("rock-water", "rock", "rock", True, False),
    ("snow", "snow", "snow", False, False),
    ("snow-forest", "snow", "snow", False, True),
    ("snow-water", "snow", "snow", True, False),
    ("snow-water-forest", "snow", "snow", True, True),
    ("water", "water", "hills", True, False),
    ("water-forest", "water", "hills", True, True),
    ("forest", "forest", "hills", False, True),
    ("plain", "plain", "hills", False, False),
    ("hills", "hills", "hills", False, False),
)

# Two deterministic seeds per terrain combination: even (unflipped) and odd (flipped).
VARIANT_SEEDS = (4, 17)


def render_svg(sky_kind, backdrop_kind, water, forest, seed):
    rock = backdrop_kind == "rock"
    sky = SKY_COLORS[sky_kind]
    backdrop = ROCK_BACKDROP if rock else SNOW_BACKDROP if backdrop_kind == "snow" else HILLS_BACKDROP
    lake = WATER_LAYER if water else ""
    fg = "#77382c" if rock else "#214d45"
    trees = ""
    if forest and not rock:
        parts = []
        for j in range(32):
            x = j * 6
            h = 10 + (j * 13 + seed) % 29
            y = 87 + round(12 * math.sin(x * 0.04))
            parts.append(f'<path transform="translate({x} {y}) scale({h / 30:.4f})" d="M0 -30L-6 -12H-3L-9 1H9L3 -12H6Z"/>')
        trees = "".join(parts)
    sun_cx = (80 + seed % 17) if rock else (111 + seed % 37)
    sun_fill = "#fff1b2" if rock else "#ef9055"
    flip = ' transform="translate(180 0) scale(-1 1)"' if seed % 2 else ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{art.LANDSCAPE_W}" height="{art.LANDSCAPE_H}" '
        f'viewBox="0 0 {art.LANDSCAPE_W} {art.LANDSCAPE_H}" preserveAspectRatio="xMidYMid slice">'
        f'<g{flip}><rect width="180" height="120" fill="{sky}"/>'
        f'<circle cx="{sun_cx}" cy="31" r="18" fill="{sun_fill}"/>'
        f'{backdrop}{lake}<g fill="{fg}">{trees}'
        f'<path d="M0 72Q47 106 99 99L134 90 180 77V120H0Z"/></g>'
        f'<path fill="#f6cc8a" d="M28 120Q55 107 91 109T103 98Q138 108 94 112T62 120Z"/></g></svg>\n'
    )


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    expected = set()
    total_bytes = 0
    for key, sky_kind, backdrop_kind, water, forest in SPECS:
        for variant, seed in enumerate(VARIANT_SEEDS):
            name = f"{key}-{variant}.svg"
            expected.add(name)
            path = os.path.join(OUT_DIR, name)
            svg = render_svg(sky_kind, backdrop_kind, water, forest, seed)
            with open(path, "w", encoding="utf-8", newline="") as f:
                f.write(svg)
            total_bytes += os.path.getsize(path)
    for name in sorted(os.listdir(OUT_DIR)):
        if name not in expected:
            os.remove(os.path.join(OUT_DIR, name))
    print(f"wrote {len(expected)} landscape assets ({total_bytes} bytes) in {os.path.relpath(OUT_DIR, WEB)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
