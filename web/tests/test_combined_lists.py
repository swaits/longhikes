"""Lists that join two or more existing lists, as collections.toml [[combined]] says."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import builtsite
from olt import browse, datafiles, records

ROOT = os.path.dirname(builtsite.WEB)


class CombinedLists(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.recs = records.load_records(ROOT)
        cls.specs = datafiles.combined(ROOT)
        builtsite.ensure()

    def test_members_are_exactly_the_stated_conditions(self):
        self.assertTrue(2 <= len(self.specs) <= 5)
        shown = {lst.key: {r["id"] for r in recs} for lst, recs in browse.shown(self.recs)}
        for s in self.specs:
            want = {r["id"] for r in self.recs
                    if all(browse.by_key(k).test(r) for k in s["all"])
                    and (not s.get("any") or any(browse.by_key(k).test(r) for k in s["any"]))}
            self.assertGreaterEqual(len(want), browse.MIN_SIZE, s["key"])
            self.assertEqual(shown[s["key"]], want, s["key"])
            for key, ids in shown.items():
                if key != s["key"]:
                    self.assertLess(len(ids & want) / len(ids | want), 0.8, f"{s['key']} repeats {key}")

    def test_pages_are_linked_static_and_in_the_sitemap(self):
        def read(*parts):
            with open(os.path.join(builtsite.OUT, *parts), encoding="utf-8") as f:
                return f.read()
        index, sitemap = read("lists", "index.html"), read("sitemap.xml")
        for s in self.specs:
            path = f"/lists/{s['key']}/"
            self.assertIn(f'href="{path}"', index)
            self.assertIn(path, sitemap)
            page = read("lists", s["key"], "index.html")
            for lst, recs in browse.shown(self.recs):
                if lst.key == s["key"]:
                    for r in recs:
                        self.assertIn(f'href="/trails/{r["id"]}/"', page)


if __name__ == "__main__":
    unittest.main()
