"""Where it goes lists every park, range and wilderness area a record names: linked when the
place has a page, plain text when it has none; no measured km shown; no source label that
calls a magazine article or an author's page an official website.

Fixtures from the real records and places.toml only."""
import html
import os
import re
import sys
import unittest

WEB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(WEB)
sys.path.insert(0, WEB)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from olt import home, places, records, site, trail  # noqa: E402
from test_place_page import rec as fixture_rec  # noqa: E402

S = site.Site("Long Hikes", "T", repo_url="https://github.com/o/r")


def where_row(body):
    """The places row of Where it goes (its dd), or "" when the section has none."""
    m = re.search(r'<dt>Parks, ranges and wilderness areas</dt><dd>(.*?)</dd>', body, re.S)
    return m.group(1) if m else ""


class WhereItGoesPlaces(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.registry = places.load(ROOT)
        cls.all = records.load_records(ROOT)
        cls.infos = places.collect(cls.all, cls.registry)

    def test_unlinked_place_is_named_as_plain_text(self):
        big = records.load_record(ROOT, "big-bend-100")
        body = trail.render(big, S, self.all, place_infos=self.infos)[2]
        row = where_row(body)
        self.assertEqual(row, "Big Bend National Park")
        self.assertNotIn('href="/parks/big-bend-national-park/"', row)

    def test_every_recorded_place_is_in_the_row_once(self):
        for r in self.all:
            if not r.get("place"):
                continue
            row = where_row(trail.geography_section(r, self.infos))
            for p in r["place"]:
                name = self.registry[(p["kind"], p["slug"])]["name"]
                names = html.unescape(re.sub(r"<[^>]+>", "", row)).split(", ")
                self.assertEqual(names.count(name), 1, f"{r['id']}: {name} is not once in Where it goes")

    def test_linked_place_keeps_its_link_and_km_is_never_shown(self):
        recs = [fixture_rec(i, f"Yosemite Fixture {i}", [("park", "yosemite")], km=80, regs=("CA",))
                for i in (1, 2, 3)]
        r = recs[0]
        infos = places.collect(recs, {(e["kind"], e["slug"]): e for e in [
            {"kind": "park", "slug": "yosemite", "name": "Yosemite National Park", "where": ["CA"],
             "source": "nps", "source_id": "YOSE", "source_version": "2026-11-20",
             "box": [-119.9, 37.5, -119.2, 38.2]}]})
        row = where_row(trail.render(r, S, recs, place_infos=infos)[2])
        self.assertIn('href="/parks/yosemite/">Yosemite National Park</a>', row)
        self.assertNotIn("80 km", row)

    def test_nonofficial_source_is_not_labelled_official_or_as_the_author_site(self):
        big = records.load_record(ROOT, "big-bend-100")
        label = trail.official_link(big)[1]
        self.assertNotIn("Harkey", label)
        self.assertNotIn("website", label)
        self.assertNotIn("Official", label)
        self.assertNotIn("official site", home.gpx_cell(big))
        body = trail.render(big, S, self.all, place_infos=self.infos)[2]
        self.assertNotIn("Harkey and Anna Claire Eddington website", body)


if __name__ == "__main__":
    unittest.main()
