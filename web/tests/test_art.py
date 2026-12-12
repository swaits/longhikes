"""Tests for shared artwork (olt/art.py), approved result rows, and row density controls."""
import os
import re
import sys
import unittest

WEB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(WEB)
sys.path.insert(0, WEB)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from olt import art, common, hike, home, records  # noqa: E402
from olt.markup import Markup  # noqa: E402
from test_hike import fake  # noqa: E402


class ArtworkCountsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.records = records.load_records(ROOT)

    def test_every_trail_in_database_gets_exact_category(self):
        self.assertEqual(len(self.records), 240)
        emblems = landscapes = milestones = 0
        for rec in self.records:
            row_art = art.artwork(rec, detail=False)
            detail_art = art.artwork(rec, detail=True)
            self.assertIsInstance(row_art, Markup)
            self.assertIsInstance(detail_art, Markup)
            if common.shield_url(rec):
                emblems += 1
                self.assertIn("art--emblem", row_art)
                self.assertIn("art--emblem", detail_art)
                self.assertIn(f'href="{common.shield_url(rec)}"', detail_art)
                self.assertNotIn("loading=", detail_art)
            elif hike.terrain(rec):
                landscapes += 1
                self.assertIn("art--landscape", row_art)
                self.assertIn("art--landscape", detail_art)
                m_row = re.search(r'src="(/assets/landscapes/[^"]+\.svg)"', row_art)
                m_det = re.search(r'src="(/assets/landscapes/[^"]+\.svg)"', detail_art)
                self.assertIsNotNone(m_row, rec["id"])
                self.assertEqual(m_row.group(1), m_det.group(1), rec["id"])
                path = os.path.join(WEB, *m_row.group(1).lstrip("/").split("/"))
                self.assertTrue(os.path.isfile(path), path)
                self.assertIn('width="180" height="120"', row_art)
                self.assertIn('loading="lazy"', row_art)
                self.assertNotIn("loading=", detail_art)
            else:
                milestones += 1
                self.assertIn("art--milestone", row_art)
                self.assertIn("len__mi", row_art)
                self.assertIn("len__km", row_art)
                self.assertLess(row_art.index("len__mi"), row_art.index("len__km"))
                self.assertEqual(detail_art, "")
        self.assertEqual((emblems, landscapes, milestones), (76, 147, 17))


class ArtworkApiTest(unittest.TestCase):
    def test_landscape_assets_cover_every_terrain_combination(self):
        combos = [
            ["desert"],
            ["canyon", "lakes"],
            ["alpine"],
            ["tundra", "forest"],
            ["alpine", "coast"],
            ["alpine", "lakes", "forest"],
            ["coast"],
            ["lakes", "forest"],
            ["forest"],
            ["prairie"],
            ["farmland"],
        ]
        for terr in combos:
            for tid in ("alpha", "beta"):
                rec = fake(1, hike={"terrain": terr})
                rec["id"] = tid
                html_ = art.artwork(rec)
                src = re.search(r'src="([^"]+)"', html_).group(1)
                self.assertTrue(os.path.isfile(os.path.join(WEB, *src.lstrip("/").split("/"))), src)

    def test_eager_flag_controls_lazy_loading(self):
        rec = fake(1, hike={"terrain": ["forest"]})
        self.assertIn('loading="lazy"', art.artwork(rec, detail=False, eager=False))
        self.assertNotIn("loading=", art.artwork(rec, detail=False, eager=True))
        self.assertNotIn("loading=", art.artwork(rec, detail=True))

    def test_names_are_escaped_in_detail_emblem(self):
        rec = fake(1)
        rec["name"] = 'Bad <img src=x> "Trail"'
        rec["derived"]["files"] = {"shield": f"{rec['id']}/shield.png"}
        html_ = art.artwork(rec, detail=True)
        self.assertNotIn("<img src=x>", html_)
        self.assertIn("&lt;img src=x&gt;", html_)


class RowsAndDensityTest(unittest.TestCase):
    def test_row_includes_kind_location_author_terrain_and_travel(self):
        rec = fake(1, km=300, hike={"terrain": ["desert", "canyon"], "travel": "some-cross-country", "summary": "Red rock."})
        row = home.entry(rec)
        self.assertIn('class="entry__sub"', row)
        self.assertIn('class="entry__where"', row)
        self.assertIn('<span class="entry__kind">Official trail</span>', row)
        self.assertIn('<p class="entry__micro">Desert, Canyon · Some cross-country</p>', row)
        self.assertIn('<p class="entry__desc">Red rock.</p>', row)

    def test_density_controls_precede_list_head(self):
        head = home.list_head("name")
        self.assertIn('class="row-density js-only"', head)
        for label in ("Field guide", "Quick scan", "With notes"):
            self.assertIn(label, head)
        self.assertLess(head.index("row-density"), head.index('<div class="list-head"'))
        self.assertEqual(head.count('aria-pressed="true"'), 1)
        self.assertIn('data-density-choice="guide" aria-pressed="true"', head)


if __name__ == "__main__":
    unittest.main()
