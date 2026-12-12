"""Shared trail artwork for list rows and trail detail headers.

Three database-driven presentations, in order:
1. Real emblem (when the record has a shield file), using the generated PNG thumbnail.
2. Small warm rectangular woodcut landscape SVG (from recorded [hike].terrain),
   pointing to a shared external asset under /assets/landscapes/.
3. Distance typography (when neither emblem nor recorded terrain exists).
"""
from . import common, hike, words
from .markup import Markup, esc

LANDSCAPE_W = 180
LANDSCAPE_H = 120
LANDSCAPE_DIR = "/assets/landscapes"


def id_hash(tid):
    """Deterministic hash matching the reference atlas.js art() helper."""
    h = 0
    for ch in tid:
        h = (h * 31 + ord(ch)) % 997
    return h


def terrain_key(terrain):
    """Canonical woodcut landscape key for a trail's recorded terrain tags."""
    t = set(terrain)
    rock = "desert" in t or "canyon" in t
    snow = "alpine" in t or "tundra" in t
    water = "coast" in t or "lakes" in t
    forest = "forest" in t
    plain = "farmland" in t or "prairie" in t
    if rock:
        return "rock-water" if water else "rock"
    if snow:
        if water and forest:
            return "snow-water-forest"
        if water:
            return "snow-water"
        if forest:
            return "snow-forest"
        return "snow"
    if water:
        return "water-forest" if forest else "water"
    if forest:
        return "forest"
    if plain:
        return "plain"
    return "hills"


def landscape_src(tid, terrain):
    """Shared external landscape SVG URL for a trail's id and recorded terrain."""
    key = terrain_key(terrain)
    variant = id_hash(tid) % 2
    return f"{LANDSCAPE_DIR}/{key}-{variant}.svg"


def artwork(rec, detail=False, *, eager=None):
    """Return safe HTML (Markup) for a trail's artwork in a row or detail header.

    detail=False: list row (list-size emblem, shared landscape SVG, or distance typography).
    detail=True: detail header (linked 256 px emblem, shared landscape SVG, or empty Markup
    when neither emblem nor terrain exists).
    """
    if eager is None:
        eager = bool(detail)
    url = common.shield_url(rec)
    if url:
        if detail:
            img = common.logo_img(rec, f"{rec['name']} logo", eager=True, listed=False)
            return Markup(f'<div class="plate plate--lg art art--emblem"><a href="{esc(url)}">{img}</a></div>')
        img = common.logo_img(rec, "", eager=eager, listed=True)
        return Markup(f'<div class="plate art art--emblem">{img}</div>')
    terr = hike.terrain(rec)
    if terr:
        src = landscape_src(rec["id"], terr)
        loading = "" if eager else ' loading="lazy"'
        cls = "plate plate--lg art art--landscape" if detail else "plate art art--landscape"
        return Markup(
            f'<div class="{cls}" aria-hidden="true">'
            f'<img src="{esc(src)}" alt="" width="{LANDSCAPE_W}" height="{LANDSCAPE_H}"{loading} decoding="async">'
            f'</div>'
        )
    if detail:
        return Markup("")
    mi = rec.get("derived", {}).get("length_mi")
    if mi is None:
        mi = round(words.km_to_mi(rec["length_km"]))
    km = rec["length_km"]
    return Markup(
        f'<div class="plate art art--milestone" aria-hidden="true">'
        f'<span class="len__mi">{esc(words.fmt_int(mi))}<i>mi</i></span>'
        f'<span class="len__km">{esc(words.fmt_int(km))}<i>km</i></span>'
        f'</div>'
    )
