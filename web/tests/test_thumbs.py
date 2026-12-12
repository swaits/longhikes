"""Logo thumbnails: the committed web/thumbs, what the built pages show, and the fallback."""
import contextlib
import io
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from html.parser import HTMLParser

WEB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(WEB)
sys.path.insert(0, WEB)

from olt import records, thumbs  # noqa: E402

import builtsite  # noqa: E402

OUT = builtsite.OUT
MAX_SIDE = 256


class Imgs(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.imgs = []

    def handle_starttag(self, tag, attrs):
        if tag == "img":
            self.imgs.append(dict(attrs))


_imgs = {}


def page_imgs(path):
    """The <img> tags of a page, read once per run (the tests only look at the result)."""
    stamp = (os.path.abspath(path), os.stat(path).st_mtime_ns)
    if stamp not in _imgs:
        _imgs[stamp] = builtsite.feed(path, Imgs()).imgs
    return _imgs[stamp]


def html_files(out):
    for base, _, names in os.walk(out):
        for n in names:
            if n.endswith(".html"):
                yield os.path.join(base, n)


def repository_png_logos():
    """{id: path} for each <id>/shield.png directly under the repository root."""
    found = {}
    for name in os.listdir(ROOT):
        path = os.path.join(ROOT, name, "shield.png")
        if not name.startswith((".", "_")) and os.path.isfile(path):
            found[name] = path
    return found


def repository_logos():
    """{id: path} for each logo with a thumbnail: <id>/shield.png, or <id>/shield.svg where there is no PNG."""
    found = dict(repository_png_logos())
    for name in os.listdir(ROOT):
        path = os.path.join(ROOT, name, "shield.svg")
        if not name.startswith((".", "_")) and name not in found and os.path.isfile(path):
            found[name] = path
    return found


class ThumbFilesTest(unittest.TestCase):
    @unittest.skipUnless(shutil.which("magick"), "needs ImageMagick")
    def test_crest_exteriors_are_transparent(self):
        for folder in ("thumbs", "thumbs-list"):
            for tid in ("appalachian", "arizona", "avon", "east-coast-trail", "great-eastern", "oak-ridges"):
                path = os.path.join(WEB, folder, tid + ".png")
                # Oak Ridges has a rectangular map above a projecting oak leaf.
                sample = "max(p[0,h-1],p[w-1,h-1])"
                if tid != "oak-ridges":
                    sample = f"max(max(p[0,0],p[w-1,0]),{sample})"
                corners = subprocess.check_output([
                    "magick", path, "-alpha", "extract", "-format",
                    f"%[fx:{sample}]", "info:"
                ], text=True)
                self.assertLess(float(corners), 0.1, (folder, tid))

    def test_every_repository_logo_has_a_thumbnail_no_larger_than_256(self):
        logos = repository_logos()
        self.assertTrue(logos)
        for tid in logos:
            thumb = os.path.join(WEB, "thumbs", f"{tid}.png")
            self.assertTrue(os.path.isfile(thumb), f"{tid}: no {thumb}")
            w, h = thumbs.png_size(thumb)
            self.assertLessEqual(w, MAX_SIDE, tid)
            self.assertLessEqual(h, MAX_SIDE, tid)
            self.assertGreater(min(w, h), 0, tid)

    def test_no_thumbnail_without_a_source(self):
        logos = repository_logos()
        thumbs_dir = os.path.join(WEB, "thumbs")
        for name in os.listdir(thumbs_dir):
            self.assertIn(name[:-len(".png")], logos, f"orphan thumbnail {name}")

    def test_fallback_to_full_size_when_no_thumbnail(self):
        tid = "x"
        with tempfile.TemporaryDirectory() as tmp:
            repo, out, empty = (os.path.join(tmp, n) for n in ("repo", "out", "thumbs"))
            os.makedirs(os.path.join(repo, tid))
            os.makedirs(empty)
            src = repository_png_logos()["cohos"]
            shutil.copyfile(src, os.path.join(repo, tid, "shield.png"))
            os.makedirs(os.path.join(out, "trails", tid))
            rec = {"id": tid, "derived": {"files": {"shield": f"{tid}/shield.png"}}}
            err = io.StringIO()
            with contextlib.redirect_stderr(err):
                thumbs.prepare(rec, out, repo, thumb_dir=empty)
            self.assertIn(f"{tid}:", err.getvalue())
            self.assertEqual(err.getvalue().count("warning"), 1)
            logo = rec["derived"]["logo_img"]
            self.assertEqual(logo["src"], f"/trails/{tid}/shield.png")
            self.assertEqual((logo["width"], logo["height"]), thumbs.png_size(src))
            self.assertFalse(os.path.exists(os.path.join(out, "trails", tid, thumbs.THUMB_NAME)))

    def test_svg_logo_gets_a_thumbnail_like_a_png_one(self):
        tid = "x"
        with tempfile.TemporaryDirectory() as tmp:
            repo, out, made = (os.path.join(tmp, n) for n in ("repo", "out", "thumbs"))
            for d in (os.path.join(repo, tid), os.path.join(out, "trails", tid), made):
                os.makedirs(d)
            with open(os.path.join(repo, tid, "shield.svg"), "w", encoding="utf-8") as f:
                f.write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 170 92"></svg>')
            shutil.copyfile(repository_png_logos()["cohos"], os.path.join(made, f"{tid}.png"))
            rec = {"id": tid, "derived": {"files": {"shield": f"{tid}/shield.svg"}, "logo_img": {"src": "stale"}}}
            thumbs.prepare(rec, out, repo, thumb_dir=made)
            logo = rec["derived"]["logo_img"]
            self.assertEqual(logo["src"], f"/trails/{tid}/{thumbs.THUMB_NAME}")
            self.assertEqual((logo["width"], logo["height"]), thumbs.png_size(os.path.join(made, f"{tid}.png")))
            self.assertTrue(os.path.isfile(os.path.join(out, "trails", tid, thumbs.THUMB_NAME)))

    def test_svg_logo_with_no_thumbnail_falls_back_to_the_svg_with_its_own_shape(self):
        tid = "x"
        with tempfile.TemporaryDirectory() as tmp:
            repo, out, empty = (os.path.join(tmp, n) for n in ("repo", "out", "thumbs"))
            for d in (os.path.join(repo, tid), os.path.join(out, "trails", tid), empty):
                os.makedirs(d)
            with open(os.path.join(repo, tid, "shield.svg"), "w", encoding="utf-8") as f:
                f.write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 170 92"></svg>')
            rec = {"id": tid, "derived": {"files": {"shield": f"{tid}/shield.svg"}}}
            err = io.StringIO()
            with contextlib.redirect_stderr(err):
                thumbs.prepare(rec, out, repo, thumb_dir=empty)
            self.assertEqual(err.getvalue().count("warning"), 1)
            self.assertEqual(rec["derived"]["logo_img"], {"src": f"/trails/{tid}/shield.svg", "width": 256, "height": 139})

    def test_a_logo_of_another_type_gets_no_thumbnail(self):
        rec = {"id": "x", "derived": {"files": {"shield": "x/shield.gif"}, "logo_img": {"src": "stale"}}}
        with tempfile.TemporaryDirectory() as tmp:
            thumbs.prepare(rec, tmp, tmp, thumb_dir=tmp)
        self.assertNotIn("logo_img", rec["derived"])

    @unittest.skipUnless(shutil.which("magick"), "needs ImageMagick")
    def test_make_thumb_trims_transparent_padding_but_keeps_opaque_white(self):
        sys.path.insert(0, os.path.join(WEB, "tools"))
        import make_thumbs
        with tempfile.TemporaryDirectory() as tmp:
            trans_src = os.path.join(tmp, "trans.png")
            trans_dst = os.path.join(tmp, "trans-out.png")
            subprocess.run(["magick", "-size", "100x60", "xc:none", "-fill", "#153e35",
                            "-draw", "rectangle 20,10 79,49", "PNG32:" + trans_src], check=True)
            make_thumbs.make_thumb(trans_src, trans_dst, box=(256, 256))
            self.assertEqual(thumbs.png_size(trans_dst), (60, 40))

            white_src = os.path.join(tmp, "white.png")
            white_dst = os.path.join(tmp, "white-out.png")
            subprocess.run(["magick", "-size", "100x60", "xc:white", "-fill", "#153e35",
                            "-draw", "rectangle 20,10 79,49", "PNG32:" + white_src], check=True)
            make_thumbs.make_thumb(white_src, white_dst, box=(256, 256))
            self.assertEqual(thumbs.png_size(white_dst), (100, 60))


class BuiltPagesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        builtsite.ensure()
        cls.records = records.load_records(ROOT)
        cls.png = [r["id"] for r in cls.records
                   if r["derived"]["files"].get("shield", "").endswith(".png")]
        cls.all_imgs = [(path, img) for path in html_files(OUT) for img in page_imgs(path)]

    def test_list_pages_show_thumbnails_not_full_size_pngs(self):
        for path, img in self.all_imgs:
            self.assertFalse(img.get("src", "").endswith("/shield.png"), f"{path} shows {img.get('src')}")
        for page, name in (("index.html", thumbs.LIST_THUMB_NAME), (os.path.join("logos", "index.html"), thumbs.THUMB_NAME)):
            with open(os.path.join(OUT, page), encoding="utf-8") as f:
                doc = f.read()
            for tid in self.png:
                self.assertIn(f'src="/trails/{tid}/{name}"', doc, f"{page} for {tid}")

    def test_thumbnail_width_and_height_match_the_file(self):
        seen = 0
        for path, img in self.all_imgs:
            src = img.get("src", "")
            if not src.endswith(("/" + thumbs.THUMB_NAME, "/" + thumbs.LIST_THUMB_NAME)):
                continue
            seen += 1
            w, h = thumbs.png_size(os.path.join(OUT, src.lstrip("/")))
            self.assertEqual((img.get("width"), img.get("height")), (str(w), str(h)), path)
            self.assertEqual(img.get("decoding"), "async", path)
        self.assertGreaterEqual(seen, len(self.png) * 2)

    def test_record_header_logo_is_eager_and_links_full_size(self):
        for tid in self.png:
            with open(os.path.join(OUT, "trails", tid, "index.html"), encoding="utf-8") as f:
                doc = f.read()
            self.assertIn(f'<a href="/trails/{tid}/shield.png"><img src="/trails/{tid}/shield-thumb.png"', doc, tid)
            header = [i for i in page_imgs(os.path.join(OUT, "trails", tid, "index.html"))
                      if i.get("src") == f"/trails/{tid}/shield-thumb.png"]
            self.assertEqual(len(header), 1, tid)
            self.assertNotIn("loading", header[0], tid)

    def test_logos_page_links_full_size_and_is_lazy(self):
        for tid in self.png:
            with open(os.path.join(OUT, "logos", "index.html"), encoding="utf-8") as f:
                doc = f.read()
            self.assertIn(f'<a href="/trails/{tid}/shield.png"><img src="/trails/{tid}/shield-thumb.png"', doc, tid)
        for img in page_imgs(os.path.join(OUT, "logos", "index.html")):
            if img.get("src", "").endswith(thumbs.THUMB_NAME):
                self.assertEqual(img.get("loading"), "lazy")

    def test_thumbnails_survive_a_second_build(self):
        # A build over a site that is already built, on a copy: the shared one is never written to.
        with tempfile.TemporaryDirectory() as tmp:
            again = os.path.join(tmp, "site")
            shutil.copytree(OUT, again)
            gone = os.path.join(again, "trails", self.png[0], thumbs.THUMB_NAME)
            os.remove(gone)                              # one the second build must put back
            # build.py itself, on the copy as it stands: builtsite.build removes its target first
            done = subprocess.run([sys.executable, os.path.join(builtsite.WEB, "build.py"), "--out", again],
                                  stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
            self.assertEqual(done.returncode, 0, done.stderr[-2000:])
            self.assertIn("trails processed 0,", done.stdout)  # it was a second build, not a first
            self.assertTrue(os.path.isfile(gone))
            for tid in self.png:
                self.assertTrue(os.path.isfile(os.path.join(again, "trails", tid, thumbs.THUMB_NAME)), tid)


if __name__ == "__main__":
    unittest.main()
