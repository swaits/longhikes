"""Approved A2 Long Hikes shared branding, icons, tokens, header/footer, and serif headings."""
import os
import re
import struct
import sys
import unittest
import xml.etree.ElementTree as ET

WEB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, WEB)

from olt import layout, site, thumbs  # noqa: E402


def read(*parts):
    with open(os.path.join(WEB, *parts), encoding="utf-8") as f:
        return f.read()


class BrandAssetsTest(unittest.TestCase):
    def test_shared_svg_assets_exist_and_carry_a2_palette(self):
        for name in ("lockup.svg", "lockup-reverse.svg", "crest.svg", "favicon.svg"):
            text = read("assets", name)
            ET.fromstring(text)
            self.assertIn("#153e35", text, name)
            self.assertIn("#fbf6e9", text, name)
        for name in ("lockup.svg", "crest.svg", "favicon.svg"):
            self.assertIn("#ff995a", read("assets", name), name)
        for name in ("lockup.svg", "lockup-reverse.svg"):
            self.assertIn("<title>Long Hikes</title>", read("assets", name), name)

    def test_raster_icons_match_expected_sizes(self):
        self.assertEqual(thumbs.png_size(os.path.join(WEB, "assets", "favicon-32.png")), (32, 32))
        self.assertEqual(thumbs.png_size(os.path.join(WEB, "assets", "apple-touch-icon.png")), (180, 180))
        with open(os.path.join(WEB, "static", "favicon.ico"), "rb") as f:
            ico = f.read()
        self.assertEqual(ico[:4], b"\x00\x00\x01\x00")
        count = struct.unpack("<H", ico[4:6])[0]
        sizes = {(ico[6 + 16 * i] or 256, ico[7 + 16 * i] or 256) for i in range(count)}
        self.assertTrue({(16, 16), (32, 32), (48, 48)}.issubset(sizes), sizes)


class BrandLayoutTest(unittest.TestCase):
    def test_header_and_footer_render_a2_lockup_and_preserve_controls(self):
        s = site.load()
        head = str(layout.header("/", s))
        foot = str(layout.footer(s))
        for part in (head, foot):
            self.assertIn('class="wordmark wordmark--lockup"', part)
            self.assertIn('src="/assets/lockup.svg"', part)
            self.assertIn('src="/assets/lockup-reverse.svg"', part)
            self.assertIn('width="178" height="36"', part)
            self.assertIn('<span class="vh">Long Hikes</span>', part)
        for label in ("Trails", "Places", "Lists", "About", "Saved"):
            self.assertIn(label, head)
        self.assertIn('name="units"', head)
        self.assertIn('name="theme"', head)

    def test_custom_site_name_falls_back_to_crest_plus_name(self):
        doc = layout.layout("", "", path="/", site=site.Site("Custom Trails", "A tagline"))
        self.assertIn('src="/assets/crest.svg"', doc)
        self.assertIn("Custom Trails", doc)
        self.assertNotIn("Long Hikes", doc)


class BrandStylesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.css = read("assets", "style.css")

    def test_approved_a2_palette_tokens_and_dark_support(self):
        self.assertIn("color-scheme: light dark;", self.css)
        self.assertRegex(self.css, r"--paper:\s*light-dark\(#fbf6e9,")
        self.assertRegex(self.css, r"--ink:\s*light-dark\(#153e35,\s*#fbf6e9\)")
        self.assertRegex(self.css, r"--trail:\s*light-dark\(#a23b1b,")
        self.assertIn(':root[data-theme="dark"] .wordmark__lockup--light { display: none; }', self.css)
        self.assertIn(':root[data-theme="dark"] .wordmark__lockup--dark { display: block; }', self.css)
        self.assertIn('@media (prefers-color-scheme: dark)', self.css)

    def test_serif_headings_and_light_airy_header(self):
        headings = re.search(r"h1, h2, h3, h4 \{[^}]*\}", self.css).group(0)
        self.assertIn("font-family: var(--font-serif);", headings)
        self.assertIn("font-weight: 700;", headings)
        header_rule = re.search(r"\.site-header \{[^}]*\}", self.css).group(0)
        self.assertIn("background: var(--paper);", header_rule)
        self.assertNotIn("border-block-start: 4px solid", header_rule)
        self.assertNotIn("3px double", header_rule)


if __name__ == "__main__":
    unittest.main()
