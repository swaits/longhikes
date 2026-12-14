"""Compare two hikes and previous/next/back to filtered results.

Pure formatting and journey-matching logic (CompareModel, between the compare
markers in web/assets/app.js) is checked under node against all 240 records;
end-to-end browser behaviour (compare picks surviving filters, compare from
detail, ordered prev/next/back journeys, keyboard access, phone layout, zero
network on first load, and production CSP) is checked in headless Chromium
against the built site served with _headers.
"""
import functools
import glob
import http.server
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest

WEB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(WEB)
sys.path.insert(0, WEB)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import builtsite  # noqa: E402
import serve  # noqa: E402
from olt import facets, records, trail  # noqa: E402

NODE = shutil.which("node")


def find_chromium():
    for name in ("chromium", "chromium-browser", "google-chrome"):
        path = shutil.which(name)
        if path:
            return path
    patterns = [
        os.path.expanduser("~/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell"),
        os.path.expanduser("~/.cache/ms-playwright/chromium-*/chrome-linux/chrome"),
    ]
    for pat in patterns:
        hits = sorted(glob.glob(pat))
        if hits and os.access(hits[-1], os.X_OK):
            return hits[-1]
    return None


CHROMIUM = find_chromium()


def compare_source():
    with open(os.path.join(WEB, "assets", "app.js"), encoding="utf-8") as f:
        js = f.read()
    return js[js.index("/* compare:begin */"):js.index("/* compare:end */")]


def run_node(expr, data=None):
    prog = (
        compare_source()
        + "\nvar input = JSON.parse(require('fs').readFileSync(0, 'utf8'));\n"
        + "process.stdout.write(JSON.stringify(" + expr + "));\n"
    )
    done = subprocess.run(
        ["prlimit", "--core=1:1", "--", NODE, "-e", prog],
        input=json.dumps(data),
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(done.stdout)


@unittest.skipUnless(NODE, "node is not installed")
class CompareModelAllRecordsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.records = records.load_records(ROOT)
        cls.assert_count = len(cls.records)

    def test_all_240_records_format_consistently_with_python(self):
        self.assertGreaterEqual(len(self.records), 240)
        got = run_node(
            "input.map(function (r) {"
            "  var norm = CompareModel.normalize(r, null);"
            "  return {"
            "    id: r.id,"
            "    region: CompareModel.regionText(r),"
            "    time: CompareModel.timeText(r),"
            "    season: CompareModel.seasonText(r),"
            "    official: CompareModel.officialLink(r),"
            "    gpx: CompareModel.gpxText(r),"
            "    shape: CompareModel.shapeAndEnds(r),"
            "    travel: norm.travelText,"
            "    length: norm.length,"
            "    href: norm.href"
            "  };"
            "})",
            self.records,
        )
        self.assertEqual(len(got), len(self.records))
        for rec, item in zip(self.records, got):
            tid = rec["id"]
            self.assertTrue(item["region"], f"{tid}: empty region")
            self.assertNotIn("US-", item["region"], tid)
            self.assertNotIn("CA-", item["region"], tid)
            self.assertEqual(item["time"], facets.time_text(rec), tid)
            self.assertEqual(item["season"], facets.season_text(rec), tid)
            self.assertEqual(item["gpx"], facets.gpx_status_text(rec), tid)
            py_off = trail.official_link(rec)
            if py_off:
                self.assertIsNotNone(item["official"], tid)
                self.assertEqual(item["official"]["url"], py_off[0], tid)
                self.assertEqual(item["official"]["label"], py_off[1], tid)
            if facets.shape(rec):
                self.assertEqual(item["shape"]["shape"], facets.SHAPES[facets.shape(rec)], tid)
            if facets.walking(rec):
                self.assertEqual(item["travel"], facets.WALKING_VALUES[facets.walking(rec)], tid)
            self.assertEqual(item["href"], f"/trails/{tid}/", tid)
            self.assertIsNotNone(item["length"], tid)

    def test_pick_state_and_hash_parsing(self):
        self.assertEqual(run_node("CompareModel.applyPick([], 'arizona', true)"), ["arizona"])
        self.assertEqual(run_node("CompareModel.applyPick(['arizona'], 'john-muir', true)"), ["arizona", "john-muir"])
        # Max 2 picks; third is ignored until one is deselected
        self.assertEqual(run_node("CompareModel.applyPick(['arizona', 'john-muir'], 'colorado-trail', true)"), ["arizona", "john-muir"])
        self.assertEqual(run_node("CompareModel.applyPick(['arizona', 'john-muir'], 'arizona', true)"), ["john-muir"])
        self.assertEqual(run_node("CompareModel.applyPick([], '../bad', true)"), [])

        self.assertEqual(run_node("CompareModel.compareHashIds('#compare=arizona,john-muir')"), ["arizona", "john-muir"])
        self.assertIsNone(run_node("CompareModel.compareHashIds('#compare=arizona,arizona')"))
        self.assertIsNone(run_node("CompareModel.compareHashIds('#compare=arizona,<script>')"))

    def test_relevant_journey_gating(self):
        journey = {"ids": ["arizona", "john-muir", "colorado-trail"], "expectedId": "john-muir"}
        self.assertEqual(run_node("CompareModel.isRelevantJourney(input, 'john-muir', null)", journey), 1)
        self.assertEqual(run_node("CompareModel.isRelevantJourney(input, 'arizona', null)", journey), -1)
        # Reload / Back preserves oltJourney on history.state even after expectedId was cleared
        cleared = {"ids": ["arizona", "john-muir", "colorado-trail"], "expectedId": ""}
        state = {"oltJourney": True, "oltTrailId": "john-muir"}
        self.assertEqual(run_node("CompareModel.isRelevantJourney(input[0], 'john-muir', input[1])", [cleared, state]), 1)
        self.assertEqual(run_node("CompareModel.isRelevantJourney(input[0], 'arizona', input[1])", [cleared, state]), -1)

    def test_xss_escaping_and_url_validation(self):
        self.assertEqual(run_node("CompareModel.esc('<script>\"&\\'x</script>')"), "&lt;script&gt;&quot;&amp;&#39;x&lt;/script&gt;")
        self.assertFalse(run_node("CompareModel.validUrl('javascript:alert(1)')"))
        self.assertTrue(run_node("CompareModel.validUrl('https://aztrail.org/')"))


class ScriptAndStyleInvariantsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(os.path.join(WEB, "assets", "app.js"), encoding="utf-8") as f:
            cls.js = f.read()
        with open(os.path.join(WEB, "assets", "style.css"), encoding="utf-8") as f:
            cls.css = f.read()

    def test_no_inline_handlers_or_eval_and_trails_json_is_lazy(self):
        sec6 = self.js[self.js.index("/* 6. Compare two hikes"):]
        self.assertNotRegex(sec6, r'\bonclick=|\bonchange=|\beval\(|\bnew Function\(')
        self.assertNotRegex(sec6, r'\bstyle="')
        self.assertEqual(sec6.count("fetch('/data/trails.json'"), 1)

    def test_existing_hooks_preserved(self):
        self.assertIn(".results-head", self.js)
        self.assertIn(".entry[data-id] .entry__name a", self.js)
        self.assertIn(".trail-actions", self.js)
        self.assertIn(".compare-grid", self.css)
        self.assertIn(".journey-bar", self.css)


@unittest.skipUnless(NODE and CHROMIUM, "node and headless chromium are required")
class BrowserEndToEndTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.site_dir = builtsite.ensure()
        serve.Handler.rules = serve.parse_headers(os.path.join(cls.site_dir, "_headers"))

        class QuietHandler(serve.Handler):
            def log_message(self, format, *args):
                pass

        class QuietServer(http.server.ThreadingHTTPServer):
            def handle_error(self, request, client_address):
                pass

        handler = functools.partial(QuietHandler, directory=cls.site_dir)
        cls.server = QuietServer(("127.0.0.1", 0), handler)
        cls.port = cls.server.server_address[1]
        cls.base_url = f"http://127.0.0.1:{cls.port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

        cls.user_data = tempfile.mkdtemp(prefix="olt-compare-cdp-")
        cls.browser = subprocess.Popen(
            [
                "prlimit", "--core=1:1", "--",
                CHROMIUM,
                "--headless",
                "--mute-audio",
                "--no-sandbox",
                "--disable-gpu",
                "--disable-dev-shm-usage",
                "--remote-debugging-port=0",
                f"--user-data-dir={cls.user_data}",
                "about:blank",
            ],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        ws_url = ""
        for _ in range(100):
            line = cls.browser.stderr.readline()
            if not line and cls.browser.poll() is not None:
                break
            m = re.search(r"DevTools listening on (ws://\S+)", line)
            if m:
                ws_url = m.group(1)
                break
        if not ws_url:
            cls.tearDownClass()
            raise RuntimeError("Chromium DevTools did not start")
        cls.ws_url = ws_url

    @classmethod
    def tearDownClass(cls):
        if getattr(cls, "browser", None):
            cls.browser.terminate()
            try:
                cls.browser.wait(timeout=5)
            except subprocess.TimeoutExpired:
                cls.browser.kill()
        if getattr(cls, "server", None):
            cls.server.shutdown()
            cls.server.server_close()
        if getattr(cls, "user_data", None):
            shutil.rmtree(cls.user_data, ignore_errors=True)

    def run_cdp_script(self, script_body):
        driver = r"""
const wsUrl = process.argv[1];
const baseUrl = process.argv[2];
const payload = JSON.parse(require('fs').readFileSync(0, 'utf8'));

(async () => {
  const res = await fetch(wsUrl.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*/, '/json/new?about:blank'), { method: 'PUT' });
  const target = await res.json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, err) => { ws.onopen = ok; ws.onerror = err; });
  let nextId = 1;
  const pending = new Map();
  const events = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method) {
      events.push(msg);
    }
  };
  function send(method, params = {}) {
    const id = nextId++;
    ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
  }
  async function evalJS(expression) {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ': ' + JSON.stringify(r.exceptionDetails.exception));
    return r.result ? r.result.value : undefined;
  }
  async function waitFor(fnExpr, timeoutMs = 8000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const v = await evalJS(fnExpr);
      if (v) return v;
      await new Promise(r => setTimeout(r, 40));
    }
    throw new Error('Timed out waiting for: ' + fnExpr);
  }
  async function goto(url) {
    events.length = 0;
    await send('Page.navigate', { url });
    await waitFor("document.readyState === 'complete'");
    await new Promise(r => setTimeout(r, 80));
  }
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  // The fixture is local. Analytics and map servers must not hold up page load.
  await send('Network.setBlockedURLs', { urls: ['https://*'] });
  const cspViolations = [];
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: "window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ':' + e.blockedURI));"
  });
  try {
    """ + script_body + r"""
  } finally {
    ws.close();
    await fetch(wsUrl.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*/, '/json/close/' + target.id)).catch(() => {});
  }
})().catch(err => { console.error(err); process.exit(1); });
"""
        done = subprocess.run(
            ["prlimit", "--core=1:1", "--", NODE, "-e", driver, self.ws_url, self.base_url],
            input=json.dumps({}),
            capture_output=True,
            text=True,
        )
        if done.returncode != 0:
            self.fail(f"CDP script failed:\nSTDOUT: {done.stdout}\nSTDERR: {done.stderr}")
        return json.loads(done.stdout)

    def test_compare_survives_filters_shows_side_by_side_and_phone_responsive(self):
        out = self.run_cdp_script(r"""
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await goto(baseUrl + '/');
    const netBefore = events.filter(e => e.method === 'Network.requestWillBeSent' && e.params.request.url.includes('trails.json')).length;
    const csp0 = await evalJS("window.__csp");

    // Enter choosing mode via .results-head Compare button
    await evalJS("document.querySelector('.results-head [data-compare-toggle]').click()");
    const btn1 = await evalJS("document.querySelector('.results-head [data-compare-toggle]').textContent");

    // Pick Arizona Trail
    await evalJS("document.querySelector('.entry[data-id=\"arizona\"] [data-compare-pick]').click()");
    const btn2 = await evalJS("document.querySelector('.results-head [data-compare-toggle]').textContent");

    // Filter to California (hides Arizona!) -> pick must survive
    await evalJS("const w = document.getElementById('where'); w.value = 'US-CA'; w.dispatchEvent(new Event('change', { bubbles: true }));");
    const azHidden = await evalJS("document.querySelector('.entry[data-id=\"arizona\"]').hidden");
    const btnAfterFilter = await evalJS("document.querySelector('.results-head [data-compare-toggle]').textContent");

    // Pick John Muir Trail
    await evalJS("document.querySelector('.entry[data-id=\"john-muir\"] [data-compare-pick]').click()");
    const btnReady = await evalJS("document.querySelector('.results-head [data-compare-toggle]').textContent");

    // Open comparison
    await evalJS("document.querySelector('.results-head [data-compare-toggle]').click()");
    await waitFor("document.querySelectorAll('#compare-view .compare-card').length === 2");
    await waitFor("document.querySelector('#compare-view .compare-card[data-compare-id=\"arizona\"] .compare-card__actions a[target=\"_blank\"]')");
    const cspAfter = await evalJS("window.__csp");

    const cards = await evalJS(`Array.from(document.querySelectorAll('#compare-view .compare-card')).map(c => ({
      id: c.dataset.compareId,
      name: c.querySelector('.compare-card__name a').textContent,
      nameHref: c.querySelector('.compare-card__name a').getAttribute('href'),
      serif: getComputedStyle(c.querySelector('.compare-card__name')).fontFamily,
      facts: Array.from(c.querySelectorAll('.compare-fact')).map(f => f.querySelector('dt').textContent + ':' + f.querySelector('dd').textContent.trim()),
      official: (c.querySelector('.compare-card__actions a[target="_blank"]') || {}).href || ''
    }))`);

    // Toggle units to km and verify comparison updates
    await evalJS("document.querySelector('input[name=\"units\"][value=\"km\"]').click()");
    const kmVisible = await evalJS("getComputedStyle(document.querySelector('#compare-view .compare-card .len__km')).display !== 'none'");

    // Phone responsiveness at 375px width
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
    const phoneCompareOverflow = await evalJS("document.documentElement.scrollWidth > window.innerWidth");
    const stackedCols = await evalJS("getComputedStyle(document.querySelector('#compare-view .compare-grid')).gridTemplateColumns.split(' ').length");

    // Escape closes comparison back to results
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await waitFor("document.getElementById('compare-view').hidden === true");
    const phoneListOverflow = await evalJS("document.documentElement.scrollWidth > window.innerWidth");

    // Clear picks
    await evalJS("document.querySelector('.results-head [data-compare-clear]').click()");
    const clearedText = await evalJS("document.querySelector('.results-head [data-compare-toggle]').textContent");

    process.stdout.write(JSON.stringify({
      netBefore, csp0, cspAfter, btn1, btn2, azHidden, btnAfterFilter, btnReady,
      cards, kmVisible, phoneCompareOverflow, stackedCols, phoneListOverflow, clearedText
    }));
        """)
        self.assertEqual(out["netBefore"], 0)
        self.assertEqual(out["csp0"], [])
        self.assertEqual(out["cspAfter"], [])
        self.assertEqual(out["btn1"], "Pick two · 0/2")
        self.assertEqual(out["btn2"], "Pick two · 1/2")
        self.assertTrue(out["azHidden"])
        self.assertEqual(out["btnAfterFilter"], "Pick two · 1/2")
        self.assertEqual(out["btnReady"], "Compare 2")
        self.assertEqual([c["id"] for c in out["cards"]], ["arizona", "john-muir"])
        for c in out["cards"]:
            self.assertTrue(c["official"].startswith("https://"))
            self.assertTrue(c["nameHref"].startswith("/trails/"))
            self.assertIn("Source Serif", c["serif"])
            facts_text = " | ".join(c["facts"])
            for label in ("Region:", "Distance:", "Typical time:", "Season:", "Shape:", "Travel:"):
                self.assertIn(label, facts_text)
        self.assertTrue(out["kmVisible"])
        self.assertFalse(out["phoneCompareOverflow"])
        self.assertEqual(out["stackedCols"], 1)
        self.assertFalse(out["phoneListOverflow"])
        self.assertEqual(out["clearedText"], "Compare")

    def test_compare_from_detail_and_filtered_journey_prev_next_back(self):
        out = self.run_cdp_script(r"""
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

    // 1. Direct trail visit (NOT from a list) must NOT show Prev/Next journey bar
    await goto(baseUrl + '/trails/arizona/');
    const directJourney = await evalJS("!!document.querySelector('.journey-bar')");
    const detailCompareText = await evalJS("document.querySelector('.trail-actions [data-compare-from]').textContent");

    // 2. Click Compare from detail -> goes to list in choosing mode with 1/2 picked
    await evalJS("document.querySelector('.trail-actions [data-compare-from]').click()");
    await waitFor("window.location.pathname === '/' && !!document.querySelector('.results.is-choosing')");
    const listAfterDetail = await evalJS("document.querySelector('.results-head [data-compare-toggle]').textContent");

    // 3. Visit 2nd detail page -> Compare button offers Compare with 1st -> opens side-by-side comparison
    await goto(baseUrl + '/trails/john-muir/');
    const secondBtn = await evalJS("document.querySelector('.trail-actions [data-compare-from]').textContent");
    await evalJS("document.querySelector('.trail-actions [data-compare-from]').click()");
    await waitFor("document.querySelectorAll('#compare-view .compare-card').length === 2");
    const comparedIds = await evalJS("Array.from(document.querySelectorAll('#compare-view .compare-card')).map(c => c.dataset.compareId)");
    await evalJS("document.querySelector('[data-compare-reset]').click()");

    // 4. Filtered + sorted list journey
    await goto(baseUrl + '/?where=US-CO&sort=length-desc');
    const orderedIds = await evalJS("Array.from(document.querySelectorAll('.entry[data-id]')).filter(li => !li.hidden).map(li => li.dataset.id)");
    // Click 2nd visible trail link natively
    await evalJS(`document.querySelector('.entry[data-id="${orderedIds[1]}"] .entry__name a').click()`);
    await waitFor(`window.location.pathname === '/trails/${orderedIds[1]}/'`);
    await waitFor("!!document.querySelector('.journey-bar')");
    const bar1 = await evalJS(`({
      backHref: document.querySelector('.journey-bar__back').getAttribute('href'),
      prevHref: document.querySelectorAll('.journey-bar__step')[0].getAttribute('href'),
      pos: document.querySelector('.journey-bar__pos').textContent,
      nextHref: document.querySelectorAll('.journey-bar__step')[1].getAttribute('href')
    })`);

    // Phone viewport check on trail detail page with journey bar
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
    const phoneDetailOverflow = await evalJS("document.documentElement.scrollWidth > window.innerWidth");
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

    // Step Next
    await evalJS("document.querySelectorAll('.journey-bar__step')[1].click()");
    await waitFor(`window.location.pathname === '/trails/${orderedIds[2]}/'`);
    await waitFor("!!document.querySelector('.journey-bar')");
    const bar2 = await evalJS(`({
      pos: document.querySelector('.journey-bar__pos').textContent,
      prevHref: document.querySelectorAll('.journey-bar__step')[0].getAttribute('href')
    })`);

    // Detour via Where next (.onward) -> must NOT show journey bar on detoured trail
    const onwardHref = await evalJS("(document.querySelector('.onward__list a') || {}).getAttribute ? document.querySelector('.onward__list a').getAttribute('href') : ''");
    let detourHasBar = false;
    if (onwardHref) {
      await evalJS("document.querySelector('.onward__list a').click()");
      await waitFor("window.location.pathname === " + JSON.stringify(onwardHref));
      detourHasBar = await evalJS("!!document.querySelector('.journey-bar')");
      await evalJS("history.back()");
      await waitFor(`window.location.pathname === '/trails/${orderedIds[2]}/'`);
    }

    // Back to filtered results
    await evalJS("document.querySelector('.journey-bar__back').click()");
    await waitFor("window.location.pathname === '/' && window.location.search.includes('where=US-CO')");
    const backSearch = await evalJS("window.location.search");

    // 5. Single-result journey: shows Back to Results, NO Prev/Next
    await goto(baseUrl + '/?q=' + encodeURIComponent('Arizona National Scenic Trail'));
    const oneCount = await evalJS("Array.from(document.querySelectorAll('.entry[data-id]')).filter(li => !li.hidden).length");
    if (oneCount === 1) {
      await evalJS("document.querySelector('.entry[data-id=\"arizona\"] .entry__name a').click()");
      await waitFor("window.location.pathname === '/trails/arizona/'");
    }
    const singleBar = await evalJS("({ hasBack: !!document.querySelector('.journey-bar__back'), hasSteps: !!document.querySelector('.journey-bar__steps') })");

    process.stdout.write(JSON.stringify({
      directJourney, detailCompareText, listAfterDetail, secondBtn, comparedIds,
      orderedIdsLen: orderedIds.length, bar1, phoneDetailOverflow, bar2, detourHasBar, backSearch, oneCount, singleBar
    }));
        """)
        self.assertFalse(out["directJourney"])
        self.assertEqual(out["detailCompareText"], "Compare")
        self.assertEqual(out["listAfterDetail"], "Pick two · 1/2")
        self.assertIn("Arizona", out["secondBtn"])
        self.assertEqual(out["comparedIds"], ["arizona", "john-muir"])
        self.assertGreater(out["orderedIdsLen"], 3)
        self.assertIn("where=US-CO", out["bar1"]["backHref"])
        self.assertIn("sort=length-desc", out["bar1"]["backHref"])
        self.assertEqual(out["bar1"]["pos"], f"2 of {out['orderedIdsLen']}")
        self.assertFalse(out["phoneDetailOverflow"])
        self.assertEqual(out["bar2"]["pos"], f"3 of {out['orderedIdsLen']}")
        self.assertFalse(out["detourHasBar"])
        self.assertIn("where=US-CO", out["backSearch"])
        self.assertIn("sort=length-desc", out["backSearch"])
        if out["oneCount"] == 1:
            self.assertTrue(out["singleBar"]["hasBack"])
            self.assertFalse(out["singleBar"]["hasSteps"])


if __name__ == "__main__":
    unittest.main()
