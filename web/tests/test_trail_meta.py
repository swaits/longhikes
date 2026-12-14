"""The head metadata of every trail page: its description, citations and dates."""
from pathlib import Path
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import builtsite
from olt import common, facets, hike, records, seo, site, trail
from test_structured_data import ROOT, meta, nodes_of, read
from test_trust import load

SITE = site.load()


def setUpModule():
    builtsite.ensure()


def head(rid):
    doc = read(f"trails/{rid}/index.html")
    nodes = nodes_of(doc)
    page = next(n for n in nodes if n["@type"] == "ItemPage")
    place = next(n for n in nodes if "Place" in n["@type"])
    return doc, page, place


class TrailMetaTest(unittest.TestCase):
    def test_all_descriptions_are_unique_match_and_fit_and_sources_are_cited(self):
        ids = sorted(p.parent.name for p in Path(ROOT).glob("*/trail.toml"))
        self.assertTrue(ids)
        seen, cited = set(), 0
        for rid in ids:
            rec = load(rid)
            doc, page, place = head(rid)
            text = meta(doc, "description", "name")
            self.assertEqual((page["description"], place["description"]), (text, text), rid)
            self.assertLessEqual(len(text), common.DESCRIPTION_LIMIT, rid)
            self.assertTrue(text.endswith(".") and "…" not in text, rid)
            self.assertIn(common.plain_name(rec), text, rid)
            seen.add(text)
            urls = [c["url"] for c in page.get("citation", [])]
            self.assertEqual(urls, list(dict.fromkeys(s["url"] for s in hike.sources(rec))), rid)
            cited += len(urls)
        self.assertEqual(len(seen), len(ids))
        self.assertGreater(cited, 0)

    def test_big_bend_dates_match_the_record_and_sitemap(self):
        _, page, _ = head("big-bend-100")
        rec = load("big-bend-100")
        self.assertEqual(page["lastReviewed"], seo.checked(rec))
        self.assertEqual(page["dateModified"], seo.modified(rec))
        self.assertIn("<loc>%s</loc><lastmod>%s</lastmod>" % (SITE.canonical("/trails/big-bend-100/"), page["dateModified"]),
                      read("sitemap.xml"))

    def test_an_estimated_season_is_labelled(self):
        rec = load("big-bend-100")
        self.assertIn("Estimated time: 9 to 14 days.", trail.description(rec))
        self.assertIn("Season: November to February.", trail.description(rec))
        rec["hike"]["season_basis"] = "estimate"
        self.assertIn("Estimated season: November to February.", trail.description(rec))
        rec["hike"].update(season_basis="sources", season_method="Pages differ.")
        rec["hike"]["season"] = "About May"
        self.assertIn("Season judged from differing sources: May.", trail.description(rec))

    def test_quotes_and_markup_are_escaped(self):
        rec = load("big-bend-100")
        name = 'A "B" & </script>'
        rec["name"] = rec["common_name"] = name
        nodes = seo.trail_jsonld(rec, SITE, title="t", description=trail.description(rec))
        from olt import layout
        doc = layout.layout("t", "", path="/trails/x/", description=trail.description(rec), jsonld=nodes, site=SITE)
        self.assertNotIn(name, doc)
        self.assertEqual(meta(doc, "description", "name"), trail.description(rec))
        self.assertEqual(nodes_of(doc)[0]["description"], trail.description(rec))


if __name__ == "__main__":
    unittest.main()
