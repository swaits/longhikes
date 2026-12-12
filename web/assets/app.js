/* Site script, served at /assets/app.js (deferred). Vanilla JS, no build step.

   1. Preferences: theme, length order and base map (saved in localStorage; applied
      early by prefs.js), and the theme menu in the header
   1b. Saved trails: the Save buttons, the count in the header (lh-saved in localStorage)
   1c. The Saved page (/saved/): the visitor's saved trails, or a list from a link
   2. Maps: .mapfig[data-map] figures. A frame is never empty: the page carries a static
      drawing of its tracks (olt/sketch.py). A moment after the page has loaded (idle, or
      after 500 ms at most), and never on a scroll, a touch, a key or focus, every map starts
      by itself: the script loads MapLibre (and the contour add-on) from the addresses on its
      own <script> tag, and fetches the figure's data
      from data-src (same origin). The live map opens on the same ground as the drawing
      (data-frame), and the drawing gives way to it once it has drawn the tracks. Where
      the base map cannot load, the drawing stays. A trail page's map (data-outdoor) is an
      outdoor map, with relief and contours, and a switch to the plain one.
   3. The filter bar (home, lists, places, Routes): search, filters, counts, sort, URL state, highlight
   4. Copy-credit buttons

   Every page works without this script: the list holds every trail and each map
   frame keeps its size, border and caption. */
(function () {
  'use strict';

  var root = document.documentElement;
  var SCRIPT = document.currentScript;  /* this tag: carries the map libraries' addresses (data-maplibre-js ...) */
  var darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
  var KM_PER_MI = 1.609344;
  var fmt = new Intl.NumberFormat('en-US');

  /* 1. Preferences ----------------------------------------------------------- */

  /* False once storage has refused a read or a write: the choices then last
     for this page only, and are not read back from storage. */
  var prefsKept = true;
  function readPref(key) {
    try { return localStorage.getItem(key); } catch (e) { prefsKept = false; return null; }
  }
  function writePref(key, value) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch (e) { prefsKept = false; /* storage blocked: the choice lasts for this page only */ }
  }

  function isDark() {
    var t = root.dataset.theme;
    return t ? t === 'dark' : darkQuery.matches;
  }
  function milesFirst() { return root.dataset.units !== 'km'; }

  function setTheme(value) {
    if (value === 'light' || value === 'dark') root.dataset.theme = value;
    else delete root.dataset.theme;
    writePref('lh-theme', value === 'light' || value === 'dark' ? value : null);
    document.dispatchEvent(new Event('olt:theme'));
  }

  function setUnits(value) {
    if (value === 'km') root.dataset.units = 'km';
    else delete root.dataset.units;
    writePref('lh-units', value === 'km' ? 'km' : null);
    syncRadios('input[name="units"]', value === 'km' ? 'km' : 'mi');
    document.dispatchEvent(new Event('olt:units'));
  }

  /* The base map of the trail maps: 'outdoor' (the default) or 'plain'. */
  function basemapChoice() { return root.dataset.basemap === 'plain' ? 'plain' : 'outdoor'; }

  function setBasemap(value) {
    if (value === 'plain') root.dataset.basemap = 'plain';
    else delete root.dataset.basemap;
    writePref('lh-basemap', value === 'plain' ? 'plain' : null);
    document.dispatchEvent(new Event('olt:basemap'));
  }

  function syncRadios(selector, value) {
    document.querySelectorAll(selector).forEach(function (input) { input.checked = input.value === value; });
  }

  function syncPrefControls() {
    syncRadios('input[name="theme"]', root.dataset.theme || 'auto');
    syncRadios('input[name="units"]', milesFirst() ? 'mi' : 'km');
  }

  /* Bring the page back in step with the stored choices, and the switches in
     step with the page. A page shown again by Back may be an old copy from the
     browser's cache, made before a choice changed on another page; and a browser
     may put a form's old values back after this script has run, without a change
     event. Another tab changing a choice comes here too (the storage event). */
  function resyncPrefs() {
    var theme = readPref('lh-theme');
    var units = readPref('lh-units') === 'km' ? 'km' : '';
    var basemap = readPref('lh-basemap') === 'plain' ? 'plain' : '';
    if (theme !== 'light' && theme !== 'dark') theme = '';
    if (prefsKept) {
      [['theme', theme], ['units', units], ['basemap', basemap]].forEach(function (pair) {
        if ((root.dataset[pair[0]] || '') === pair[1]) return;
        if (pair[1]) root.dataset[pair[0]] = pair[1];
        else delete root.dataset[pair[0]];
        document.dispatchEvent(new Event('olt:' + pair[0]));
      });
    }
    syncPrefControls();
  }

  syncPrefControls();
  window.addEventListener('pageshow', resyncPrefs);
  window.addEventListener('storage', function (e) {
    if (e.key === null || e.key === 'lh-theme' || e.key === 'lh-units' || e.key === 'lh-basemap') resyncPrefs();
  });
  document.querySelectorAll('input[name="theme"]').forEach(function (input) {
    input.addEventListener('change', function () { if (input.checked) setTheme(input.value); });
  });
  document.querySelectorAll('input[name="units"]').forEach(function (input) {
    input.addEventListener('change', function () { if (input.checked) setUnits(input.value); });
  });
  darkQuery.addEventListener('change', function () {
    if (!root.dataset.theme) document.dispatchEvent(new Event('olt:theme'));
  });

  /* The theme menu in the header: a <details> whose button shows the theme in
     use (by CSS, from html[data-theme]) and whose menu holds the three themes
     as radios. A choice made with the pointer, or Enter, closes it; the arrow
     keys move through the choices and leave it open. Escape, a press outside
     it, or the focus leaving it closes it too. */
  document.querySelectorAll('[data-theme-menu]').forEach(function (menu) {
    var summary = menu.querySelector('summary');
    var byPointer = false;
    function close(refocus) {
      if (!menu.open) return;
      menu.open = false;
      if (refocus) summary.focus();
    }
    menu.addEventListener('keydown', function (e) {
      byPointer = false;
      if (e.key === 'Escape' && menu.open) { e.preventDefault(); close(true); }
      else if (e.key === 'Enter' && e.target.name === 'theme') { e.preventDefault(); close(true); }
    });
    menu.querySelector('fieldset').addEventListener('pointerdown', function () { byPointer = true; });
    menu.addEventListener('change', function () {
      if (byPointer) close(true);
      byPointer = false;
    });
    menu.addEventListener('focusout', function (e) {
      if (e.relatedTarget && !menu.contains(e.relatedTarget)) close(false);
    });
    document.addEventListener('pointerdown', function (e) {
      if (menu.open && !menu.contains(e.target)) close(false);
    });
  });

  /* A length in both units, in the reader's order: "800 mi (1,287 km)". */
  function lengthText(km) {
    var k = fmt.format(km) + ' km';
    var m = fmt.format(Math.round(km / KM_PER_MI)) + ' mi';
    return milesFirst() ? m + ' (' + k + ')' : k + ' (' + m + ')';
  }

  /* Resolve a colour token (light-dark() included) to an rgb() string. */
  var probe = null;
  function token(name) {
    if (!probe) {
      probe = document.createElement('span');
      probe.hidden = true;
      document.body.appendChild(probe);
    }
    probe.style.color = 'var(' + name + ')';
    return getComputedStyle(probe).color;
  }

  /* 1b. Saved trails -----------------------------------------------------------
     The visitor's saved trails: their ids in the order saved, a JSON array in
     localStorage under lh-saved. Nothing leaves the browser. Every read and
     write is guarded: when storage is missing, blocked or full, the list is
     kept for this page only, and a note says so the first time a save cannot
     be kept. Ids that match no trail are ignored; a page that lists every
     trail (ol[data-every-trail]: home, /saved/) also drops them from storage.
     Each [data-save] button saves or unsaves its trail (aria-pressed); each
     [data-saved-count] shows how many are saved. A change made in another tab
     arrives by the storage event. Every change fires olt:saved. */

  var SAVED_KEY = 'lh-saved';
  var ID_FORM = /^[a-z0-9][a-z0-9-]{0,99}$/;
  var savedHere = null;  /* the list, while storage will not keep it */
  var everyTrail = null; /* id -> true, on a page that lists every trail */

  (function () {
    var all = document.querySelector('ol.entries[data-every-trail]');
    if (!all) return;
    everyTrail = {};
    all.querySelectorAll('.entry[data-id]').forEach(function (li) { everyTrail[li.dataset.id] = true; });
  })();

  /* Well-formed ids, each once, and where the page knows every trail, only
     trails that exist. */
  function cleanIds(ids) {
    var seen = {};
    return ids.filter(function (id) {
      if (typeof id !== 'string' || !ID_FORM.test(id) || seen[id]) return false;
      seen[id] = true;
      return !everyTrail || everyTrail[id] === true;
    });
  }

  function storedSaved() {
    var raw = null;
    try { raw = localStorage.getItem(SAVED_KEY); } catch (e) { return []; }
    try {
      var list = JSON.parse(raw || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function readSaved() {
    return savedHere ? savedHere.slice() : cleanIds(storedSaved());
  }

  /* Store the list; false when storage will not keep it. */
  function storeSaved(list) {
    try {
      if (list.length) localStorage.setItem(SAVED_KEY, JSON.stringify(list));
      else localStorage.removeItem(SAVED_KEY);
      return true;
    } catch (e) { return false; }
  }

  /* A note at the foot of the window, once a page, when a save cannot be kept.
     It is a live region from the start, so it is announced when filled. */
  var savedNote = document.createElement('p');
  savedNote.className = 'save-note';
  savedNote.setAttribute('role', 'status');
  document.body.appendChild(savedNote);
  var savedNoteShown = false;
  function sayNotKept() {
    if (savedNoteShown) return;
    savedNoteShown = true;
    savedNote.textContent = 'This browser is not keeping saved trails, so they last only while this page is open.';
    var clear = function () { savedNote.textContent = ''; };
    savedNote.addEventListener('click', clear);
    setTimeout(clear, 15000);
  }

  function syncSaved() {
    var list = readSaved();
    var on = {};
    list.forEach(function (id) { on[id] = true; });
    document.querySelectorAll('[data-save]').forEach(function (button) {
      var saved = on[button.dataset.save] === true;
      button.setAttribute('aria-pressed', saved ? 'true' : 'false');
      if (button.hasAttribute('title')) button.title = saved ? 'Saved' : 'Save';
      var word = button.querySelector('.save__word');
      if (word) word.textContent = saved ? 'Saved' : 'Save';
    });
    document.querySelectorAll('[data-saved-count]').forEach(function (count) {
      count.textContent = list.length ? String(list.length) : '';
      count.hidden = !list.length;
    });
    document.dispatchEvent(new CustomEvent('olt:saved', { detail: { ids: list } }));
  }

  function writeSaved(list) {
    list = cleanIds(list);
    if (storeSaved(list)) savedHere = null;
    else { savedHere = list.slice(); sayNotKept(); }
    syncSaved();
    return list;
  }

  function toggleSaved(id) {
    var list = readSaved();
    var i = list.indexOf(id);
    if (i === -1) list.push(id); else list.splice(i, 1);
    writeSaved(list);
  }

  /* The buttons are in the page from the start; one listener serves them all. */
  document.addEventListener('click', function (e) {
    var button = e.target.closest ? e.target.closest('[data-save]') : null;
    if (button) toggleSaved(button.dataset.save);
  });
  window.addEventListener('storage', function (e) {
    if (e.key !== SAVED_KEY && e.key !== null) return;
    savedHere = null;
    syncSaved();
  });
  /* A page shown again by Back from the browser's cache is an old copy: a trail
     may have been saved on another page since. */
  window.addEventListener('pageshow', function (e) { if (e.persisted) syncSaved(); });
  /* Here every trail is known: forget saved ids that match none (a trail
     taken off the site). Only those; the rest of the list is untouched. */
  if (everyTrail && !savedHere) {
    var stored = storedSaved();
    var kept = cleanIds(stored);
    if (kept.length !== stored.length) storeSaved(kept);
  }
  syncSaved();

  /* The short link to a saved list ---------------------------------------------
     Up to SAVED_READABLE_MAX trails the link names them (?t=id,id,...); with more it is
     ?s=<code>, which does not grow with the list. The code is a bit set over the trails'
     permanent numbers (trail-numbers.txt): bit N is 1 when trail N is in the list, packed
     into bytes with bit 0 the least significant bit of byte 0, trailing zero bytes dropped,
     written as base64url without padding after one version character, SAVED_CODE_VERSION.
     A later format takes another version character; this one is read for good. The order
     of a list is not kept. decode never throws: it gives null for a code it cannot read
     (wrong version, bad characters, impossible length) and otherwise the numbers, in
     ascending order. docs/schema.md describes it; test_short_links.py runs it under node. */
  /* short-codes:begin */
  var SAVED_READABLE_MAX = 10;
  var SAVED_CODE_VERSION = '1';
  var SavedCode = (function () {
    var ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    var MAX_CODE = 2000;
    function encode(numbers) {
      var top = -1;
      numbers.forEach(function (n) { if (n > top) top = n; });
      var bytes = [];
      for (var i = 0; i <= top >> 3; i++) bytes.push(0);
      numbers.forEach(function (n) { bytes[n >> 3] |= 1 << (n & 7); });
      var out = '';
      for (var j = 0; j < bytes.length; j += 3) {
        var b0 = bytes[j], b1 = j + 1 < bytes.length ? bytes[j + 1] : 0, b2 = j + 2 < bytes.length ? bytes[j + 2] : 0;
        var chunk = [b0 >> 2, ((b0 & 3) << 4) | (b1 >> 4), ((b1 & 15) << 2) | (b2 >> 6), b2 & 63];
        var keep = Math.min(bytes.length - j, 3) + 1;
        for (var k = 0; k < keep; k++) out += ALPHABET.charAt(chunk[k]);
      }
      return SAVED_CODE_VERSION + out;
    }
    function decode(code) {
      if (typeof code !== 'string' || code.length < 1 || code.length > MAX_CODE) return null;
      if (code.charAt(0) !== SAVED_CODE_VERSION) return null;
      var text = code.slice(1);
      if (text.length % 4 === 1) return null;
      var bytes = [], acc = 0, bits = 0;
      for (var i = 0; i < text.length; i++) {
        var v = ALPHABET.indexOf(text.charAt(i));
        if (v < 0) return null;
        acc = (acc << 6) | v;
        bits += 6;
        if (bits >= 8) { bits -= 8; bytes.push((acc >> bits) & 255); acc &= (1 << bits) - 1; }
      }
      var numbers = [];
      bytes.forEach(function (b, at) {
        for (var bit = 0; bit < 8; bit++) if (b & (1 << bit)) numbers.push(at * 8 + bit);
      });
      return numbers;
    }
    return { encode: encode, decode: decode };
  })();
  /* short-codes:end */

  /* 1c. The Saved page ---------------------------------------------------------
     /saved/ holds every trail's row, hidden (olt/saved.py). With no t= or s= in the
     address it shows the visitor's saved trails; with t=<id>,<id>,... or s=<code>
     (the short link above) it shows that list, marked as from a link, and changes nothing until "Save these".
     A link that holds the visitor's own list is shown as theirs. On their own
     list a trail they unsave stays in place, dimmed, so it can be saved again;
     trails saved meanwhile (in another tab) are added at the end. The map
     shows the trails listed; the link to the list is written out in full, to
     copy by hand or with the Copy link button (section 5). Runs before the
     maps start, so the map opens on the right trails. */

  function initSavedPage(page) {
    var title = page.querySelector('[data-saved-title]');
    var lede = page.querySelector('[data-saved-lede]');
    var from = page.querySelector('[data-saved-from]');
    var dropNote = page.querySelector('[data-saved-dropped]');
    var merged = page.querySelector('[data-saved-merged]');
    var share = page.querySelector('[data-saved-share]');
    var url = page.querySelector('[data-saved-url]');
    var empty = document.querySelector('[data-saved-empty]');
    var none = document.querySelector('[data-saved-none]');
    var listBox = document.querySelector('[data-saved-list]');
    var results = listBox.querySelector('.results');
    var total = results.querySelector('[data-saved-total]');
    var fig = listBox.querySelector('.mapfig[data-map]');
    var drawable = {};
    ((fig && fig.dataset.drawable) || '').split(' ').forEach(function (id) { if (id) drawable[id] = true; });
    var rows = {};
    results.querySelectorAll('.entry[data-id]').forEach(function (li) { rows[li.dataset.id] = li; });

    /* The trails' permanent numbers, from the build: the ids in number order, "-" for a retired one. */
    var idAt = (page.dataset.savedNumbers || '').split(' ');
    var numberOf = {};
    idAt.forEach(function (id, n) { if (id && id !== '-') numberOf[id] = n; });

    var params = new URLSearchParams(window.location.search);
    var shortLink = params.has('s');          /* ?s= wins over ?t= when both are there */
    var fromLink = shortLink || params.has('t');
    var linkIds = [];
    var dropped = 0;
    if (shortLink) {
      /* A number that is retired or unknown is ignored without a word; a code that cannot be
         read lists nothing, which the page says as "None of the trails in this link...". */
      var numbers = SavedCode.decode(params.get('s')) || [];
      numbers.forEach(function (n) {
        var id = idAt[n];
        if (id && rows.hasOwnProperty(id)) linkIds.push(id);
      });
    } else if (fromLink) {
      var seen = {};
      (params.get('t') || '').split(',').forEach(function (id) {
        id = id.trim().toLowerCase();
        if (!id || seen[id]) return;
        seen[id] = true;
        if (rows.hasOwnProperty(id)) linkIds.push(id); else dropped += 1;
      });
      var own = readSaved();
      if (linkIds.length && own.length === linkIds.length &&
          linkIds.every(function (id) { return own.indexOf(id) !== -1; })) {
        /* The visitor's own list: the address stops naming it, so that after a
           trail is unsaved a reload does not show the old list as someone's link. */
        fromLink = false;
        params.delete('t');
        params.delete('s');
        var rest = params.toString();
        window.history.replaceState(null, '', window.location.pathname + (rest ? '?' + rest : '') + window.location.hash);
      }
    }
    var shown = fromLink ? linkIds.slice() : readSaved();
    var mapOn = false;
    /* A short link does not keep the order the trails were saved in, so such a list opens
       A to Z, the page's usual order, and its rows carry no saved order. */
    var unordered = fromLink && shortLink;
    if (unordered) results.dataset.defaultSort = 'name';

    /* The link to a list of these ids: readable up to SAVED_READABLE_MAX, a short code after. */
    function linkTo(ids) {
      var query = '?t=' + ids.join(',');
      if (ids.length > SAVED_READABLE_MAX && ids.every(function (id) { return numberOf.hasOwnProperty(id); })) {
        query = '?s=' + SavedCode.encode(ids.map(function (id) { return numberOf[id]; }));
      }
      return window.location.origin + '/saved/' + query;
    }

    function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

    function render() {
      var own = readSaved();
      var ownSet = {};
      own.forEach(function (id) { ownSet[id] = true; });
      var view = fromLink ? (linkIds.length ? 'link' : 'none') : (shown.length ? 'own' : 'empty');
      var heading = fromLink ? 'A list from a link' : 'Saved trails';
      if (title.textContent !== heading) {
        var cut = document.title.indexOf(' · ');
        title.textContent = heading;
        document.title = heading + (cut === -1 ? '' : document.title.slice(cut));
      }
      lede.hidden = fromLink;
      from.hidden = view !== 'link';
      dropNote.hidden = !dropped;
      dropNote.textContent = dropped ? plural(dropped, 'trail', 'trails') + ' in the link ' +
        (dropped === 1 ? 'is not on this site, so it is' : 'are not on this site, so they are') + ' left out.' : '';
      empty.hidden = view !== 'empty';
      none.hidden = view !== 'none';
      listBox.hidden = view === 'empty' || view === 'none';

      var order = {};
      shown.forEach(function (id, i) { order[id] = i; });
      Object.keys(rows).forEach(function (id) {
        var li = rows[id];
        var listed = order.hasOwnProperty(id);
        li.hidden = !listed;
        if (listed && !unordered) li.dataset.order = String(order[id]); else delete li.dataset.order;
        li.classList.toggle('is-unsaved', view === 'own' && listed && !ownSet[id]);
      });
      var n = fromLink ? linkIds.length : own.length;
      total.innerHTML = '';
      var strong = document.createElement('strong');
      strong.textContent = String(n);
      total.appendChild(strong);
      total.appendChild(document.createTextNode(n === 1 ? ' trail' : ' trails'));

      var ids = fromLink ? linkIds : own;
      share.hidden = view === 'none' || !ids.length;
      url.textContent = linkTo(ids);

      var onMap = shown.filter(function (id) { return drawable[id]; });
      if (fig) fig.hidden = !onMap.length;
      return onMap;
    }

    var onMap = render();
    var mapIds = onMap.join(' ');
    /* The map starts only when it has a trail to draw. */
    if (fig && onMap.length) {
      fig.dataset.ids = mapIds;
      mapOn = true;
    } else if (fig) {
      fig.removeAttribute('data-map');
    }

    var mergeButton = page.querySelector('[data-saved-merge]');
    mergeButton.addEventListener('click', function () {
      var own = readSaved();
      var added = 0;
      linkIds.forEach(function (id) {
        if (own.indexOf(id) === -1) { own.push(id); added += 1; }
      });
      if (added) writeSaved(own);
      merged.textContent = added ? 'Added ' + plural(added, 'trail', 'trails') + ' to your saved trails.'
        : 'All of these were saved already.';
    });

    document.addEventListener('olt:saved', function (e) {
      if (!fromLink) {
        e.detail.ids.forEach(function (id) { if (shown.indexOf(id) === -1) shown.push(id); });
      }
      var ids = render();
      if (ids.length && fig && !mapOn) { window.location.reload(); return; }
      if (ids.length && ids.join(' ') !== mapIds) {
        mapIds = ids.join(' ');
        maps.forEach(function (m) { if (m.kind === 'overview') setVisible(m, ids); });
      }
      var select = results.querySelector('[data-sort-select]');
      applySortUI(results, select ? select.value : 'saved', false);
    });
  }

  var savedPage = document.querySelector('[data-saved-page]');
  if (savedPage) initSavedPage(savedPage);

  /* 2. Maps ------------------------------------------------------------------- */

  var STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

  /* The outdoor base map of a trail page: the style named by the figure's
     data-outdoor (web/assets/map/outdoor.json), with relief from its olt-dem
     elevation source and contour lines made in the browser by maplibre-contour
     (window.mlcontour, loaded after MapLibre on trail pages only). Each layer
     carries its own dark-theme paint (metadata "olt:dark") and its layout for
     a reader who puts km and m first (metadata "olt:km"); the contour steps for
     each unit are in the style's metadata "olt:contours". Relief and contours
     are extras: they stay hidden until the map is ready, so a slow or blocked
     elevation host never holds the map up, and their errors never fail it. */
  var ELEVATION = { 'olt-dem': true, 'olt-contours': true };
  var outdoorStyles = {};
  var demSource;

  function fetchOutdoor(url) {
    if (!outdoorStyles[url]) {
      outdoorStyles[url] = fetch(url, { credentials: 'same-origin' })
        .then(function (r) {
          if (!r.ok) throw new Error(r.status);
          return r.json();
        })
        .catch(function () { return null; });
    }
    return outdoorStyles[url];
  }

  /* One elevation tile source for the page, shared by the relief and the
     contours; null when the add-on is missing (relief only, then). */
  function contourSource(dem) {
    if (demSource !== undefined) return demSource;
    demSource = null;
    if (window.mlcontour && window.mlcontour.DemSource) {
      try {
        demSource = new window.mlcontour.DemSource({
          url: dem.tiles[0], encoding: dem.encoding, maxzoom: dem.maxzoom, worker: true, timeoutMs: 10000
        });
        demSource.setupMaplibre(window.maplibregl);
      } catch (e) { demSource = null; }
    }
    return demSource;
  }

  function contourUrl(base) {
    var opts = base.metadata['olt:contours'][milesFirst() ? 'ft' : 'm'];
    return demSource.contourProtocolUrl({ multiplier: opts.multiplier, thresholds: opts.thresholds });
  }

  function assign(target, values) {
    Object.keys(values).forEach(function (k) { target[k] = values[k]; });
    return target;
  }

  /* The style to hand MapLibre: the file in the reader's theme and units, its
     elevation tiles fetched through the add-on when it is here. */
  function outdoorStyle(base, hideElevation) {
    var style = JSON.parse(JSON.stringify(base));
    var dark = isDark();
    var km = !milesFirst();
    var dem = style.sources['olt-dem'];
    var contours = dem ? contourSource(dem) : null;
    if (contours) {
      dem.tiles = [contours.sharedDemProtocolUrl];
      style.sources['olt-contours'].tiles = [contourUrl(base)];
    } else {
      delete style.sources['olt-contours'];
      style.layers = style.layers.filter(function (layer) { return layer.source !== 'olt-contours'; });
    }
    style.layers.forEach(function (layer) {
      var meta = layer.metadata || {};
      if (dark && meta['olt:dark']) layer.paint = assign(layer.paint || {}, meta['olt:dark']);
      if (km && meta['olt:km']) layer.layout = assign(layer.layout || {}, meta['olt:km']);
      if (hideElevation && ELEVATION[layer.source]) layer.layout = assign(layer.layout || {}, { visibility: 'none' });
    });
    return style;
  }

  /* A theme or units change on a live outdoor map: the same metadata, set
     layer by layer (MapLibre skips a value that is already set). */
  function restyleOutdoor(map, base) {
    var dark = isDark();
    var km = !milesFirst();
    base.layers.forEach(function (layer) {
      if (!map.getLayer(layer.id)) return;
      var night = (layer.metadata || {})['olt:dark'] || {};
      var metric = (layer.metadata || {})['olt:km'] || {};
      Object.keys(night).forEach(function (prop) {
        map.setPaintProperty(layer.id, prop, dark ? night[prop] : (layer.paint || {})[prop]);
      });
      Object.keys(metric).forEach(function (prop) {
        map.setLayoutProperty(layer.id, prop, km ? metric[prop] : (layer.layout || {})[prop]);
      });
    });
  }

  function showElevation(map) {
    map.getStyle().layers.forEach(function (layer) {
      if (ELEVATION[layer.source]) map.setLayoutProperty(layer.id, 'visibility', 'visible');
    });
  }

  /* The Outdoor / Plain switch: a MapLibre control of two toggle buttons, top
     left, clear of the zoom buttons, the scale bar and the credits. */
  function basemapControl() {
    var box;
    function sync() {
      var choice = basemapChoice();
      box.querySelectorAll('button').forEach(function (b) {
        b.setAttribute('aria-pressed', b.dataset.basemap === choice ? 'true' : 'false');
      });
    }
    return {
      sync: sync,
      onAdd: function () {
        box = document.createElement('div');
        box.className = 'maplibregl-ctrl maplibregl-ctrl-group basemap-switch';
        box.setAttribute('role', 'group');
        box.setAttribute('aria-label', 'Base map');
        [['outdoor', 'Outdoor'], ['plain', 'Plain']].forEach(function (pair) {
          var b = document.createElement('button');
          b.type = 'button';
          b.dataset.basemap = pair[0];
          b.textContent = pair[1];
          b.addEventListener('click', function () { if (basemapChoice() !== pair[0]) setBasemap(pair[0]); });
          box.appendChild(b);
        });
        sync();
        return box;
      },
      onRemove: function () { if (box.parentNode) box.parentNode.removeChild(box); }
    };
  }

  function linesOf(feature) {
    var g = feature.geometry || {};
    if (g.type === 'LineString') return [g.coordinates];
    return g.type === 'MultiLineString' ? g.coordinates : [];
  }

  function pointsOf(feature) {
    var g = feature.geometry || {};
    if (g.type === 'Point') return [g.coordinates];
    return g.type === 'MultiPoint' ? g.coordinates : [];
  }

  function allCoords(feature) {
    var out = [];
    linesOf(feature).forEach(function (line) { line.forEach(function (p) { out.push(p); }); });
    pointsOf(feature).forEach(function (p) { out.push(p); });
    return out;
  }

  function bboxOf(fc) {
    if (fc.bbox && fc.bbox.length === 4) return fc.bbox;
    var b = [180, 90, -180, -90];
    fc.features.forEach(function (f) {
      allCoords(f).forEach(function (p) {
        if (p[0] < b[0]) b[0] = p[0];
        if (p[1] < b[1]) b[1] = p[1];
        if (p[0] > b[2]) b[2] = p[0];
        if (p[1] > b[3]) b[3] = p[1];
      });
    });
    return b;
  }

  function bboxOfFeature(feature) {
    var b = [180, 90, -180, -90];
    var seen = false;
    allCoords(feature).forEach(function (p) {
      seen = true;
      if (p[0] < b[0]) b[0] = p[0];
      if (p[1] < b[1]) b[1] = p[1];
      if (p[0] > b[2]) b[2] = p[0];
      if (p[1] > b[3]) b[3] = p[1];
    });
    return seen ? b : null;
  }

  /* A single sketch point has no span; give it about a county of ground. */
  function ensureSpan(bbox) {
    var b = bbox.slice();
    if (b[2] - b[0] < 0.02) { var cx = (b[0] + b[2]) / 2; b[0] = cx - 0.25; b[2] = cx + 0.25; }
    if (b[3] - b[1] < 0.02) { var cy = (b[1] + b[3]) / 2; b[1] = cy - 0.18; b[3] = cy + 0.18; }
    return b;
  }

  function mercY(lat) { return Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)); }
  function invMercY(y) { return (360 / Math.PI) * Math.atan(Math.exp(y)) - 90; }

  function dms(value, pos, neg) {
    var a = Math.abs(value);
    var d = Math.floor(a);
    var m = Math.round((a - d) * 60);
    if (m === 60) { d += 1; m = 0; }
    return d + '°' + (m < 10 ? '0' : '') + m + '′' + (value >= 0 ? pos : neg);
  }

  /* The ground a W x H frame shows when it fits bbox with pad pixels around it (Web Mercator,
     as MapLibre's fitBounds does). */
  function extentOf(bbox, W, H, pad) {
    var rad = Math.PI / 180;
    var cx = (bbox[0] + bbox[2]) / 2;
    var y0 = mercY(bbox[1]);
    var y1 = mercY(bbox[3]);
    var cy = (y0 + y1) / 2;
    var k = Math.min((W - 2 * pad) / Math.max((bbox[2] - bbox[0]) * rad, 1e-6),
                     (H - 2 * pad) / Math.max(y1 - y0, 1e-6));
    return { cx: cx, cy: cy, k: k, rad: rad,
             w: cx - W / 2 / k / rad, e: cx + W / 2 / k / rad, n: invMercY(cy + H / 2 / k), s: invMercY(cy - H / 2 / k) };
  }

  /* Lines on a plain graticule (Web Mercator), no tiles. Returns the drawn extent. */
  function drawFallback(host, fc, bbox, routeMain) {
    bbox = ensureSpan(bbox);
    var rect = host.getBoundingClientRect();
    var W = Math.max(Math.round(rect.width), 280);
    var H = Math.max(Math.round(rect.height), 180);
    var ext = extentOf(bbox, W, H, 28);
    var rad = ext.rad, cx = ext.cx, cy = ext.cy, k = ext.k;
    function x(lon) { return W / 2 + (lon - cx) * rad * k; }
    function y(lat) { return H / 2 - (mercY(lat) - cy) * k; }

    var span = Math.max(ext.e - ext.w, ext.n - ext.s);
    var step = [0.25, 0.5, 1, 2, 5, 10, 15].filter(function (s) { return span / s <= 9; })[0] || 20;
    var grat = '';
    for (var lon = Math.ceil(ext.w / step) * step; lon <= ext.e; lon += step) grat += 'M' + x(lon).toFixed(1) + ' 0V' + H;
    for (var lat = Math.ceil(ext.s / step) * step; lat <= ext.n; lat += step) grat += 'M0 ' + y(lat).toFixed(1) + 'H' + W;

    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    function path(cls, d, id) {
      var p = document.createElementNS(ns, 'path');
      p.setAttribute('class', cls);
      p.setAttribute('d', d);
      if (id) p.setAttribute('data-id', id);
      svg.appendChild(p);
    }
    path('fallback__grat', grat);
    var drawn = fc.features.filter(function (f) {
      return !(f.properties || {}).sketch;
    }).map(function (f) {
      var d = linesOf(f).map(function (line) {
        return 'M' + line.map(function (p) { return x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1); }).join('L');
      }).join('');
      var p = f.properties || {};
      var isRoute = p.kind === 'route' || (routeMain && p.role === 'main');
      var mod = p.role === 'alternate' ? ' fallback__line--alternate'
        : isRoute ? ' fallback__line--route' : '';
      return { d: d, mod: mod, id: p.id || '' };
    }).filter(function (l) { return l.d; });
    drawn.forEach(function (l) { path('fallback__casing', l.d, l.id); });
    drawn.forEach(function (l) { path('fallback__line' + l.mod, l.d, l.id); });
    fc.features.forEach(function (f) {
      var p = f.properties || {};
      var ringCls = 'fallback__ring' + ((p.kind === 'route' || routeMain) ? ' fallback__ring--route' : '');
      pointsOf(f).forEach(function (pt) {
        var c = document.createElementNS(ns, 'circle');
        c.setAttribute('class', ringCls);
        c.setAttribute('cx', x(pt[0]).toFixed(1));
        c.setAttribute('cy', y(pt[1]).toFixed(1));
        c.setAttribute('r', '4');
        if (p.id) c.setAttribute('data-id', p.id);
        svg.appendChild(c);
      });
    });
    host.replaceChildren(svg);
    return ext;
  }

  function webglAvailable() {
    try {
      var c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch (e) { return false; }
  }

  /* Night version of the Positron base map: invert lightness, keep hue. */
  var COLOR_PROPS = ['background-color', 'fill-color', 'fill-outline-color', 'line-color', 'text-color', 'text-halo-color'];
  var ctx2d = null;

  function parseColor(str) {
    if (typeof str !== 'string' || !/^(#|rgb|hsl)/i.test(str.trim())) return null;
    if (!ctx2d) ctx2d = document.createElement('canvas').getContext('2d');
    ctx2d.fillStyle = '#000';
    ctx2d.fillStyle = str;
    var v = ctx2d.fillStyle;
    var m;
    if (v.charAt(0) === '#') return [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16), 1];
    if ((m = v.match(/rgba?\(([^)]+)\)/))) {
      var parts = m[1].split(',').map(Number);
      return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
    }
    return null;
  }

  function toHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, h = 0, s = 0;
    if (max !== min) {
      var d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  }

  function nightColor(value, prop, layerId) {
    if (Array.isArray(value)) return value.map(function (v) { return nightColor(v, prop, layerId); });
    if (value && typeof value === 'object') {
      var out = {};
      Object.keys(value).forEach(function (k) { out[k] = nightColor(value[k], prop, layerId); });
      return out;
    }
    var c = parseColor(value);
    if (!c) return value;
    if (layerId === 'water') return 'hsla(205, 22%, 6%, ' + c[3] + ')';
    var hsl = toHsl(c[0], c[1], c[2]);
    var l = prop === 'text-color' ? 0.92 - hsl[2] * 0.55 : 0.07 + (1 - hsl[2]) * 0.55;
    return 'hsla(' + hsl[0].toFixed(0) + ', ' + (hsl[1] * 80).toFixed(0) + '%, ' + (l * 100).toFixed(1) + '%, ' + c[3] + ')';
  }

  function tintBasemap(map, originals) {
    var dark = isDark();
    map.getStyle().layers.forEach(function (layer) {
      if (layer.id.indexOf('olt-') === 0) return;
      COLOR_PROPS.forEach(function (prop) {
        var key = layer.id + '|' + prop;
        if (!(key in originals)) {
          try { originals[key] = map.getPaintProperty(layer.id, prop); } catch (e) { originals[key] = undefined; }
        }
        var orig = originals[key];
        if (orig === undefined) return;
        try { map.setPaintProperty(layer.id, prop, dark ? nightColor(orig, prop, layer.id) : orig); } catch (e) { /* no such property */ }
      });
    });
  }

  /* Track features carry no sketch property at all, so has/!has is the
     type-safe test (a != against true would compare boolean with null). */
  var NOT_SKETCH = ['!', ['has', 'sketch']];
  var IS_SKETCH = ['has', 'sketch'];

  function layerDefs(kind, routeMain) {
    if (kind === 'overview') {
      return [
        { id: 'olt-casing', color: '--casing', width: [3, 4, 9, 9], filter: NOT_SKETCH },
        { id: 'olt-hi', color: '--ink', width: [3, 7, 9, 11], filter: ['all', NOT_SKETCH, ['==', ['get', 'id'], '']] },
        { id: 'olt-hi-point', type: 'circle', stroke: '--ink', strokeWidth: 3, radius: [3, 5, 9, 9], filter: ['all', IS_SKETCH, ['==', ['get', 'id'], '']] },
        { id: 'olt-line', color: '--trail', width: [3, 1.6, 9, 4], filter: ['all', NOT_SKETCH, ['!=', ['get', 'kind'], 'route']], hit: true },
        { id: 'olt-route', color: '--route', width: [3, 1.6, 9, 4], dash: [1.6, 1.1], filter: ['all', NOT_SKETCH, ['==', ['get', 'kind'], 'route']], hit: true },
        { id: 'olt-sketch-points', type: 'circle', strokeByKind: true, strokeWidth: 2, radius: [3, 3, 9, 6], filter: IS_SKETCH, hit: true }
      ];
    }
    /* A trail page with no track: the map draws no layer at all. The start and the end are
       labelled markers (placeTermini in initMap), and nothing joins them. */
    if (kind === 'sketch') return [];
    return [
      { id: 'olt-casing', color: '--casing', width: [5, 4, 12, 8] },
      { id: 'olt-alt', color: '--trail', width: [5, 1.5, 12, 3], dash: [2, 1.6], filter: ['==', ['get', 'role'], 'alternate'] },
      { id: 'olt-main', color: routeMain ? '--route' : '--trail', width: [5, 2.5, 12, 5],
        dash: routeMain ? [2, 1.2] : null, filter: ['==', ['get', 'role'], 'main'] }
    ];
  }

  function circleStroke(def) {
    if (def.strokeByKind) return ['match', ['get', 'kind'], 'route', token('--route'), token('--trail')];
    return token(def.stroke || '--trail');
  }

  /* Trail lines go under the base map's labels, as on a printed map (and over
     the contour labels, which sit with their lines below the water). */
  function addLineLayers(map, fc, defs) {
    var firstLabel = map.getStyle().layers.filter(function (l) { return l.type === 'symbol' && !ELEVATION[l.source]; })[0];
    map.addSource('olt', { type: 'geojson', data: fc });
    defs.forEach(function (def) {
      var layer;
      if (def.type === 'circle') {
        layer = {
          id: def.id, type: 'circle', source: 'olt',
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], def.radius[0], def.radius[1], def.radius[2], def.radius[3]],
            'circle-color': token('--casing'),
            'circle-stroke-color': circleStroke(def),
            'circle-stroke-width': def.strokeWidth || 2
          }
        };
      } else {
        layer = {
          id: def.id,
          type: 'line',
          source: 'olt',
          layout: { 'line-join': 'round', 'line-cap': def.cap || (def.dash ? 'butt' : 'round') },
          paint: {
            'line-color': token(def.color),
            'line-width': ['interpolate', ['linear'], ['zoom'], def.width[0], def.width[1], def.width[2], def.width[3]]
          }
        };
        if (def.dash) layer.paint['line-dasharray'] = def.dash;
        if (def.opacity) layer.paint['line-opacity'] = def.opacity;
      }
      if (def.filter) layer.filter = def.filter;
      map.addLayer(layer, firstLabel && firstLabel.id);
    });
  }

  var maps = [];

  /* MapLibre's style and script, and the contour add-on on a trail page, are
     loaded when the first map starts, from the addresses on this script's own
     tag (layout.py). The scripts run in the order added (async = false), so the
     add-on finds MapLibre. Resolves when all have loaded or failed; a missing
     library is noticed by the map, not here. */
  var libsLoaded = null;
  function loadLibraries() {
    if (libsLoaded) return libsLoaded;
    var d = (SCRIPT && SCRIPT.dataset) || {};
    function done(el, resolve, before) {
      el.addEventListener('load', resolve);
      el.addEventListener('error', resolve);
      document.head.insertBefore(el, before || null);
    }
    var jobs = [];
    if (d.maplibreCss && !document.querySelector('link[data-maplibre-css]')) {
      jobs.push(new Promise(function (resolve) {
        var link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = d.maplibreCss;
        link.setAttribute('data-maplibre-css', '');
        /* Before the site's stylesheet, where the page used to carry it: the
           site's rules for the map's frame must win over MapLibre's. */
        done(link, resolve, document.head.querySelector('link[rel="stylesheet"]'));
      }));
    }
    [window.maplibregl ? '' : d.maplibreJs, window.mlcontour ? '' : d.contourJs].forEach(function (src) {
      if (!src) return;
      jobs.push(new Promise(function (resolve) {
        var script = document.createElement('script');
        script.src = src;
        script.async = false;
        done(script, resolve);
      }));
    });
    libsLoaded = Promise.all(jobs);
    return libsLoaded;
  }

  function initMap(fig) {
    var host = fig.querySelector('.map');
    var fallback = host.querySelector('.map__fallback');
    var status = host.querySelector('.map__status');
    var nw = fig.querySelector('.mapfig__corner--nw');
    var se = fig.querySelector('.mapfig__corner--se');
    var kind = fig.dataset.map;
    var routeMain = fig.dataset.route === 'yes';
    var defs = layerDefs(kind, routeMain);
    var onlyIds = (fig.dataset.ids || '').trim().split(/\s+/).filter(Boolean);
    var drawableSet = {};
    ((fig.dataset.drawable || fig.dataset.ids || '').trim().split(/\s+/).filter(Boolean)).forEach(function (id) {
      drawableSet[id] = true;
    });
    /* A trail page's map: fetch its outdoor style now, beside the track data. */
    var outdoorUrl = kind === 'overview' ? '' : (fig.dataset.outdoor || '');
    var entry = { kind: kind, fig: fig, browse: fig.closest('.browse'), map: null, fc: null, defs: defs, fallback: fallback,
                  visibleIds: onlyIds.length ? onlyIds : null, drawable: drawableSet, ready: false,
                  mapStarted: false, needsFit: false, fullBounds: null, boundsById: null,
                  isMapped: function (id) { return entry.boundsById ? !!entry.boundsById[id] : !!entry.drawable[id]; } };
    maps.push(entry);

    var bbox = (fig.dataset.bbox || '').split(',').map(Number);
    if (bbox.length !== 4 || bbox.some(isNaN)) bbox = null;
    /* The ground the static drawing shows, and the live map opens on with no padding of its own. */
    var frame = (fig.dataset.frame || '').split(',').map(Number);
    if (frame.length !== 4 || frame.some(isNaN)) frame = null;
    entry.frame = frame;
    /* A place page (data-place) is about its place: what its map settles on is the place's box. */
    entry.place = fig.hasAttribute('data-place');
    entry.initialIds = onlyIds.length ? onlyIds : null;

    /* The page's own drawing of the tracks (class map__sketch) stays until the live map has
       drawn its first frame. Until then nothing is redrawn over it. */
    function hasSketch() { return !!fallback.querySelector('.map__sketch'); }
    function say(text) {
      status.textContent = text;
      status.dataset.say = '1';
    }

    function corners(ext) {
      /* A wide map of Alaska reaches past 180°: name that longitude as the east one it is. */
      var wrap = function (lon) { return ((lon + 540) % 360) - 180; };
      if (nw) nw.textContent = dms(ext.n, 'N', 'S') + ' ' + dms(wrap(ext.w), 'E', 'W');
      if (se) se.textContent = dms(ext.s, 'N', 'S') + ' ' + dms(wrap(ext.e), 'E', 'W');
    }
    function sketchCorners() {
      if (!frame || !hasSketch()) return;
      var r = host.getBoundingClientRect();
      if (r.width && r.height) corners(extentOf(frame, r.width, r.height, 0));
      placeTermini();
    }

    /* The start and the end of a trail with no track: a dot and a label each, from the
       page's own list of them (.terminus-item: the record's places and positions). They sit
       over the drawing and over the live map alike, and are text for screen readers in that
       list, so the layer is hidden from them. A northern end's label goes above its dot, a
       southern one's below, and each is kept inside the frame. */
    var termini = [];
    var terminiLayer = host.querySelector('.map__termini');
    if (terminiLayer) {
      Array.prototype.forEach.call(fig.querySelectorAll('.terminus-item'), function (li) {
        var el = document.createElement('div');
        el.className = 'terminus terminus--' + li.dataset.role;
        var dot = document.createElement('span');
        dot.className = 'terminus__dot';
        var label = document.createElement('span');
        label.className = 'terminus__label';
        label.textContent = li.dataset.label;
        el.appendChild(dot);
        el.appendChild(label);
        terminiLayer.appendChild(el);
        termini.push({ el: el, label: label, lon: Number(li.dataset.lon), lat: Number(li.dataset.lat) });
      });
    }
    function placeTermini() {
      if (!termini.length) return;
      var r = host.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var W = r.width, H = r.height;
      var ext = entry.ready && entry.map ? null : (frame ? extentOf(frame, W, H, 0) : null);
      var xy = termini.map(function (t) {
        if (ext) return { x: W / 2 + (t.lon - ext.cx) * ext.rad * ext.k, y: H / 2 - (mercY(t.lat) - ext.cy) * ext.k };
        var p = entry.map.project([t.lon, t.lat]);
        return { x: p.x, y: p.y };
      });
      /* Each label goes above or below its dot, as far as possible outward (the northern end's
         above, the southern end's below), kept inside the frame, and never over the other label
         or the other dot: the four ways of placing two labels are scored and the best one used. */
      var HALF = 13;
      var boxes = termini.map(function (t, i) {
        var w = t.label.offsetWidth, h = t.label.offsetHeight, p = xy[i];
        var x0 = p.x - w / 2;
        var dx = x0 < 8 ? 8 - x0 : (x0 + w > W - 8 ? (W - 8) - (x0 + w) : 0);
        return { w: w, h: h, dx: dx, left: x0 + dx };
      });
      function rect(i, above) {
        var b = boxes[i], p = xy[i];
        var top = above ? p.y - HALF - b.h : p.y + HALF;
        return { l: b.left, r: b.left + b.w, t: top, b: top + b.h };
      }
      function overlap(a, c) {
        var w = Math.min(a.r, c.r) - Math.max(a.l, c.l), h = Math.min(a.b, c.b) - Math.max(a.t, c.t);
        return w > 0 && h > 0 ? w * h : 0;
      }
      function dotBox(i) { return { l: xy[i].x - 10, r: xy[i].x + 10, t: xy[i].y - 10, b: xy[i].y + 10 }; }
      function cost(sides) {
        var c = 0;
        var rs = sides.map(function (above, i) { return rect(i, above); });
        rs.forEach(function (r, i) {
          c += Math.max(0, 4 - r.t) * 40 + Math.max(0, r.b - (H - 4)) * 40;
          xy.forEach(function (_, j) { if (j !== i) c += overlap(r, dotBox(j)) * 20; });
          if (i > 0) c += overlap(r, rs[0]) * 20;
        });
        return c;
      }
      var outward = xy.length > 1 && xy[1].y < xy[0].y ? [false, true] : [true, false];
      var choices = xy.length === 1 ? [[true], [false]]
        : [outward, [!outward[0], !outward[1]], [true, true], [false, false]];
      var best = choices[0], bestCost = Infinity;
      choices.forEach(function (c) {
        var k = cost(c);
        if (k < bestCost) { best = c; bestCost = k; }
      });
      termini.forEach(function (t, i) {
        var p = xy[i];
        t.el.style.transform = 'translate(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px)';
        t.el.classList.toggle('terminus--above', best[i]);
        t.el.classList.toggle('terminus--below', !best[i]);
        t.label.style.setProperty('--dx', boxes[i].dx.toFixed(1) + 'px');
      });
    }
    entry.placeTermini = placeTermini;
    function redrawFallback() {
      if (hasSketch()) { sketchCorners(); return; }
      if (!entry.ready && entry.fc) {
        corners(drawFallback(fallback, entry.fc, bbox || bboxOf(entry.fc), routeMain));
        if (entry.visibleIds) setVisible(entry, entry.visibleIds);
      }
    }
    function fail(reason) {
      if (entry.ready) return;
      host.dataset.state = 'fallback';
      say('Base map unavailable (' + reason + '). ' +
        (kind === 'sketch' ? 'The start and end are drawn on a plain ground.' : 'The track is drawn on a plain ground.'));
    }

    /* Until the map starts the frame holds its size and its drawing (the page's own, or one
       made from the data); the page loads nothing more for it. */
    sketchCorners();
    var dataReady = null;
    function fetchData() {
      return fetch(fig.dataset.src, { credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      })
      .then(function (fc) {
        entry.fc = fc;
        bbox = bbox || bboxOf(fc);
        entry.fullBounds = bbox.slice();
        if (kind === 'overview') {
          entry.boundsById = {};
          fc.features.forEach(function (f) {
            var id = (f.properties || {}).id;
            var fb = id && bboxOfFeature(f);
            if (!fb) return;
            var prev = entry.boundsById[id];
            entry.boundsById[id] = prev
              ? [Math.min(prev[0], fb[0]), Math.min(prev[1], fb[1]), Math.max(prev[2], fb[2]), Math.max(prev[3], fb[3])]
              : fb;
          });
        }
        redrawFallback();
        if (entry.browse && entry.browse._updateCoverage) entry.browse._updateCoverage();
        return fc;
      })
      .catch(function () {
        host.dataset.state = 'error';
        say('The track data did not load. Downloads on this page are unaffected.');
        return null;
      });
    }

    var resizeTimer;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(redrawFallback, 150);
    });

    /* The MapLibre half of the map. begin() (below) fetches the data, which
       draws the fallback, and loads MapLibre in the same breath; this part
       runs once MapLibre has loaded. If it never arrives the fallback drawing
       stays and fail() says why. */
    function startMapLibre() {
      if (!window.maplibregl) { dataReady.then(function (fc) { if (fc) fail('the map library did not load'); }); return; }
      if (!webglAvailable()) { dataReady.then(function (fc) { if (fc) fail('WebGL is off in this browser'); }); return; }
      var timer = setTimeout(function () { fail('tiles did not load'); }, 15000);
      if (outdoorUrl) fetchOutdoor(outdoorUrl).then(function (base) { createMap(base, timer); });
      else createMap(null, timer);
    }

    /* base: the outdoor style of a trail map, or null for a map with the plain
       style only (the overview maps, or when the style file did not load). */
    function createMap(base, timer) {
      var current = base && basemapChoice() === 'outdoor' ? 'outdoor' : 'plain';
      var contourMiles = milesFirst();  /* the units the contour tiles are made in */
      var settled = false;              /* the current style is loaded and dressed */
      var styleGen = 0;
      var switcher = null;
      var options = {
        container: host.querySelector('.map__canvas'),
        style: current === 'outdoor' ? outdoorStyle(base, true) : STYLE_URL,
        attributionControl: { compact: true },
        cooperativeGestures: true,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false
      };
      if (frame) {
        /* The ground the page's drawing shows, fitted with no padding of its own: the track
           does not move when the live map takes over. */
        options.bounds = [[frame[0], frame[1]], [frame[2], frame[3]]];
        options.fitBoundsOptions = { padding: 0 };
      } else if (bbox) {
        options.bounds = [[bbox[0], bbox[1]], [bbox[2], bbox[3]]];
        options.fitBoundsOptions = { padding: 32 };
      }
      var startedHidden = !host.clientWidth || !host.clientHeight;
      var map = new maplibregl.Map(options);
      entry.map = map;
      map.touchZoomRotate.disableRotation();
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      var scale = new maplibregl.ScaleControl({ unit: milesFirst() ? 'imperial' : 'metric', maxWidth: 110 });
      map.addControl(scale, 'bottom-left');
      document.addEventListener('olt:units', function () {
        scale.setUnit(milesFirst() ? 'imperial' : 'metric');
        if (settled && current === 'outdoor') restyle();
      });

      /* A narrow frame has no room for the open attribution beside the scale
         bar; keep it behind its button there, resizing included. */
      function collapseAttribution() {
        if (host.clientWidth >= 560) return;
        host.querySelectorAll('.maplibregl-ctrl-attrib').forEach(function (el) {
          el.classList.remove('maplibregl-compact-show');
          el.removeAttribute('open');
        });
      }
      map.on('resize', collapseAttribution);

      var originals = {};
      map.on('error', function (e) {
        if (e && e.sourceId && ELEVATION[e.sourceId]) return;  /* no relief or contours here: the map stands */
        if (!map.isStyleLoaded()) fail('the map style did not load');
      });

      /* The outdoor style in the reader's theme and units; contour tiles are
         remade only when the units change. */
      function restyle() {
        restyleOutdoor(map, base);
        var source = map.getSource('olt-contours');
        if (source && demSource && contourMiles !== milesFirst()) {
          contourMiles = milesFirst();
          source.setTiles([contourUrl(base)]);
        }
      }

      /* A freshly loaded base map: the theme, then the trail on top. */
      function dress() {
        if (current === 'plain') {
          originals = {};
          tintBasemap(map, originals);
        } else {
          restyle();
        }
        addLineLayers(map, entry.fc, defs);
      }

      var styleReady = new Promise(function (resolve) { map.on('load', resolve); });
      Promise.all([dataReady, styleReady]).then(function (results) {
        var fc = results[0];
        if (!fc) return;
        clearTimeout(timer);
        dress();
        if (host.clientWidth && host.clientHeight) {
          if (startedHidden) {
            map.resize();
            if (frame) map.fitBounds([[frame[0], frame[1]], [frame[2], frame[3]]], { padding: 0, animate: false });
          }
        } else {
          entry.needsFit = true;
        }
        if (!bbox) {
          bbox = bboxOf(fc);
          entry.fullBounds = bbox.slice();
          map.fitBounds([[bbox[0], bbox[1]], [bbox[2], bbox[3]]], { padding: 32, animate: false });
        }
        entry.ready = true;
        settled = true;
        placeTermini();
        /* The live map shows (and the drawing gives way, in the CSS) once it has drawn its first
           frame with the tracks: the base map fills in behind a track that holds still. */
        var shown = false;
        function reveal() {
          if (shown) return;
          shown = true;
          host.dataset.state = 'ready';
          status.textContent = '';
          delete status.dataset.say;
        }
        /* Once the tracks' source is loaded and the map has drawn a frame since: the base map
           is still filling in, and the tracks it draws are where the drawing's were. */
        function trackDrawn() {
          if (!map.isSourceLoaded('olt')) return;
          map.off('sourcedata', trackDrawn);
          map.once('render', reveal);
          map.triggerRepaint();
        }
        map.on('sourcedata', trackDrawn);
        trackDrawn();
        setTimeout(reveal, 2500);
        collapseAttribution();
        if (entry.visibleIds) setVisible(entry, entry.visibleIds);
        if (kind === 'overview') wireOverview(entry, map, defs);
        entry.onShow = function (immediate) {
          if (!entry.ready) { redrawFallback(); return; }
          if (!entry.map || !host.clientWidth || !host.clientHeight) return;
          entry.map.resize();
          if (entry.kind === 'overview') {
            var ids = entry.visibleIds || entry.initialIds || Object.keys(entry.boundsById || {});
            fitToVisible(entry, ids, immediate || entry.needsFit);
            entry.needsFit = false;
          } else if (bbox) {
            var target = entry.frame || bbox;
            entry.map.fitBounds([[target[0], target[1]], [target[2], target[3]]],
              { padding: entry.frame ? 0 : 32, animate: false });
          }
          reveal();
        };
        if (current === 'outdoor') showElevation(map);
        if (base) {
          switcher = basemapControl();
          map.addControl(switcher, 'top-left');
          /* The choice may have changed while the map was loading (another tab,
             or Back): the change event came before the map was ready to follow it. */
          applyBasemap();
        }
        mapCorners();
      });

      /* Outdoor <-> Plain. setStyle drops every added layer, so the trail is
         drawn again on the new style, with the theme, the units and the
         visible-ids filter; the camera stays where the reader left it. */
      function applyBasemap() {
        if (switcher) switcher.sync();
        var want = base && basemapChoice() === 'outdoor' ? 'outdoor' : 'plain';
        if (!entry.ready || want === current) return;
        current = want;
        settled = false;
        var gen = ++styleGen;
        if (want === 'outdoor') contourMiles = milesFirst();
        map.setStyle(want === 'outdoor' ? outdoorStyle(base, false) : STYLE_URL, { diff: false });
        map.once('style.load', function () {
          if (gen !== styleGen) return;  /* a later switch replaced this style */
          dress();
          if (entry.visibleIds) setVisible(entry, entry.visibleIds);
          settled = true;
        });
      }
      if (base) document.addEventListener('olt:basemap', applyBasemap);

      function mapCorners() {
        var b = map.getBounds();
        corners({ w: b.getWest(), e: b.getEast(), n: b.getNorth(), s: b.getSouth() });
      }
      map.on('moveend', function () { if (entry.ready) mapCorners(); });
      if (termini.length) {
        map.on('move', placeTermini);
        map.on('resize', placeTermini);
        map.on('load', placeTermini);
      }
      document.addEventListener('olt:theme', function () {
        if (!entry.ready || !settled) return;  /* a style still loading is dressed in the new theme */
        if (current === 'outdoor') restyle();
        else tintBasemap(map, originals);
        defs.forEach(function (def) {
          if (def.type === 'circle') {
            map.setPaintProperty(def.id, 'circle-color', token('--casing'));
            map.setPaintProperty(def.id, 'circle-stroke-color', circleStroke(def));
          } else {
            map.setPaintProperty(def.id, 'line-color', token(def.color));
          }
        });
      });
    }

    /* Start this map: the data, the base map's style and the libraries all
       load now, side by side. Once only. */
    function begin() {
      if (entry.mapStarted) return;
      entry.mapStarted = true;
      if (outdoorUrl) fetchOutdoor(outdoorUrl);
      dataReady = dataReady || fetchData();
      loadLibraries().then(startMapLibre);
    }

    /* When: every map starts by itself, once, a moment after the page has loaded: when the browser
       is idle, or after 500 ms at most. Where the map sits, how big the screen is, and whether the
       visitor scrolls, touches, types or does nothing make no difference. The drawing in the frame
       holds the place of the map until its first frame is drawn. */
    function afterLoad(fn) {
      if (document.readyState === 'complete') fn();
      else window.addEventListener('load', fn, { once: true });
    }
    afterLoad(function () {
      if (window.requestIdleCallback) requestIdleCallback(begin, { timeout: 500 });
      else setTimeout(begin, 100);
    });
    /* A frame the page came without a drawing for (the saved trails, known only here) is drawn
       from the data as soon as this script has it. */
    if (!hasSketch()) dataReady = fetchData();
  }

  function entryFor(id) {
    return document.querySelector('.entry[data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
  }

  function highlight(id) {
    maps.forEach(function (m) {
      if (!m.map || !m.ready) return;
      if (m.map.getLayer('olt-hi')) m.map.setFilter('olt-hi', ['all', NOT_SKETCH, ['==', ['get', 'id'], id || '']]);
      if (m.map.getLayer('olt-hi-point')) m.map.setFilter('olt-hi-point', ['all', IS_SKETCH, ['==', ['get', 'id'], id || '']]);
    });
    document.querySelectorAll('.entry.is-highlit').forEach(function (li) { li.classList.remove('is-highlit'); });
    if (id) {
      var li = entryFor(id);
      if (li) li.classList.add('is-highlit');
    }
  }

  function wireOverview(entry, map, defs) {
    var popup = new maplibregl.Popup({ closeButton: true, maxWidth: '18rem' });
    /* The trail the open popup is about, so that it closes when the filters
       leave that trail out, and its length follows the units. */
    var shown = null;
    var selectedId = '';
    popup.on('close', function () {
      shown = null;
      if (selectedId) { selectedId = ''; highlight(''); }
    });
    entry.closePopupUnless = function (set) { if (shown && !set[shown.id]) popup.remove(); };
    document.addEventListener('olt:units', function () { if (shown) shown.meta.textContent = shown.text(); });
    var hitIds = defs.filter(function (d) { return d.hit; }).map(function (d) { return d.id; });

    /* Squared distance, in pixels, from the point (px, py) to the segment a-b. */
    function segDist2(px, py, a, b) {
      var dx = b.x - a.x, dy = b.y - a.y;
      var len2 = dx * dx + dy * dy;
      var t = len2 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2)) : 0;
      var cx = a.x + t * dx - px, cy = a.y + t * dy - py;
      return cx * cx + cy * cy;
    }
    function partDist2(px, py, coords, isLine) {
      var pts = coords.map(function (c) { return map.project(c); });
      if (!isLine || pts.length < 2) {
        return pts.reduce(function (m, q) { return Math.min(m, (q.x - px) * (q.x - px) + (q.y - py) * (q.y - py)); }, Infinity);
      }
      var best = Infinity;
      for (var i = 1; i < pts.length; i++) best = Math.min(best, segDist2(px, py, pts[i - 1], pts[i]));
      return best;
    }
    /* Squared pixel distance from the pointer to a feature's geometry. */
    function featureDist2(px, py, g) {
      if (!g) return Infinity;
      if (g.type === 'Point') return partDist2(px, py, [g.coordinates], false);
      if (g.type === 'MultiPoint') return partDist2(px, py, g.coordinates, false);
      if (g.type === 'LineString') return partDist2(px, py, g.coordinates, true);
      if (g.type === 'MultiLineString') {
        return g.coordinates.reduce(function (m, part) { return Math.min(m, partDist2(px, py, part, true)); }, Infinity);
      }
      return Infinity;
    }
    /* The tracks and markers within a few pixels of the pointer (a few more for a finger than for a
       mouse; a track is only about 1.6 px wide), and the nearest one: so that a click or tap close
       to a track opens that trail, not only a click exactly on the line. */
    function nearestFeature(e) {
      var coarse = (e.originalEvent && (e.originalEvent.pointerType === 'touch' || e.originalEvent.type === 'touchend')) ||
        (window.matchMedia && matchMedia('(pointer: coarse)').matches);
      var pad = coarse ? 14 : 6;
      var layers = hitIds.filter(function (id) { return map.getLayer(id); });
      if (!layers.length) return null;
      var x = e.point.x, y = e.point.y;
      var found = map.queryRenderedFeatures([[x - pad, y - pad], [x + pad, y + pad]], { layers: layers });
      var best = null, bestD = Infinity;
      found.forEach(function (f) {
        var d = featureDist2(x, y, f.geometry);
        if (d < bestD) { best = f; bestD = d; }
      });
      return best && bestD <= pad * pad ? best : null;
    }
    var overId = '';
    map.on('mousemove', function (e) {
      var f = nearestFeature(e);
      var id = f ? f.properties.id : '';
      map.getCanvas().style.cursor = f ? 'pointer' : '';
      if (id !== overId) { overId = id; highlight(id || selectedId); }
    });
    map.on('mouseout', function () {
      map.getCanvas().style.cursor = '';
      if (overId) { overId = ''; highlight(selectedId); }
    });
    map.on('click', function (e) {
      var hit = nearestFeature(e);
      if (!hit) return;
      e.features = [hit];
      var p = e.features[0].properties;
      var href = '/trails/' + encodeURIComponent(p.id) + '/';
      var box = document.createElement('div');
      var a = document.createElement('a');
      a.href = href;
      a.textContent = p.name;
      var meta = document.createElement('p');
      var text = function () { return lengthText(Number(p.length_km)) + (p.kind === 'route' ? ' · Route' : ''); };
      meta.textContent = text();
      box.appendChild(a);
      box.appendChild(meta);
      if (p.sketch) {
        var g = e.features[0].geometry || {};
        var pointOnly = (g.type === 'MultiPoint' && g.coordinates.length === 1) || g.type === 'Point';
        var note = document.createElement('p');
        note.textContent = pointOnly
          ? 'No GPX here. The marker only shows where it starts and ends; it is not the trail\u2019s path.'
          : 'No GPX here. The markers only show where it starts and ends; they are not the trail\u2019s path.';
        box.appendChild(note);
      }
      var action = document.createElement('p');
      action.className = 'map-popup__action';
      var detail = document.createElement('a');
      detail.href = href;
      detail.textContent = 'Trail details \u2192';
      action.appendChild(detail);
      box.appendChild(action);
      selectedId = p.id;
      highlight(p.id);
      popup.setLngLat(e.lngLat).setDOMContent(box).addTo(map);
      shown = { id: p.id, meta: meta, text: text };
    });
  }

  /* Fit the overview map to the lines still shown; when every line is shown
     again that is the full extent the map opened at. */
  function fitToVisible(entry, ids, immediate) {
    var map = entry.map;
    if (!map || !entry.ready || entry.kind !== 'overview' || !entry.boundsById) return;
    var union = null;
    var shown = 0;
    var total = Object.keys(entry.boundsById).length;
    ids.forEach(function (id) {
      var b = entry.boundsById[id];
      if (!b) return;
      shown += 1;
      union = union
        ? [Math.min(union[0], b[0]), Math.min(union[1], b[1]), Math.max(union[2], b[2]), Math.max(union[3], b[3])]
        : b.slice();
    });
    if (!union) return;
    var target = shown >= total && entry.fullBounds ? entry.fullBounds : union;
    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var padding = 32;
    /* The trails the page opened on are the ground its drawing shows: that view needs no move. */
    var first = entry.initialIds || Object.keys(entry.boundsById);
    var same = ids.length === first.length && ids.every(function (id) { return first.indexOf(id) !== -1; });
    /* The list of a place page holds trails the map cannot draw (no track, no known start or end), and
       the trails the map drew are the page's own data-ids. The same trails drawn is the same view. */
    if (!same && (entry.place || !entry.initialIds)) {
      var drawn = function (list) { return list.filter(function (id) { return entry.boundsById[id]; }); };
      var now = drawn(ids), then = drawn(first);
      same = now.length === then.length && now.every(function (id) { return then.indexOf(id) !== -1; });
    }
    if (entry.frame && same) { target = entry.frame; padding = 0; }
    map.fitBounds([[target[0], target[1]], [target[2], target[3]]],
      { padding: padding, maxZoom: 11, animate: !reduceMotion && !immediate });
  }

  function setVisible(entry, ids) {
    entry.visibleIds = ids;
    var set = {};
    ids.forEach(function (id) { set[id] = true; });
    /* Without the base map, the plain drawing is redrawn on the tracks still
       shown, so the map shows what the filters leave at a useful scale. */
    if (!entry.ready && entry.fc && entry.kind === 'overview') {
      var sub = entry.fc.features.filter(function (f) { return set[(f.properties || {}).id]; });
      var whole = sub.length === entry.fc.features.length;
      /* The page's own drawing stands while the filters leave the trails it opened on. */
      var opened = entry.initialIds ? entry.initialIds.length : Object.keys(entry.boundsById || {}).length;
      var onSketch = entry.fallback.querySelector('.map__sketch');
      if (onSketch && sub.length === opened) { sub = []; }
      if (sub.length) drawFallback(entry.fallback, whole ? entry.fc : { type: 'FeatureCollection', features: sub },
        whole && entry.fullBounds ? entry.fullBounds : bboxOf({ features: sub }), false);
    }
    entry.fallback.querySelectorAll('[data-id]').forEach(function (path) {
      path.style.display = set[path.getAttribute('data-id')] ? '' : 'none';
    });
    var map = entry.map;
    if (!map || !entry.ready) return;
    if (entry.closePopupUnless) entry.closePopupUnless(set);
    var inSet = ['in', ['get', 'id'], ['literal', ids]];
    entry.defs.forEach(function (def) {
      if (def.id.indexOf('olt-hi') === 0) return;
      map.setFilter(def.id, def.filter ? ['all', def.filter, inSet] : inSet);
    });
    if (entry.fig && entry.fig.offsetParent !== null) {
      fitToVisible(entry, ids);
    } else {
      entry.needsFit = true;
    }
  }

  /* Each map starts by itself shortly after the page has loaded (initMap). The
     finder and the other controls below never wait for a map. */
  document.querySelectorAll('.mapfig[data-map]').forEach(initMap);

  /* near:begin — pure, with no page: web/tests/test_near.py runs this under node.
     Distance from a position to each trail, over the geometry the overview map draws
     (/data/overview.geojson): for a trail with a track, every point of the track as drawn (simplified
     to about 750 m), reached along its lines; for a trail with no track, the points of its sketch
     (its start and its end). A trail the file does not hold has no position. */
  var Near = (function () {
    var EARTH_KM = 6371.0088;
    function vec(lon, lat) {
      var a = lon * Math.PI / 180, b = lat * Math.PI / 180, c = Math.cos(b);
      return [c * Math.cos(a), c * Math.sin(a), Math.sin(b)];
    }
    function dot(u, v) { return u[0] * v[0] + u[1] * v[1] + u[2] * v[2]; }
    function cross(u, v) { return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; }
    function len(u) { return Math.sqrt(dot(u, u)); }
    function angle(u, v) { return Math.atan2(len(cross(u, v)), dot(u, v)); }

    /* The angle (radians) from p to the nearest point of the great-circle arc a to b. */
    function toArc(p, a, b) {
      var n = cross(a, b), nn = len(n);
      if (nn < 1e-12) return angle(p, a);
      n = [n[0] / nn, n[1] / nn, n[2] / nn];
      var pn = dot(p, n);
      var c = [p[0] - pn * n[0], p[1] - pn * n[1], p[2] - pn * n[2]], cn = len(c);
      if (cn > 1e-12) {
        c = [c[0] / cn, c[1] / cn, c[2] / cn];
        if (dot(cross(a, c), n) >= 0 && dot(cross(c, b), n) >= 0) return angle(p, c);
      }
      return Math.min(angle(p, a), angle(p, b));
    }

    /* The shapes of a FeatureCollection, by trail id: {points: [vec], lines: [[vec]]}. */
    function shapesOf(fc) {
      var out = {};
      ((fc && fc.features) || []).forEach(function (f) {
        var p = f.properties || {}, g = f.geometry || {};
        if (!p.id) return;
        var shape = out[p.id] || (out[p.id] = { points: [], lines: [] });
        function line(coords) { return coords.map(function (c) { return vec(c[0], c[1]); }); }
        if (p.sketch) {
          /* a sketch's dotted line is not the trail; its points are */
          if (g.type === 'MultiPoint') g.coordinates.forEach(function (c) { shape.points.push(vec(c[0], c[1])); });
        } else if (g.type === 'LineString') shape.lines.push(line(g.coordinates));
        else if (g.type === 'MultiLineString') g.coordinates.forEach(function (l) { shape.lines.push(line(l)); });
      });
      return out;
    }

    /* Kilometres from a position to the nearest point of one shape, or null for a shape with none. */
    function kmTo(shape, lon, lat) {
      var p = vec(lon, lat), best = Infinity;
      shape.points.forEach(function (v) { best = Math.min(best, angle(p, v)); });
      shape.lines.forEach(function (l) {
        if (l.length === 1) best = Math.min(best, angle(p, l[0]));
        for (var i = 1; i < l.length; i++) best = Math.min(best, toArc(p, l[i - 1], l[i]));
      });
      return best === Infinity ? null : best * EARTH_KM;
    }

    /* {id: km} for every shape that has a point. */
    function distances(shapes, lon, lat) {
      var out = {};
      Object.keys(shapes).forEach(function (id) {
        var km = kmTo(shapes[id], lon, lat);
        if (km !== null) out[id] = km;
      });
      return out;
    }

    /* Order two rows ({km: number or null, name}): the nearer first; a row with no position last. */
    function compare(a, b) {
      if (a.km === null || b.km === null) {
        if (a.km === null && b.km === null) return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
        return a.km === null ? 1 : -1;
      }
      return a.km - b.km || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    }

    return { kmTo: kmTo, shapesOf: shapesOf, distances: distances, compare: compare };
  })();
  /* near:end */

  /* 2b. Sorting every list of trails -----------------------------------------
     The same orders as facets.SORTS in Python, over the rows' data-*
     attributes. The "Sort by" select is the one control for keyboard and
     screen-reader users (the column-head buttons are aria-hidden pointer
     shortcuts that always agree with it); each new order is announced in
     the [data-sort-status] live region. ?sort=<key> is written with
     replaceState when the order is not the page's default, and honoured
     on load and on back/forward. */

  var SORT_KEYS = { 'name': 1, 'name-desc': 1, 'length-desc': 1, 'length-asc': 1,
                    'time-asc': 1, 'time-desc': 1, 'climb-desc': 1, 'climb-asc': 1, 'nearest': 1 };
  var SORT_OLD = { 'long': 'length-desc', 'short': 'length-asc', 'quick': 'time-asc', 'climb': 'climb-desc' };
  var SORT_COLUMN = { 'here': 'name', 'name': 'name', 'name-desc': 'name', 'length-desc': 'length', 'length-asc': 'length',
                      'time-asc': 'time', 'time-desc': 'time', 'climb-desc': 'climb', 'climb-asc': 'climb' };
  var SORT_ARROW = { 'here': '↑', 'name': '↑', 'name-desc': '↓', 'length-desc': '↓', 'length-asc': '↑',
                     'time-asc': '↑', 'time-desc': '↓', 'climb-desc': '↓', 'climb-asc': '↑' };
  var COLUMN_PRIMARY = { 'name': 'name', 'length': 'length-desc', 'time': 'time-asc', 'climb': 'climb-desc' };
  var COLUMN_TOGGLE = { 'here': 'name', 'name': 'name-desc', 'name-desc': 'name', 'length-desc': 'length-asc', 'length-asc': 'length-desc',
                        'time-asc': 'time-desc', 'time-desc': 'time-asc', 'climb-desc': 'climb-asc', 'climb-asc': 'climb-desc' };
  /* The Saved page's list also has the order saved (rows numbered in data-order by section 1c). */
  if (savedPage) SORT_KEYS.saved = 1;
  /* A ranking (/numbers/) has its rank as an order (rows numbered in data-rank by the page). */
  if (document.querySelector('.entry[data-rank]')) SORT_KEYS.rank = 1;
  /* A place page opens with the trails wholly in the place first (data-here 0, then 1), each A to Z. */
  if (document.querySelector('.entry[data-here]')) SORT_KEYS.here = 1;

  function normalizeSortKey(value, dflt) {
    if (SORT_KEYS[value]) return value;
    if (SORT_OLD[value]) return SORT_OLD[value];
    return SORT_KEYS[dflt] ? dflt : 'name';
  }
  function cmpStr(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function cmpNum(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  function compareEntries(a, b, key) {
    key = normalizeSortKey(key, 'name');
    var an = a.dataset.name || '', bn = b.dataset.name || '';
    /* While words are typed in the search box, the strongest matches come first (data-match, set by
       the filter bar: 0 name, 1 author, 2 places, 3 summary); within each, the order chosen. */
    if (a.dataset.match !== b.dataset.match && a.dataset.match !== undefined && b.dataset.match !== undefined) {
      return cmpNum(Number(a.dataset.match), Number(b.dataset.match));
    }
    if (key === 'nearest') {
      var ad = a.dataset.away, bd = b.dataset.away;
      return Near.compare({ km: ad === '' || ad == null ? null : Number(ad), name: an },
                          { km: bd === '' || bd == null ? null : Number(bd), name: bn });
    }
    if (key === 'saved') {
      var ao = a.dataset.order ? Number(a.dataset.order) : Infinity;
      var bo = b.dataset.order ? Number(b.dataset.order) : Infinity;
      return cmpNum(ao, bo) || cmpStr(an, bn);
    }
    if (key === 'rank') return cmpNum(Number(a.dataset.rank || Infinity), Number(b.dataset.rank || Infinity));
    if (key === 'here') return cmpNum(Number(a.dataset.here || 0), Number(b.dataset.here || 0)) || cmpStr(an, bn);
    if (key === 'name') return cmpStr(an, bn);
    if (key === 'name-desc') return cmpStr(bn, an);
    if (key === 'climb-desc' || key === 'climb-asc') {
      var ac = a.dataset.climb === '' || a.dataset.climb == null ? null : Number(a.dataset.climb);
      var bc = b.dataset.climb === '' || b.dataset.climb == null ? null : Number(b.dataset.climb);
      if (ac === null || bc === null) {
        if (ac === null && bc === null) return cmpStr(an, bn);
        return ac === null ? 1 : -1;
      }
      return (key === 'climb-desc' ? cmpNum(bc, ac) : cmpNum(ac, bc)) || cmpStr(an, bn);
    }
    var av = Number(key.indexOf('length') === 0 ? a.dataset.km : a.dataset.days);
    var bv = Number(key.indexOf('length') === 0 ? b.dataset.km : b.dataset.days);
    return (key.slice(-5) === '-desc' ? cmpNum(bv, av) : cmpNum(av, bv)) || cmpStr(an, bn);
  }

  function sortEntriesIn(root, key) {
    root.querySelectorAll('ol.entries').forEach(function (list) {
      var rows = Array.prototype.slice.call(list.querySelectorAll('.entry'));
      var sorted = rows.slice().sort(function (a, b) { return compareEntries(a, b, key); });
      /* The page is written in its default order, so on load the rows are
         already where they belong: moving 200 of them to the same place costs
         a full restyle for nothing. */
      if (sorted.every(function (li, i) { return li === rows[i]; })) return;
      sorted.forEach(function (li) { list.appendChild(li); });
    });
  }

  function defaultSortOf(root) {
    return normalizeSortKey(root && root.dataset ? root.dataset.defaultSort : '', 'name');
  }

  function syncSortHeads(root, key) {
    root.querySelectorAll('[data-sort-col]').forEach(function (btn) {
      var active = SORT_COLUMN[key] === btn.dataset.sortCol;
      btn.classList.toggle('is-active', active);
      var arrow = btn.querySelector('[data-arrow]');
      if (arrow) arrow.textContent = active ? SORT_ARROW[key] : '↕';
    });
  }

  function announceSort(root, key) {
    if (!root) return;
    var status = root.querySelector('[data-sort-status]');
    var select = root.querySelector('[data-sort-select]');
    if (!status || !select) return;
    var label = key;
    Array.prototype.forEach.call(select.options, function (o) { if (o.value === key) label = o.textContent; });
    var text = 'Sorted by ' + label + '.';
    if (status.textContent !== text) status.textContent = text;
  }

  /* Nearest to me. Choosing it asks the browser for the visitor's position, once a page, and fetches
     the overview geometry (the file the maps draw, usually in the cache already). Both stay in
     this page: the position is held in a variable, never put in the address, stored or sent.
     Each row then carries data-away (km, or '' with no position) and a "From you" figure in its
     facts, in the reader's units by CSS. If the position or the geometry is not to be had, the list goes
     back to the order it had and a line says so. root.dataset.near: 'wait', 'on' or 'fail'. */
  var nearAway = null;      /* {id: km}, once known */
  var nearLoading = null;
  var NEAR_PRIVACY = 'Straight-line distance from where you are. Your position stays in this browser: it is not stored, sent or put in the address.';

  function loadNear() {
    if (nearLoading) return nearLoading;
    var position = new Promise(function (resolve, reject) {
      if (!navigator.geolocation) { reject('position'); return; }
      navigator.geolocation.getCurrentPosition(function (p) { resolve(p.coords); }, function () { reject('position'); },
        { timeout: 20000, maximumAge: 600000 });
    });
    var shapes = fetch('/data/overview.geojson', { credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(Near.shapesOf)
      .catch(function () { throw 'data'; });
    nearLoading = Promise.all([position, shapes]).then(function (v) {
      nearAway = Near.distances(v[1], v[0].longitude, v[0].latitude);
      return nearAway;
    }).catch(function (e) { nearLoading = null; throw e; });
    return nearLoading;
  }

  function awayHtml(km) {
    function one(v, unit) { return fmt.format(v < 10 ? Math.round(v * 10) / 10 : Math.round(v)) + ' ' + unit; }
    return '<span class="len len--inline"><span class="len__mi">' + one(km / KM_PER_MI, 'mi') +
      '</span><span class="len__km">' + one(km, 'km') + '</span></span>';
  }

  function showAway(root, away) {
    root.querySelectorAll('.entry[data-id]').forEach(function (li) {
      var fact = li.querySelector('.entry__away');
      if (!away) {
        if (fact) fact.remove();
        delete li.dataset.away;
        return;
      }
      var km = away[li.dataset.id];
      li.dataset.away = km === undefined ? '' : String(km);
      var facts = li.querySelector('.entry__facts');
      if (!fact && facts) {
        fact = document.createElement('div');
        fact.className = 'entry__more entry__away';
        fact.innerHTML = '<dt>From you</dt><dd></dd>';
        facts.appendChild(fact);
      }
      if (fact) fact.querySelector('dd').innerHTML = km === undefined ? 'no position on file' : awayHtml(km);
    });
  }

  /* The line under the count while Nearest to me is on (and the plain line when it could not be). The
     number of trails with no position is of the rows shown, so it follows the filters. */
  function refreshNearNote(root) {
    var note = root.querySelector('[data-near-note]');
    var mode = root.dataset.near || '';
    if (!mode) { if (note) note.hidden = true; return; }
    if (!note) {
      var head = root.querySelector('.results-head');
      if (!head) return;
      note = document.createElement('p');
      note.className = 'results-note';
      note.setAttribute('data-near-note', '');
      head.parentNode.insertBefore(note, head.nextSibling);
    }
    var text = mode === 'wait' ? 'Waiting for your position…' : mode === 'fail' ? (root._nearFail || '') : NEAR_PRIVACY;
    if (mode === 'on') {
      var none = 0;
      root.querySelectorAll('.entry[data-id]').forEach(function (li) { if (!li.hidden && li.dataset.away === '') none += 1; });
      if (none) text += ' ' + none + (none === 1 ? ' trail has' : ' trails have') + ' no position on file and ' + (none === 1 ? 'is' : 'are') + ' listed last.';
    }
    setNodeText(note, text);
    note.hidden = !text;
  }
  function setNodeText(node, text) { if (node.textContent !== text) node.textContent = text; }

  function nearFallback(root, why) {
    var select = root.querySelector('[data-sort-select]');
    var back = root._lastKey || defaultSortOf(root);
    root._nearFail = why === 'data' ? 'Distances could not be loaded, so the list is back in its earlier order.'
      : 'Your position was not available, so the list is back in its earlier order.';
    root.dataset.near = '';
    applySortUI(root, back, false);
    root.dataset.near = 'fail';
    root._failKey = back;
    refreshNearNote(root);
    var status = root.querySelector('[data-sort-status]');
    if (status) status.textContent = root._nearFail;
    root.dispatchEvent(new CustomEvent('olt:sortfallback', { detail: { key: back } }));
  }

  function applyNearest(root, announce) {
    var select = root.querySelector('[data-sort-select]');
    if (select && select.value !== 'nearest') select.value = 'nearest';
    if (nearAway) {
      root.dataset.near = 'on';
      showAway(root, nearAway);
      sortEntriesIn(root, 'nearest');
      syncSortHeads(root, 'nearest');
      refreshNearNote(root);
      if (announce) announceSort(root, 'nearest');
      return 'nearest';
    }
    if (root.dataset.near !== 'wait') {
      root.dataset.near = 'wait';
      refreshNearNote(root);
      loadNear().then(function () {
        if (root.dataset.near === 'wait' && (!select || select.value === 'nearest')) applyNearest(root, announce);
      }, function (why) {
        if (root.dataset.near === 'wait' && (!select || select.value === 'nearest')) nearFallback(root, why);
      });
    }
    return 'nearest';
  }

  function applySortUI(root, key, announce) {
    key = normalizeSortKey(key, defaultSortOf(root));
    if (key === 'nearest') return applyNearest(root, announce);
    if (root.dataset.near && !(root.dataset.near === 'fail' && key === root._failKey)) {
      delete root.dataset.near;
      showAway(root, null);
      refreshNearNote(root);
    }
    root._lastKey = key;
    sortEntriesIn(root, key);
    var select = root.querySelector('[data-sort-select]');
    if (select && select.value !== key) select.value = key;
    syncSortHeads(root, key);
    if (announce) announceSort(root, key);
    return key;
  }

  function nextSortForColumn(col, current) {
    current = normalizeSortKey(current, 'name');
    return SORT_COLUMN[current] === col ? COLUMN_TOGGLE[current] : COLUMN_PRIMARY[col];
  }

  function wireSortHeads(root, getKey, setKey) {
    root.querySelectorAll('[data-sort-col]').forEach(function (btn) {
      btn.addEventListener('click', function () { setKey(nextSortForColumn(btn.dataset.sortCol, getKey())); });
    });
  }

  function sortFromUrl(root) {
    return normalizeSortKey(sortInAddress(), defaultSortOf(root));
  }

  /* The order the address names. Nearest to me is never in an address: a link is opened by someone
     else, who has not chosen to be asked where they are. */
  function sortInAddress() {
    var key = new URLSearchParams(window.location.search).get('sort');
    return key === 'nearest' ? '' : key;
  }

  function replaceSortInUrl(root, key) {
    var p = new URLSearchParams(window.location.search);
    if (key === defaultSortOf(root) || key === 'nearest') p.delete('sort'); else p.set('sort', key);
    var q = p.toString().replace(/%2C/g, ',');  /* a Saved list's t=a,b,c stays readable */
    window.history.replaceState(null, '', (q ? '?' + q : window.location.pathname) + window.location.hash);
  }

  function initSortableLists() {
    document.querySelectorAll('.results[data-sortable]').forEach(function (root) {
      if (root.hasAttribute('data-finder')) return; /* the filter bar wires its own list */
      var select = root.querySelector('[data-sort-select]');
      var current = defaultSortOf(root);
      root.addEventListener('olt:sortfallback', function (e) { current = e.detail.key; });
      function setSort(key, updateUrl, announce) {
        current = applySortUI(root, key, announce);
        if (updateUrl) replaceSortInUrl(root, current);
      }
      if (select) select.addEventListener('change', function () { setSort(select.value, true, true); });
      wireSortHeads(root, function () { return current; }, function (k) { setSort(k, true, true); });
      setSort(sortFromUrl(root), false, false);
      window.addEventListener('popstate', function () { setSort(sortFromUrl(root), false, false); });
      /* Back or a reload may put the select's old value back after this ran. */
      window.addEventListener('pageshow', function () { setSort(sortFromUrl(root), false, false); });
    });
  }

  /* 3. The filter bar --------------------------------------------------------
     One bar and one set of panels, on the home page and on every other page
     that shows a set of trails large enough to narrow (olt/home.py listing()).
     The filters are the attributes every page names: Where, Length, Time,
     Season, Terrain, Kind, Walking, Shape and GPX. Each row carries its values
     as data-* attributes (olt/home.py entry()), and everything here is worked
     out from the rows on the page: which rows show, the number beside each
     choice, and which choices and filters are offered at all. A filter on a
     facet that a trail has no value for leaves that trail out, and the note
     under the filter (data-missing) says how many trails have no value on
     file. The state is in the address (?where=…&time=…), so a narrowed page
     can be shared, reloaded and gone back to; nothing is kept between pages. */

  var MULTI = ['time', 'terrain', 'walking', 'shape', 'gpx'];
  var MORE = ['walking', 'shape', 'gpx'];
  /* Addresses from before the site had these filters still work. */
  var OLD_POLICY = { open: 'free', sold: 'sold', withheld: 'unpublished', unclear: 'elsewhere' };

  /* facet-counts:begin — pure, with no page: web/tests/test_filter_counts.py runs this under node.
     A row: {search: [name, author, places, summary], where: [], km, time, months: [], estimate, terrain: [], kind, walking, shape, gpx}.
     A state: {words: [], where, min, max (km; max may be Infinity), month, stated, kind, and a list for
     each of time, terrain, walking, shape, gpx}. stated: with a month chosen, leave out the rows whose
     season is an estimate. */
  var FacetCount = (function () {
    var FACETS = ['where', 'length', 'time', 'month', 'terrain', 'kind', 'walking', 'shape', 'gpx'];
    function has(list, v) { return list.indexOf(v) !== -1; }

    /* The search. A row's search is four texts, strongest first: [name, author, places, summary],
       each its words with a space before and after (olt/searchtext.py writes them; fold() here is
       its fold(): lower case, no accents, apostrophes dropped, anything else that is not a letter
       or a digit a space). A typed word matches at the start of a word of a text; the summary is
       looked in only for a typed word of three letters or more. */
    var SUMMARY = 3, SUMMARY_MIN = 3, NOT_FOUND = 9;
    function fold(text) {
      return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
        .replace(/[’‘'`´]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    }
    function wordsOf(text) { return fold(text).split(' ').filter(Boolean); }
    function textsOf(attr) {
      var texts = String(attr || '').split('|').map(function (t) { return ' ' + t + ' '; });
      while (texts.length < 4) texts.push('  ');
      return texts;
    }
    /* The strongest text a typed word is found in (0 name ... 3 summary), or -1. */
    function tierOf(texts, w) {
      for (var t = 0; t < texts.length; t++) {
        if (t === SUMMARY && w.length < SUMMARY_MIN) break;
        if (texts[t].indexOf(' ' + w) !== -1) return t;
      }
      return -1;
    }
    /* How well a row matches the typed words: the weakest text any of them needs (0 name, 1 author,
       2 places, 3 summary), NOT_FOUND when a word is in none, 0 when nothing is typed. */
    function match(texts, typed) {
      var worst = 0;
      for (var i = 0; i < typed.length; i++) {
        var t = tierOf(texts, typed[i]);
        if (t === -1) return NOT_FOUND;
        if (t > worst) worst = t;
      }
      return worst;
    }

    /* Does the row pass the search and every filter but `skip`? Within Time, Terrain, Walking,
       Shape and GPX the choices are alternatives: a row with any one of them passes. */
    function passes(d, s, skip) {
      if (s.saved && !(s.savedIds ? s.savedIds[d.id] : d.saved)) return false;
      if (match(d.search, s.words) === NOT_FOUND) return false;
      if (skip !== 'where' && s.where && !has(d.where, s.where)) return false;
      if (skip !== 'length' && (d.km < s.min || d.km > s.max)) return false;
      if (skip !== 'time' && s.time.length && !has(s.time, d.time)) return false;
      if (skip !== 'month' && s.month && !has(d.months, s.month)) return false;
      /* Leaving estimates out belongs to the month: it holds in counting each month too, so the
         number beside a month is what choosing it, with estimates left out, shows. */
      if (s.month && s.stated && d.estimate) return false;
      if (skip !== 'terrain' && s.terrain.length && !d.terrain.some(function (t) { return has(s.terrain, t); })) return false;
      if (skip !== 'kind' && s.kind && d.kind !== s.kind) return false;
      if (skip !== 'walking' && s.walking.length && !has(s.walking, d.walking)) return false;
      if (skip !== 'shape' && s.shape.length && !has(s.shape, d.shape)) return false;
      if (skip !== 'gpx' && s.gpx.length && !has(s.gpx, d.gpx)) return false;
      return true;
    }

    function valuesOf(d, f) {
      if (f === 'where') return d.where;
      if (f === 'month') return d.months;
      if (f === 'terrain') return d.terrain;
      return d[f] ? [d[f]] : [];
    }

    /* The numbers for every choice. Each facet's choices are counted against the search and all
       the other facets as they are set, never against the facet's own choice: the number beside a
       choice is what choosing it (instead, in Where, Season and Kind; on its own, in a list of
       boxes) shows. base[f]: the rows the other facets leave, which is what the facet's "any"
       shows. steps: [[value, km]] of the length lists; min[value] counts the rows from that length
       up to the chosen longest, max[value] those up to that length from the chosen shortest. */
    function count(rows, s, steps) {
      var out = { total: 0, base: {}, min: {}, max: {} };
      FACETS.forEach(function (f) { out.base[f] = 0; if (f !== 'length') out[f] = {}; });
      (steps || []).forEach(function (st) { out.min[st[0]] = 0; out.max[st[0]] = 0; });
      rows.forEach(function (d) {
        if (passes(d, s, '')) out.total += 1;
        FACETS.forEach(function (f) {
          if (!passes(d, s, f)) return;
          out.base[f] += 1;
          if (f === 'length') {
            (steps || []).forEach(function (st) {
              if (d.km >= st[1] && d.km <= s.max) out.min[st[0]] += 1;
              if (d.km <= st[1] && d.km >= s.min) out.max[st[0]] += 1;
            });
            return;
          }
          valuesOf(d, f).forEach(function (v) { out[f][v] = (out[f][v] || 0) + 1; });
        });
      });
      return out;
    }

    /* The words after the figure of the count above a list: "trails" when every one is shown,
       "of 35 trails" when some are left out. */
    function countWords(shown, total, noun) {
      return (shown === total ? '' : 'of ' + total + ' ') + noun;
    }

    return { passes: passes, count: count, countWords: countWords, fold: fold, wordsOf: wordsOf, textsOf: textsOf, match: match,
             NOT_FOUND: NOT_FOUND };
  })();
  /* facet-counts:end */

  function initFinder(form) {
    var resultsRoot = document.querySelector('.results[data-finder]');
    if (!resultsRoot) return;
    function split(v) { return (v || '').split(' ').filter(Boolean); }
    var rows = Array.prototype.map.call(resultsRoot.querySelectorAll('.entry[data-id]'), function (li) {
      var d = li.dataset;
      return { li: li, id: d.id, search: FacetCount.textsOf(d.search), where: split(d.where), km: Number(d.km), time: d.time || '',
               months: split(d.months), estimate: d.estimate === 'yes', terrain: split(d.terrain), kind: d.kind || '', walking: d.walking || '',
               shape: d.shape || '', gpx: d.gpx || '' };
    });
    var lists = Array.prototype.slice.call(resultsRoot.querySelectorAll('ol.entries'));
    var count = resultsRoot.querySelector('.results-count');
    var noun = (count && count.dataset.noun) || 'trails';
    var empty = resultsRoot.querySelector('.empty-state');
    var seasonAlways = resultsRoot.hasAttribute('data-season-shown');
    var active = form.querySelector('.filters__active');
    var chipsBox = form.querySelector('.filters__chips');
    var lenHint = document.getElementById('len-hint');
    var listHead = resultsRoot.querySelector('.list-head');
    var el = form.elements;
    var sort = resultsRoot.querySelector('[data-sort-select]');
    var defaultSort = defaultSortOf(resultsRoot);
    var more = form.querySelector('.filters__more');
    var none = form.querySelector('.filters__none');
    var fields = Array.prototype.slice.call(form.querySelectorAll('[data-facet]'));
    var total = rows.length;
    /* The bar: the Filters control opens the panels, and Clear shows only when something is set. */
    var toggle = form.querySelector('.filters__toggle');
    var panels = form.querySelector('.filters__panels');
    var clear = form.querySelector('.filters__clear');
    function showPanels(open) {
      if (!panels) return;
      if (open) panels.setAttribute('data-open', ''); else panels.removeAttribute('data-open');
      if (toggle) toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    /* The open panels sit in the page between the bar and the rows, which move down: nothing is
       laid over a row. Show the trails (or Escape) closes them and brings the bar, and the first
       row under it, back into view. */
    function closePanels() {
      showPanels(false);
      if (toggle) toggle.focus({ preventScroll: true });
      if (form.getBoundingClientRect().top < 0) form.scrollIntoView({ block: 'start' });
    }
    if (toggle) toggle.addEventListener('click', function () { showPanels(!panels.hasAttribute('data-open')); });
    var done = form.querySelector('.filters__done');
    var jump = form.querySelector('.filters__jump');
    function showResults() {
      if (!jump) return closePanels();
      showPanels(false);
      var finder = document.getElementById('finder');
      finder.focus({ preventScroll: true });
      finder.scrollIntoView({ block: 'start' });
    }
    if (done) done.addEventListener('click', showResults);
    if (jump) jump.addEventListener('click', showResults);
    form.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && panels && panels.hasAttribute('data-open')) closePanels();
    });

    /* The count is the one live region. Keep it quiet through the first
       application below so nothing is announced on load, and write to it
       only when its text changes. The length hint is a description of the
       length fields, not a live region of its own. */
    if (count) count.setAttribute('aria-live', 'off');
    if (lenHint) {
      lenHint.removeAttribute('aria-live');
      lenHint.removeAttribute('role');
      [el.min, el.max].forEach(function (field) {
        if (!field) return;
        var described = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
        if (described.indexOf('len-hint') === -1) described.push('len-hint');
        field.setAttribute('aria-describedby', described.join(' '));
      });
    }

    function setText(node, text) {
      if (node && node.textContent !== text) node.textContent = text;
    }

    function hasOption(select, value) {
      return !!select && Array.prototype.some.call(select.options, function (o) { return o.value === value; });
    }

    function boxes(name) {
      return Array.prototype.slice.call(form.querySelectorAll('input[type="checkbox"][name="' + name + '"]'));
    }
    function checked(name) {
      return boxes(name).filter(function (b) { return b.checked; }).map(function (b) { return b.value; });
    }
    function radio(name) {
      var r = form.querySelector('input[name="' + name + '"]:checked');
      return r ? r.value : '';
    }
    function value(field) { return field ? field.value : ''; }

    /* The choices of Where and Season as the page wrote them, before any is taken out for
       showing nothing: [{value, label, counted, group, def}]. */
    function masterOf(select) {
      if (!select) return [];
      return Array.prototype.map.call(select.options, function (o) {
        var group = o.parentNode && o.parentNode.tagName === 'OPTGROUP' ? o.parentNode.label : '';
        return { value: o.value, label: o.dataset.label || o.textContent, counted: !!o.dataset.label, group: group,
                 def: o.value === '' };
      });
    }
    var masters = { where: masterOf(el.where), month: masterOf(el.month), min: [], max: [] };

    var browse = resultsRoot.closest('.browse');
    function savedLookup() {
      var map = {};
      readSaved().forEach(function (id) { map[id] = true; });
      return map;
    }

    function read() {
      var min = stepKm(value(el.min)) || 0;
      var max = stepKm(value(el.max)) || Infinity;
      var minRaw = value(el.min), maxRaw = value(el.max);
      var swapped = min > max;
      if (swapped) { var keep = min; min = max; max = keep; keep = minRaw; minRaw = maxRaw; maxRaw = keep; }
      var q = value(el.q).trim();
      var s = {
        q: q,
        words: FacetCount.wordsOf(q),
        saved: !!(browse && browse._savedOnly),
        savedIds: savedLookup(),
        where: value(el.where),
        min: min,
        max: max,
        minRaw: minRaw,
        maxRaw: maxRaw,
        swapped: swapped,
        month: value(el.month),
        stated: !!(el.stated && el.stated.checked && value(el.month)),
        kind: radio('kind')
      };
      MULTI.forEach(function (name) { s[name] = checked(name); });
      return s;
    }

    /* A length step's value is "100mi" or "160km": round in its own unit, so the
       list offered follows the reader's units. Filtering compares kilometres. */
    function stepKm(v) {
      var m = /^(\d+(?:\.\d+)?)(mi|km)$/.exec(v || '');
      return m ? Number(m[1]) * (m[2] === 'mi' ? KM_PER_MI : 1) : 0;
    }

    function stepLabel(n, unit) {
      var km = unit === 'mi' ? n * KM_PER_MI : n;
      var other = unit === 'mi' ? fmt.format(Math.round(km)) + ' km' : fmt.format(Math.round(km / KM_PER_MI)) + ' mi';
      return fmt.format(n) + ' ' + unit + ' · ' + other;
    }

    /* The value of the step in a list nearest to a length, or '' for none. */
    function nearestStep(select, km) {
      var best = '', gap = Infinity;
      if (!(km > 0)) return best;
      (masters[select.name] || []).forEach(function (o) {
        var k = stepKm(o.value);
        if (!k) return;
        var d = Math.abs(Math.log(k / km));
        if (d < gap) { gap = d; best = o.value; }
      });
      return best;
    }

    /* Write a select's choices from its master list: each with its number, and none that would
       show nothing unless it is the one chosen (so it can be unchosen). The options themselves
       are taken out, not hidden: a hidden option is not hidden in every browser. */
    function renderSelect(select, n) {
      if (!select) return;
      var chosen = select.value;
      var parts = [];
      masters[select.name].forEach(function (o) {
        var k = o.counted ? (n(o.value) || 0) : null;
        if (o.value && k === 0 && o.value !== chosen) return;
        parts.push({ o: o, k: k });
      });
      var sig = parts.map(function (p) { return p.o.value + ':' + p.k; }).join('|');
      if (select.getAttribute('data-sig') === sig) return;
      select.setAttribute('data-sig', sig);
      select.textContent = '';
      var groupEl = null;
      parts.forEach(function (p) {
        var opt = document.createElement('option');
        opt.value = p.o.value;
        opt.textContent = p.k === null ? p.o.label : p.o.label + ' (' + fmt.format(p.k) + ')';
        /* A form's reset picks the option marked as default, or else the first one. */
        if (p.o.def) opt.defaultSelected = true;
        var parent = select;
        if (p.o.group) {
          if (!groupEl || groupEl.label !== p.o.group) {
            groupEl = document.createElement('optgroup');
            groupEl.label = p.o.group;
            select.appendChild(groupEl);
          }
          parent = groupEl;
        } else groupEl = null;
        parent.appendChild(opt);
      });
      select.value = chosen;
      if (select.value !== chosen) select.value = '';
    }

    /* Offer round steps in the reader's units. The server writes the mile steps;
       a reader who chose kilometres gets the kilometre steps (data-steps-km), and
       a chosen step moves to the nearest one in the new list. */
    function buildLengthOptions() {
      var unit = milesFirst() ? 'mi' : 'km';
      form.querySelectorAll('select[data-length-options]').forEach(function (select) {
        var kind = select.dataset.lengthOptions;
        var steps = (select.getAttribute('data-steps-' + unit) || '').split(',').filter(Boolean).map(Number);
        var wasKm = stepKm(select.value);
        var master = [];
        if (kind === 'min') master.push({ value: '', label: 'Any', counted: false, group: '', def: true });
        steps.slice(kind === 'min' ? 0 : 1, kind === 'min' ? -1 : undefined).forEach(function (n) {
          master.push({ value: n + unit, label: stepLabel(n, unit), counted: true, group: '', def: false });
        });
        if (kind === 'max') master.push({ value: '', label: 'Any', counted: false, group: '', def: true });
        masters[kind] = master;
        /* Every step is written once, so the nearest can be found; counting then takes out the empty ones. */
        select.removeAttribute('data-sig');
        renderSelect(select, function () { return 1; });
        select.value = wasKm ? nearestStep(select, wasKm) : '';
      });
    }

    function lengthSteps() {
      /* Shortest and Longest offer the same steps: each is listed once, or it is counted twice. */
      var out = [], seen = {};
      ['min', 'max'].forEach(function (k) {
        masters[k].forEach(function (o) {
          if (o.value && !seen[o.value]) { seen[o.value] = true; out.push([o.value, stepKm(o.value)]); }
        });
      });
      return out;
    }

    function describeLength(s) {
      var text;
      if (!s.min && s.max === Infinity) text = 'Any length.';
      else if (!s.min) text = 'Up to ' + lengthText(Math.round(s.max)) + '.';
      else if (s.max === Infinity) text = 'From ' + lengthText(Math.round(s.min)) + ' up.';
      else text = 'From ' + lengthText(Math.round(s.min)) + ' to ' + lengthText(Math.round(s.max)) + '.';
      if (s.swapped) text += ' Shortest and longest were swapped.';
      return text;
    }

    function relabelLengths() {
      buildLengthOptions();
      apply(true);
    }

    /* URL query <-> form. Only values that differ from the defaults are written. */
    function toQuery(s) {
      var p = new URLSearchParams();
      if (s.q) p.set('q', s.q);
      if (s.where) p.set('where', s.where);
      if (s.min) p.set('min', s.minRaw);
      if (s.max !== Infinity) p.set('max', s.maxRaw);
      if (s.month) p.set('month', s.month);
      if (s.month && s.stated) p.set('stated', '1');
      if (s.kind) p.set('kind', s.kind);
      MULTI.forEach(function (name) { if (s[name].length) p.set(name, s[name].join(',')); });
      if (sort && sort.value !== defaultSort && sort.value !== 'nearest') p.set('sort', sort.value);
      return p.toString();
    }

    /* Before reading the address, every choice the page has is offered, so that one the address
       names is found even when the last counting took it out. */
    function offerAll() {
      ['where', 'month', 'min', 'max'].forEach(function (name) {
        if (!el[name] || !el[name].tagName) return;
        el[name].removeAttribute('data-sig');
        renderSelect(el[name], function () { return 1; });
      });
    }

    function fromQuery() {
      var p = new URLSearchParams(window.location.search);
      offerAll();
      /* Left alone when it already says the same, so a space being typed stays. */
      if (el.q.value.trim() !== (p.get('q') || '').trim()) el.q.value = p.get('q') || '';
      if (el.where) {
        var where = p.get('where') || p.get('region') || '';
        if (!where && (p.get('country') === 'US' || p.get('country') === 'CA')) where = p.get('country');
        el.where.value = hasOption(el.where, where) ? where : '';
      }
      /* A length in the address may be a step from the other unit's list (a link
         from a reader who uses kilometres, opened by one who uses miles), or a
         step this list no longer has: take the nearest step offered. */
      if (el.min && el.max) {
        ['min', 'max'].forEach(function (name) {
          var v = p.get(name) || '';
          el[name].value = hasOption(el[name], v) ? v : nearestStep(el[name], stepKm(v));
        });
        /* An address that gives them the wrong way round is rewritten by apply()
           with the shorter one first: the controls say the same. */
        if (stepKm(el.min.value) > stepKm(el.max.value) && stepKm(el.max.value)) {
          var low = el.max.value, high = el.min.value;
          el.min.value = hasOption(el.min, low) ? low : nearestStep(el.min, stepKm(low));
          el.max.value = hasOption(el.max, high) ? high : nearestStep(el.max, stepKm(high));
        }
      }
      if (el.month) {
        var month = p.get('month') || '';
        el.month.value = hasOption(el.month, month) ? month : '';
        if (el.stated) el.stated.checked = !!el.month.value && p.get('stated') === '1';
      }
      var kind = p.get('kind') || '';
      if (kind === 'designated') kind = 'trail';
      syncRadios('#finder-form input[name="kind"]', kind === 'trail' || kind === 'route' ? kind : '');
      var chosen = {};
      MULTI.forEach(function (name) { chosen[name] = (p.get(name) || '').split(',').filter(Boolean); });
      if (p.get('line') === '1' && !chosen.gpx.length) chosen.gpx = ['here', 'partial'];
      if (p.get('policy') && OLD_POLICY[p.get('policy')] && !chosen.gpx.length) chosen.gpx = [OLD_POLICY[p.get('policy')]];
      MULTI.forEach(function (name) {
        boxes(name).forEach(function (b) { b.checked = chosen[name].indexOf(b.value) !== -1; });
      });
      if (sort) sort.value = normalizeSortKey(p.get('sort') === 'nearest' ? '' : p.get('sort'), defaultSort);
    }

    function applySort() {
      if (sort) applySortUI(resultsRoot, sort.value, false);
    }

    /* Is something chosen in the facet? */
    function isSet(f, s) {
      if (f === 'length') return !!s.min || s.max !== Infinity;
      if (MULTI.indexOf(f) !== -1) return s[f].length > 0;
      return !!s[f];
    }

    /* [[kind, value]] of every choice a field offers: kind is the facet, or min / max for length. */
    function choicesOf(f) {
      var out = [];
      function from(list, k) { list.forEach(function (o) { if (o.value) out.push([k, o.value]); }); }
      if (f === 'length') { from(masters.min, 'min'); from(masters.max, 'max'); }
      else if (f === 'where' || f === 'month') from(masters[f], f);
      else if (f === 'kind') { out.push([f, 'trail']); out.push([f, 'route']); }
      else boxes(f).forEach(function (b) { out.push([f, b.value]); });
      return out;
    }

    /* The numbers beside the choices, the choices that would show nothing taken out, and a
       filter that can no longer narrow what the others leave put away with its heading. */
    function relabel(s, c) {
      renderSelect(el.where, function (v) { return v ? c.where[v] : c.base.where; });
      renderSelect(el.month, function (v) { return c.month[v]; });
      if (el.min && el.min.tagName) renderSelect(el.min, function (v) { return c.min[v]; });
      if (el.max && el.max.tagName) renderSelect(el.max, function (v) { return c.max[v]; });
      MULTI.forEach(function (name) {
        boxes(name).forEach(function (b) {
          var n = c[name][b.value] || 0;
          var label = b.closest('label');
          setText(label.querySelector('.check__count'), fmt.format(n));
          label.hidden = n === 0 && !b.checked;
        });
      });
      form.querySelectorAll('input[name="kind"]').forEach(function (b) {
        var span = b.nextElementSibling;
        if (!b.value || !span || !span.dataset.label) return;
        var n = c.kind[b.value] || 0;
        setText(span, span.dataset.label + ' (' + fmt.format(n) + ')');
        b.closest('label').hidden = n === 0 && !b.checked;
      });
      var shown = 0;
      fields.forEach(function (field) {
        var f = field.dataset.facet;
        var base = c.base[f];
        /* Only the choices the field offers count: a row's other places (a trail that crosses
           out of the page's part of the country) are not choices here. */
        var counts = f === 'length' ? null : c[f];
        var narrows = choicesOf(f).some(function (pair) {
          var n = pair[0] === 'min' ? c.min[pair[1]] : pair[0] === 'max' ? c.max[pair[1]] : counts[pair[1]];
          return n > 0 && n < base;
        });
        field.hidden = !narrows && !isSet(f, s);
        if (!field.hidden) shown += 1;
      });
      if (more) more.hidden = !Array.prototype.some.call(more.querySelectorAll('[data-facet]'), function (f) { return !f.hidden; });
      if (none) none.hidden = panels ? Array.prototype.some.call(panels.querySelectorAll('[data-facet]'), function (f) { return !f.hidden; }) : shown > 0;
    }

    function chipLabel(input) {
      if (input.tagName === 'SELECT') {
        var m = /^(\d+(?:\.\d+)?)(mi|km)$/.exec(input.value || '');
        var val = m ? fmt.format(Number(m[1])) + ' ' + m[2] : input.value;
        return (input.name === 'min' ? 'From ' : 'Up to ') + val;
      }
      var span = input.nextElementSibling;
      if (input.name === 'kind') return (span && span.dataset.label) ? span.dataset.label : input.value;
      if (!span) return input.value;
      return Array.prototype.filter.call(span.childNodes, function (n) { return n.nodeType === 3; })
        .map(function (n) { return n.textContent; }).join('').trim() || input.value;
    }

    function renderChips() {
      if (!chipsBox) return;
      chipsBox.replaceChildren();
      form.querySelectorAll('.filters__advanced input:checked, .filters__advanced select').forEach(function (input) {
        if (!input.value) return;
        var label = chipLabel(input);
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = label + ' ×';
        b.setAttribute('aria-label', 'Remove ' + label);
        b.addEventListener('click', function () {
          var idx = Array.prototype.indexOf.call(chipsBox.children, b);
          if (input.name === 'kind') {
            var def = form.querySelector('input[name="kind"][value=""]');
            if (def) def.checked = true;
          } else if (input.tagName === 'SELECT') input.value = '';
          else input.checked = false;
          apply(true);
          var next = chipsBox.children[idx] || chipsBox.children[idx - 1] || toggle;
          if (next) next.focus({ preventScroll: true });
        });
        chipsBox.appendChild(b);
      });
    }

    /* With words typed, every row is marked with how well it matches them (data-match: 0 name,
       1 author, 2 places, 3 summary, 9 not at all), for the list to put the strongest first, and a
       row that matched only beyond its name says where, in one quiet line. */
    var MATCH_SAYS = ['', 'author', 'place names', 'summary'];
    function markMatches(typed) {
      rows.forEach(function (d) {
        var m = typed.length ? FacetCount.match(d.search, typed) : -1;
        if (m === -1) delete d.li.dataset.match; else d.li.dataset.match = String(m);
        var says = m > 0 && m < FacetCount.NOT_FOUND ? 'Matches: ' + MATCH_SAYS[m] : '';
        if (says && !d.note) {
          var body = d.li.querySelector('.entry__body');
          if (body) {
            d.note = document.createElement('p');
            d.note.className = 'entry__small entry__match';
            body.appendChild(d.note);
          }
        }
        if (d.note) {
          d.note.hidden = !says;
          setText(d.note, says);
        }
      });
    }

    function apply(updateUrl) {
      var s = read();
      markMatches(s.words);
      applySort();
      var c = FacetCount.count(rows, s, lengthSteps());
      var shown = [];
      rows.forEach(function (d) {
        var ok = FacetCount.passes(d, s, '');
        d.li.hidden = !ok;
        if (ok) shown.push(d.id);
      });
      /* A heading over rows (Routes, by author) goes when none of its rows is left. */
      lists.forEach(function (ol) {
        var head = ol.previousElementSibling;
        var any = !!ol.querySelector('.entry:not([hidden])');
        ol.hidden = !any;
        if (head && head.classList.contains('results__group')) head.hidden = !any;
      });
      var words = FacetCount.countWords(shown.length, total, noun);
      var text = shown.length + ' ' + words;
      if (count && count.textContent !== text) {
        count.innerHTML = '';
        var strong = document.createElement('strong');
        strong.textContent = String(shown.length);
        count.appendChild(strong);
        count.appendChild(document.createTextNode(' ' + words));
      }
      if (empty) empty.hidden = shown.length > 0;
      /* A month's rows show their season, and the way to leave estimated seasons out is offered once a
         month is chosen and some of the trails that pass everything else have an estimated season. */
      if (!seasonAlways) resultsRoot.toggleAttribute('data-season-shown', !!s.month);
      if (el.stated) {
        var open = false;
        if (s.month) {
          var withEstimates = Object.assign({}, s, { stated: false });
          open = rows.some(function (d) { return d.estimate && FacetCount.passes(d, withEstimates, ''); });
        }
        el.stated.disabled = !s.month;
        if (!s.month) el.stated.checked = false;
        var box = el.stated.closest('label');
        if (box) box.hidden = !open && !el.stated.checked;
      }
      if (listHead) listHead.hidden = shown.length === 0;
      relabel(s, c);
      setText(lenHint, describeLength(s));

      /* Say how many trails a filter leaves out for having no value on file. */
      var on = { season: !!s.month, terrain: s.terrain.length > 0, walking: s.walking.length > 0, shape: s.shape.length > 0 };
      form.querySelectorAll('[data-missing]').forEach(function (note) { note.hidden = !on[note.dataset.missing]; });

      var n = MORE.reduce(function (sum, name) { return sum + (s[name].length ? 1 : 0); }, 0);
      if (active) active.textContent = n ? n + ' on' : '';
      var all = (s.where ? 1 : 0) + (s.min ? 1 : 0) + (s.max !== Infinity ? 1 : 0) + (s.month ? 1 : 0) + (s.kind ? 1 : 0) +
        (s.time.length ? 1 : 0) + (s.terrain.length ? 1 : 0) + n;
      var inPanel = function (f) { return !panels || !!panels.querySelector('[data-facet="' + f + '"]'); };
      var panelCount = (inPanel('where') && s.where ? 1 : 0) +
        (inPanel('length') && s.min ? 1 : 0) + (inPanel('length') && s.max !== Infinity ? 1 : 0) +
        (inPanel('month') && s.month ? 1 : 0) + (inPanel('kind') && s.kind ? 1 : 0) +
        (inPanel('time') && s.time.length ? 1 : 0) + (inPanel('terrain') && s.terrain.length ? 1 : 0) +
        (inPanel('walking') && s.walking.length ? 1 : 0) + (inPanel('shape') && s.shape.length ? 1 : 0) +
        (inPanel('gpx') && s.gpx.length ? 1 : 0);
      setText(form.querySelector('.filters__count'), panelCount ? String(panelCount) : '');
      if (done && jump) {
        setText(done, 'Show ' + fmt.format(shown.length) + ' ' + (shown.length === 1 ? 'result' : 'results'));
        setText(jump, done.textContent);
      }
      renderChips();
      /* Clear is offered only when something is set: a search, or any filter. */
      if (clear) clear.hidden = !(s.q || all || s.saved);

      refreshNearNote(resultsRoot);
      if (browse && browse._updateCoverage) browse._updateCoverage(shown);
      maps.forEach(function (m) { if (m.kind === 'overview') setVisible(m, shown); });
      if (updateUrl) {
        var q = toQuery(s);
        window.history.replaceState(null, '', (q ? '?' + q : window.location.pathname) + window.location.hash);
      }
    }

    if (browse) browse._onSavedFilter = function () { apply(true); };
    form.addEventListener('input', function () { apply(true); });
    form.addEventListener('change', function () { apply(true); });
    form.addEventListener('submit', function (e) { e.preventDefault(); if (jump) showResults(); });
    form.addEventListener('reset', function () {
      if (browse && browse._clearSaved) browse._clearSaved();
      setTimeout(function () { apply(true); }, 0);
    });
    resultsRoot.querySelectorAll('[data-reset]').forEach(function (b) {
      b.addEventListener('click', function () { form.reset(); el.q.focus(); });
    });
    if (sort) sort.addEventListener('change', function () { applySort(); apply(true); announceSort(resultsRoot, sort.value); });
    if (sort) wireSortHeads(resultsRoot, function () { return sort.value; }, function (k) {
      sort.value = k; applySort(); apply(true); announceSort(resultsRoot, sort.value);
    });
    document.addEventListener('olt:units', relabelLengths);

    rows.forEach(function (d) {
      var li = d.li;
      li.addEventListener('mouseenter', function () { highlight(li.dataset.id); });
      li.addEventListener('mouseleave', function () { highlight(''); });
      li.addEventListener('focusin', function () { highlight(li.dataset.id); });
      li.addEventListener('focusout', function () { highlight(''); });
    });

    /* The address is rewritten too, so that it says what the controls show: a
       length given in the other unit becomes the step chosen for it. */
    buildLengthOptions();
    fromQuery();
    applySort();
    apply(true);
    /* The count can announce from here on; the first application is done. */
    setTimeout(function () { if (count) count.removeAttribute('aria-live'); }, 0);
    /* The filters behind "More" stay folded, unless the address already sets one. */
    var s0 = read();
    if (more && MORE.some(function (name) { return s0[name].length; })) more.open = true;
    /* The panels start closed on every page, whatever the address sets (the Filters control
       says how many are on). An address ending #filters opens them: a link can offer them. */
    if (window.location.hash === '#filters') showPanels(true);
    window.addEventListener('popstate', function () { fromQuery(); applySort(); apply(false); });
    /* A page reached by Back, Forward or a reload: the browser may put the old
       values of the controls back after this script has run, or show an old copy
       of the whole page. The address is the record of the filters, so set the
       controls from it again and filter again. */
    window.addEventListener('pageshow', function (e) {
      var nav = window.performance && performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
      if (!e.persisted && !(nav && (nav.type === 'back_forward' || nav.type === 'reload'))) return;
      buildLengthOptions();
      fromQuery();
      applySort();
      apply(true);
    });
  }

  function initBrowseViews() {
    var narrow = window.matchMedia('(max-width: 55.99rem)');
    document.querySelectorAll('.browse').forEach(function (browse) {
      var bar = browse.querySelector('[data-browse-bar]');
      if (!bar) return;
      var fig = browse.querySelector('.mapfig[data-map="overview"]');
      var mapEntry = null;
      maps.forEach(function (m) { if (m.fig === fig) mapEntry = m; });
      var buttons = Array.prototype.slice.call(bar.querySelectorAll('[data-view-mode]'));
      var coverage = bar.querySelector('[data-browse-coverage]');
      var savedBtn = bar.querySelector('[data-saved-filter]');
      var savedCount = bar.querySelector('[data-saved-filter-count]');
      var savedNote = browse.querySelector('[data-saved-note]');
      var rows = Array.prototype.slice.call(browse.querySelectorAll('.entry[data-id]'));
      var pageIds = {};
      rows.forEach(function (li) { pageIds[li.dataset.id] = true; });
      var drawable = {};
      if (fig) {
        ((fig.dataset.drawable || fig.dataset.ids || '').trim().split(/\s+/).filter(Boolean)).forEach(function (id) {
          drawable[id] = true;
        });
      }
      var mode = narrow.matches ? 'list' : 'both';
      var userMode = null;

      function isMapped(id) {
        return mapEntry ? mapEntry.isMapped(id) : !!drawable[id];
      }

      function updateCoverage(visibleIds) {
        if (!coverage) return;
        var ids = visibleIds || rows.filter(function (li) { return !li.hidden; }).map(function (li) { return li.dataset.id; });
        var mapped = 0;
        ids.forEach(function (id) { if (isMapped(id)) mapped += 1; });
        setNodeText(coverage, fmt.format(mapped) + ' of ' + fmt.format(ids.length) + ' on map');
      }
      browse._updateCoverage = updateCoverage;

      function setMode(m, fromUser) {
        if (narrow.matches && m === 'both') m = 'list';
        var wasHidden = mode === 'list';
        mode = m;
        if (fromUser) userMode = m;
        browse.dataset.mode = m;
        buttons.forEach(function (b) {
          b.setAttribute('aria-pressed', b.dataset.viewMode === m ? 'true' : 'false');
        });
        if (m !== 'list' && mapEntry && mapEntry.onShow) {
          requestAnimationFrame(function () { mapEntry.onShow(wasHidden); });
        }
      }

      buttons.forEach(function (b) {
        b.addEventListener('click', function () { setMode(b.dataset.viewMode, true); });
      });
      function onBreakpoint() {
        if (narrow.matches) {
          if (mode === 'both') setMode('list', false);
        } else if (mode === 'list' && userMode !== 'list') {
          setMode('both', false);
        }
      }
      if (narrow.addEventListener) narrow.addEventListener('change', onBreakpoint);
      else if (narrow.addListener) narrow.addListener(onBreakpoint);

      browse._savedOnly = false;
      function syncSavedFilter() {
        if (!savedBtn) return;
        var saved = readSaved();
        var onPage = saved.filter(function (id) { return pageIds[id]; }).length;
        savedBtn.setAttribute('aria-pressed', browse._savedOnly ? 'true' : 'false');
        savedBtn.dataset.hasSaved = onPage ? 'true' : 'false';
        if (savedCount) {
          savedCount.textContent = onPage ? fmt.format(onPage) : '';
          savedCount.hidden = !onPage;
        }
        savedBtn.setAttribute('aria-label', 'Filter to saved trails' + (onPage ? ' (' + onPage + ' saved)' : ''));
        if (savedNote) {
          savedNote.hidden = !browse._savedOnly;
          if (browse._savedOnly) {
            var text = !saved.length
              ? 'No trails saved yet. Use the stars to save trails, or select Saved again to see all trails.'
              : !onPage
              ? 'None of your saved trails are in this list. Select Saved again to see all trails.'
              : 'Showing your saved trails (' + fmt.format(onPage) + '). Select Saved again to see all trails.';
            setNodeText(savedNote, text);
          }
        }
      }
      browse._clearSaved = function () {
        if (!browse._savedOnly) return;
        browse._savedOnly = false;
        syncSavedFilter();
      };
      if (savedBtn) {
        savedBtn.addEventListener('click', function () {
          browse._savedOnly = !browse._savedOnly;
          syncSavedFilter();
          if (browse._onSavedFilter) browse._onSavedFilter();
        });
        document.addEventListener('olt:saved', function () {
          syncSavedFilter();
          if (browse._savedOnly && browse._onSavedFilter) browse._onSavedFilter();
        });
      }

      setMode(mode, false);
      syncSavedFilter();
      updateCoverage();
    });
  }

  initBrowseViews();
  var finder = document.getElementById('finder-form');
  if (finder) initFinder(finder);
  initSortableLists();

  /* 3c. Row density choice: Field guide (default), Quick scan, With notes. */
  document.querySelectorAll('.row-density').forEach(function (bar) {
    var root = bar.closest('.results');
    if (!root) return;
    var buttons = bar.querySelectorAll('[data-density-choice]');
    function setDensity(mode) {
      if (mode === 'scan' || mode === 'notes') root.dataset.density = mode;
      else delete root.dataset.density;
      buttons.forEach(function (b) {
        b.setAttribute('aria-pressed', b.dataset.densityChoice === mode ? 'true' : 'false');
      });
    }
    buttons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        setDensity(btn.dataset.densityChoice);
      });
    });
  });

  /* 3b. A trail page's At a glance panel on a narrow screen: the button opens the rest of the facts. */
  document.querySelectorAll('[data-glance-toggle]').forEach(function (button) {
    var panel = button.closest('.glance');
    button.addEventListener('click', function () {
      var all = !panel.hasAttribute('data-all');
      if (all) panel.setAttribute('data-all', ''); else panel.removeAttribute('data-all');
      button.setAttribute('aria-expanded', all ? 'true' : 'false');
      button.textContent = all ? 'Fewer facts' : 'All the facts';
    });
  });

  /* 4. A link to a part of the page inside a closed <details> (About this data)
     opens it, so the target is shown rather than hidden. */
  function revealHash() {
    var id = decodeURIComponent(window.location.hash.slice(1));
    var target = id && document.getElementById(id);
    var opened = false;
    for (var el = target; el; el = el.parentElement) {
      if (el.tagName === 'DETAILS' && !el.open) { el.open = true; opened = true; }
    }
    if (opened) target.scrollIntoView();
  }
  window.addEventListener('hashchange', revealHash);
  if (window.location.hash) revealHash();

  /* 5. Copy a required credit ------------------------------------------------ */

  document.querySelectorAll('[data-copy]').forEach(function (button) {
    var target = document.querySelector(button.dataset.copy);
    var done = document.querySelector(button.dataset.copyStatus);
    if (!target) return;
    button.hidden = false;
    button.addEventListener('click', function () {
      var text = target.textContent.trim();
      function ok() { if (done) done.textContent = button.dataset.copyDone || 'Copied: ' + text; }
      function manual() {
        var range = document.createRange();
        range.selectNodeContents(target);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        if (done) done.textContent = 'Selected. Press Ctrl+C or ⌘C to copy.';
      }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, manual);
      else manual();
    });
  });

  /* 6. Compare two hikes & filtered-results trail navigation ----------------
     Pure helpers (CompareModel, between the compare markers) format records
     and validate journey state; web/tests/test_compare.py runs them under
     node against the real records. Everything below enhances existing
     .results-head, .entry[data-id] .entry__name a, and .trail-actions without
     touching finder filtering/counting or making any network call on load. */

  /* compare:begin */
  var CompareModel = (function () {
    var KM_MI = 1.609344;
    var M_FT = 0.3048;
    var numFmt = new Intl.NumberFormat('en-US');
    var ID_RE = /^[a-z0-9][a-z0-9-]{0,99}$/;
    var COUNTRIES = { US: 'United States', CA: 'Canada' };
    var US_STATES = {
      AK: 'Alaska', AL: 'Alabama', AR: 'Arkansas', AZ: 'Arizona', CA: 'California',
      CO: 'Colorado', CT: 'Connecticut', DC: 'District of Columbia', DE: 'Delaware',
      FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', IA: 'Iowa', ID: 'Idaho', IL: 'Illinois',
      IN: 'Indiana', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', MA: 'Massachusetts',
      MD: 'Maryland', ME: 'Maine', MI: 'Michigan', MN: 'Minnesota', MO: 'Missouri',
      MS: 'Mississippi', MT: 'Montana', NC: 'North Carolina', ND: 'North Dakota',
      NE: 'Nebraska', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NV: 'Nevada',
      NY: 'New York', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
      RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee',
      TX: 'Texas', UT: 'Utah', VA: 'Virginia', VT: 'Vermont', WA: 'Washington',
      WI: 'Wisconsin', WV: 'West Virginia', WY: 'Wyoming'
    };
    var CA_PROVINCES = {
      AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick',
      NL: 'Newfoundland and Labrador', NS: 'Nova Scotia', NT: 'Northwest Territories',
      NU: 'Nunavut', ON: 'Ontario', PE: 'Prince Edward Island', QC: 'Quebec',
      SK: 'Saskatchewan', YT: 'Yukon'
    };
    var ALL_CANADA = 'all provinces and territories';
    var SHAPES = { 'point-to-point': 'End to end', loop: 'Loop', network: 'Network' };
    var WALKING = {
      trail: 'On trail',
      'trail-and-road': 'Trail and road',
      'some-cross-country': 'Some cross-country',
      'mostly-cross-country': 'Mostly cross-country'
    };
    var TERRAIN = {
      alpine: 'Alpine', forest: 'Forest', desert: 'Desert', coast: 'Coast',
      prairie: 'Prairie', canyon: 'Canyon', tundra: 'Tundra', lakes: 'Lakes', farmland: 'Farmland'
    };
    var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
                  'July', 'August', 'September', 'October', 'November', 'December'];
    var LINK_IS_TEXT = {
      publisher: "The publisher's page for this book",
      author: "The author's page for this guide",
      library: 'Library record (out of print)',
      seller: "Bookseller's page"
    };
    var GPX_STATUS = {
      here: 'GPX to download here',
      partial: 'Partial GPX to download here',
      free: 'Free from its author',
      sold: 'Sold by its author',
      unpublished: 'Not published',
      elsewhere: 'Not here, see the official site'
    };
    var ORG_CUT = /, who |, with | publishes |; (?=[a-z])| \((?=[a-z])| \((?=[^)]*geometry)/;

    function esc(v) {
      return String(v == null ? '' : v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function validUrl(url) {
      return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
    }

    function validId(id) {
      return typeof id === 'string' && ID_RE.test(id);
    }

    function trailIdFromPath(pathname) {
      var m = /^\/trails\/([a-z0-9][a-z0-9-]*)\/?$/.exec(String(pathname || ''));
      return m ? m[1] : null;
    }

    function compareHashIds(hash) {
      var m = /^#compare=([a-z0-9-]+),([a-z0-9-]+)$/.exec(String(hash || ''));
      if (!m || m[1] === m[2]) return null;
      return validId(m[1]) && validId(m[2]) ? [m[1], m[2]] : null;
    }

    function joinNames(names) {
      var list = (names || []).filter(Boolean);
      if (list.length <= 1) return list.join('');
      return list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
    }

    function sentence(text) {
      var t = String(text || '').replace(/\s+$/, '');
      if (!t) return '';
      return /[.!?]$/.test(t) ? t : t + '.';
    }

    function applyPick(ids, id, toggle) {
      if (!validId(id)) return (ids || []).slice(0, 2);
      var out = [];
      (ids || []).forEach(function (x) {
        if (validId(x) && out.indexOf(x) === -1 && out.length < 2) out.push(x);
      });
      var at = out.indexOf(id);
      if (at !== -1) {
        if (toggle !== false) out.splice(at, 1);
      } else if (out.length < 2) {
        out.push(id);
      }
      return out;
    }

    function regionName(code) {
      if (code === ALL_CANADA) return 'All provinces and territories';
      return US_STATES[code] || CA_PROVINCES[code] || String(code || '');
    }

    function regionCountry(code) {
      if (code === ALL_CANADA || CA_PROVINCES[code]) return 'CA';
      if (US_STATES[code]) return 'US';
      return '';
    }

    function regionText(rec) {
      var codes = Array.isArray(rec.regions) ? rec.regions : [];
      var found = {};
      if (rec.country) found[rec.country] = true;
      codes.forEach(function (c) {
        var rc = regionCountry(c);
        if (rc) found[rc] = true;
      });
      var countries = [];
      if (found.US) countries.push(COUNTRIES.US);
      if (found.CA) countries.push(COUNTRIES.CA);
      Object.keys(found).sort().forEach(function (k) {
        if (k !== 'US' && k !== 'CA' && k) countries.push(k);
      });
      var placePart = joinNames(codes.map(regionName));
      var countryPart = countries.join(' and ');
      if (placePart && countryPart) return placePart + ', ' + countryPart;
      return placePart || countryPart || '';
    }

    function fmtInt(n) {
      return numFmt.format(Math.round(n));
    }

    function fmtKm(km) {
      var n = Number(km);
      if (!isFinite(n)) return '';
      return Number.isInteger(n) ? numFmt.format(n) : numFmt.format(Math.round(n * 10) / 10);
    }

    function lengthParts(km, miOpt) {
      var k = Number(km);
      if (!isFinite(k) || k <= 0) return null;
      var mi = miOpt != null && isFinite(Number(miOpt)) ? Number(miOpt) : k / KM_MI;
      var whole = Number.isInteger(k);
      var miText = (whole || mi >= 100) ? fmtInt(mi) + ' mi' : (Math.round(mi * 10) / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' mi';
      return { miText: miText, kmText: fmtKm(k) + ' km' };
    }

    function elevationParts(m) {
      var n = Number(m);
      if (!isFinite(n)) return null;
      return { ftText: fmtInt(n / M_FT) + ' ft', mText: fmtInt(n) + ' m' };
    }

    function fmtDays(days) {
      var arr = typeof days === 'number' ? [days] : Array.isArray(days) ? days : [];
      arr = arr.filter(function (d) { return typeof d === 'number' && isFinite(d) && d > 0; });
      if (!arr.length) return '';
      var lo = Math.min.apply(null, arr), hi = Math.max.apply(null, arr);
      var unit, a, b;
      if (hi <= 14) {
        unit = 'day'; a = Math.round(lo); b = Math.round(hi);
      } else if (hi <= 63) {
        unit = 'week'; a = Math.max(1, Math.round(lo / 7)); b = Math.max(1, Math.round(hi / 7));
      } else {
        unit = 'month'; a = Math.max(1, Math.round(lo / 30.44)); b = Math.max(1, Math.round(hi / 30.44));
      }
      if (a === b) {
        var one = a + ' ' + unit + (a === 1 ? '' : 's');
        return unit === 'day' ? one : 'about ' + one;
      }
      return a + ' to ' + b + ' ' + unit + 's';
    }

    function timeText(rec) {
      var h = rec.hike || {};
      var d = typeof h.days === 'number' ? [h.days] : Array.isArray(h.days) ? h.days : [];
      d = d.filter(function (x) { return typeof x === 'number' && isFinite(x) && x > 0; });
      var lo, hi, est = false;
      if (d.length) {
        lo = Math.min.apply(null, d);
        hi = Math.max.apply(null, d);
      } else {
        var km = Number(rec.length_km);
        if (!isFinite(km) || km <= 0) return '';
        var cross = h.travel === 'some-cross-country' || h.travel === 'mostly-cross-country';
        var slow = cross ? 12 : 20, fast = cross ? 20 : 30;
        lo = Math.max(1, Math.ceil(km / fast));
        hi = Math.max(1, Math.ceil(km / slow));
        est = true;
      }
      var text = fmtDays([lo, hi]);
      if (!text) return '';
      if (est && text.indexOf('about') !== 0) text = 'about ' + text;
      return text.charAt(0).toUpperCase() + text.slice(1);
    }

    function seasonText(rec) {
      var h = rec.hike || {};
      var phrase = String(h.season || '').trim();
      if (phrase) {
        phrase = phrase.charAt(0).toUpperCase() + phrase.slice(1);
      } else {
        var ms = Array.isArray(h.months) ? h.months.filter(function (m) { return Number.isInteger(m) && m >= 1 && m <= 12; }) : [];
        var uniq = [];
        ms.slice().sort(function (a, b) { return a - b; }).forEach(function (m) { if (uniq.indexOf(m) === -1) uniq.push(m); });
        if (!uniq.length) return '';
        phrase = uniq.length === 12 ? 'All year' : joinNames(uniq.map(function (m) { return MONTHS[m - 1]; }));
      }
      var estimated = !!phrase && (h.season_basis === 'estimate' || !!String(h.season_method || '').trim());
      if (!estimated || phrase.toLowerCase().indexOf('about') === 0) return phrase;
      return 'About ' + (phrase.toLowerCase() === 'all year' ? 'all year' : phrase);
    }

    function samePage(a, b) {
      function key(u) {
        try {
          var p = new URL(String(u || '').trim());
          return p.hostname.toLowerCase().replace(/^www\./, '') + '|' + p.pathname.replace(/\/+$/, '') + '|' + p.search;
        } catch (e) { return ''; }
      }
      var ka = key(a), kb = key(b);
      return !!ka && ka === kb;
    }

    function urlHost(u) {
      try {
        return new URL(String(u || '').trim()).hostname.toLowerCase().replace(/^www\./, '');
      } catch (e) { return ''; }
    }

    function orgName(text) {
      var s = String(text || '').split(ORG_CUT)[0].trim();
      return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
    }

    function soldGuidePage(rec, url) {
      var guides = Array.isArray(rec.guide) ? rec.guide : [];
      for (var i = 0; i < guides.length; i++) {
        var g = guides[i];
        if (!g || g.access !== 'purchase' || !validUrl(g.url)) continue;
        if (samePage(g.url, url) || (urlHost(g.url) === urlHost(url) && (g.link_is === 'publisher' || g.link_is === 'seller'))) {
          return g;
        }
      }
      return null;
    }

    function officialLink(rec) {
      var h = rec.hike || {};
      var src = rec.source || {};
      var guides = Array.isArray(rec.guide) ? rec.guide : [];
      var links = Array.isArray(rec.link) ? rec.link : [];
      if (validUrl(h.official_url)) {
        var sold = soldGuidePage(rec, h.official_url);
        if (sold) return { url: h.official_url, label: LINK_IS_TEXT[sold.link_is] || "The guide's page", isGuide: true };
        return { url: h.official_url, label: 'Official site', isGuide: false };
      }
      if (validUrl(src.publisher_url)) {
        var who = orgName(src.publisher);
        return { url: src.publisher_url, label: who ? who + ' website' : "The trail's website", isGuide: false };
      }
      var isRoute = ((rec.derived && rec.derived.kind) || rec.kind) === 'route';
      if (isRoute) {
        for (var i = 0; i < guides.length; i++) {
          if (guides[i] && validUrl(guides[i].url)) return { url: guides[i].url, label: "The route's guide", isGuide: true };
        }
      }
      for (var j = 0; j < links.length; j++) {
        if (links[j] && validUrl(links[j].url)) {
          return { url: links[j].url, label: links[j].publisher || links[j].title || 'More information', isGuide: false };
        }
      }
      return null;
    }

    function gpxCode(rec) {
      var d = rec.derived || {};
      var isRoute = (d.kind || rec.kind) === 'route';
      if (d.has_line) {
        var v = rec.verification || {};
        var diff = v.difference_percent;
        var isShort = !!(v.verified && diff != null && Math.abs(diff) > 15.0 && diff < 0);
        return isShort ? 'partial' : 'here';
      }
      if (isRoute) {
        var policy = (rec.route && rec.route.line_policy) || '';
        return { open: 'free', sold: 'sold', withheld: 'unpublished' }[policy] || 'elsewhere';
      }
      return 'elsewhere';
    }

    function gpxText(rec) {
      var status = gpxCode(rec);
      var guides = Array.isArray(rec.guide) ? rec.guide : [];
      if (status === 'sold') {
        var sellsGpx = guides.some(function (g) {
          return g && g.access === 'purchase' && /GPX|GPS/i.test((g.format || '') + ' ' + (g.title || ''));
        });
        return sellsGpx ? GPX_STATUS.sold : 'Not here, sold as a guide';
      }
      if (status === 'elsewhere') {
        var off = officialLink(rec);
        if (!off) return 'Not here';
        var guideLabels = {
          "The publisher's page for this book": 1,
          "The author's page for this guide": 1,
          'Library record (out of print)': 1,
          "Bookseller's page": 1,
          "The guide's page": 1,
          "The route's guide": 1
        };
        return guideLabels[off.label] ? 'Not here, see the guide' : GPX_STATUS.elsewhere;
      }
      return GPX_STATUS[status] || '';
    }

    function shapeAndEnds(rec) {
      var h = rec.hike || {};
      var shape = SHAPES[h.shape] || '';
      var start = String(h.start || '').trim();
      var end = String(h.end || '').trim();
      var ends = '';
      if (h.shape === 'loop') ends = start ? 'Starts and ends at ' + start : 'Starts and ends at the same place';
      else if (h.shape === 'network') ends = start ? 'Usual start: ' + start : 'Several ways to start and end';
      else if (start && end) ends = start + ' to ' + end;
      else ends = start || end;
      return { shape: shape, ends: ends };
    }

    function normalize(rec, fallback) {
      var fb = fallback || {};
      if (!rec) {
        return {
          id: fb.id || '',
          name: fb.name || fb.id || '',
          shortName: fb.shortName || '',
          href: fb.href || ('/trails/' + encodeURIComponent(fb.id || '') + '/'),
          kind: fb.kind || 'trail',
          kindLabel: fb.kind === 'route' ? 'Route' : 'Official trail',
          isNational: !!fb.isNational,
          byline: fb.byline || '',
          plateSrc: fb.plateSrc || '',
          plateAlt: fb.plateAlt || '',
          regionText: fb.regionText || '',
          length: lengthParts(fb.km, fb.mi),
          timeText: fb.timeText || '',
          seasonText: fb.seasonText || '',
          shapeText: SHAPES[fb.shape] || '',
          endsText: '',
          travelText: WALKING[fb.walking] || '',
          terrainText: (fb.terrain || []).map(function (t) { return TERRAIN[t]; }).filter(Boolean).join(', '),
          gpxText: GPX_STATUS[fb.gpx] || fb.gpxText || '',
          highPointName: '',
          highPointM: null,
          climbM: fb.climbM != null ? fb.climbM : null,
          summary: fb.desc || '',
          official: null,
          guides: [],
          links: []
        };
      }
      var h = rec.hike || {};
      var d = rec.derived || {};
      var isRoute = (d.kind || rec.kind) === 'route';
      var rInfo = rec.route || {};
      var byline = isRoute
        ? (rInfo.creator ? 'Route by ' + rInfo.creator + (rInfo.year ? ', ' + rInfo.year : '') : '')
        : (rec.designation || '');
      var se = shapeAndEnds(rec);
      var elev = d.elevation || null;
      var hpM = typeof h.high_point_m === 'number' ? h.high_point_m : (elev && elev.highest ? elev.highest.m : null);
      var hpName = h.high_point || '';
      var climbM = elev && typeof elev.ascent_m === 'number' ? elev.ascent_m : null;
      var plateSrc = fb.plateSrc || '';
      if (!plateSrc && d.files && d.files.shield) {
        plateSrc = '/trails/' + encodeURIComponent(rec.id) + '/' + d.files.shield.split('/').pop();
      }
      var off = officialLink(rec);
      var guides = (Array.isArray(rec.guide) ? rec.guide : []).filter(function (g) {
        return g && validUrl(g.url) && (!off || g.url !== off.url);
      }).map(function (g) {
        return { url: g.url, label: [g.title, g.author].filter(Boolean).join(' · ') || 'Guide' };
      });
      var links = (Array.isArray(rec.link) ? rec.link : []).filter(function (l) {
        return l && validUrl(l.url) && (!off || l.url !== off.url);
      }).map(function (l) {
        return { url: l.url, label: [l.title, l.publisher].filter(Boolean).join(' · ') || l.url };
      });
      return {
        id: rec.id,
        name: rec.name || fb.name || rec.id,
        shortName: rec.short_name || fb.shortName || '',
        href: '/trails/' + encodeURIComponent(rec.id) + '/',
        kind: isRoute ? 'route' : 'trail',
        kindLabel: isRoute ? 'Route' : 'Official trail',
        isNational: rec.tier === 'national',
        byline: byline,
        plateSrc: plateSrc,
        plateAlt: plateSrc ? (rec.name + ' logo') : '',
        regionText: regionText(rec) || fb.regionText || '',
        length: lengthParts(rec.length_km, d.length_mi),
        timeText: timeText(rec) || fb.timeText || '',
        seasonText: seasonText(rec) || fb.seasonText || '',
        shapeText: se.shape,
        endsText: se.ends,
        travelText: WALKING[h.travel] || '',
        terrainText: (Array.isArray(h.terrain) ? h.terrain : []).map(function (t) { return TERRAIN[t]; }).filter(Boolean).join(', '),
        gpxText: gpxText(rec),
        highPointName: hpName,
        highPointM: hpM,
        climbM: climbM,
        summary: String(h.summary || fb.desc || '').trim(),
        official: off,
        guides: guides,
        links: links
      };
    }

    function isRelevantJourney(journey, currentId, historyState) {
      if (!journey || !Array.isArray(journey.ids) || !validId(currentId)) return -1;
      var at = journey.ids.indexOf(currentId);
      if (at === -1) return -1;
      if (journey.expectedId === currentId) return at;
      if (historyState && historyState.oltJourney && historyState.oltTrailId === currentId) return at;
      return -1;
    }

    return {
      esc: esc,
      validUrl: validUrl,
      validId: validId,
      trailIdFromPath: trailIdFromPath,
      compareHashIds: compareHashIds,
      applyPick: applyPick,
      regionText: regionText,
      lengthParts: lengthParts,
      elevationParts: elevationParts,
      fmtDays: fmtDays,
      timeText: timeText,
      seasonText: seasonText,
      officialLink: officialLink,
      gpxText: gpxText,
      shapeAndEnds: shapeAndEnds,
      sentence: sentence,
      normalize: normalize,
      isRelevantJourney: isRelevantJourney
    };
  })();
  /* compare:end */

  var COMPARE_KEY = 'lh-compare';
  var JOURNEY_KEY = 'lh-journey';
  var sessionMem = {};

  function readSession(key) {
    try {
      var raw = window.sessionStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return sessionMem[key] || null;
    }
  }

  function writeSession(key, value) {
    sessionMem[key] = value;
    try {
      if (value == null) window.sessionStorage.removeItem(key);
      else window.sessionStorage.setItem(key, JSON.stringify(value));
    } catch (e) { /* storage blocked: lasts for this page only */ }
  }

  function loadCompareState() {
    var st = readSession(COMPARE_KEY);
    var ids = [];
    if (st && Array.isArray(st.ids)) {
      st.ids.forEach(function (id) { ids = CompareModel.applyPick(ids, id, false); });
    }
    return {
      ids: ids,
      choosing: !!(st && st.choosing),
      names: (st && st.names && typeof st.names === 'object') ? st.names : {}
    };
  }

  function saveCompareState(st) {
    writeSession(COMPARE_KEY, { ids: st.ids.slice(0, 2), choosing: !!st.choosing, names: st.names || {} });
  }

  var compareState = loadCompareState();
  var trailsPromise = null;
  var trailsById = null;

  function loadTrailsData() {
    if (trailsById) return Promise.resolve(trailsById);
    if (!trailsPromise) {
      trailsPromise = fetch('/data/trails.json', { credentials: 'same-origin' })
        .then(function (r) {
          if (!r.ok) throw new Error(r.status);
          return r.json();
        })
        .then(function (list) {
          var map = {};
          if (Array.isArray(list)) {
            list.forEach(function (rec) { if (rec && rec.id) map[rec.id] = rec; });
          }
          trailsById = map;
          return map;
        })
        .catch(function (err) {
          trailsPromise = null;
          throw err;
        });
    }
    return trailsPromise;
  }

  function entryFallback(id) {
    var li = entryFor(id);
    if (!li) return null;
    var d = li.dataset;
    var nameLink = li.querySelector('.entry__name a');
    var name = nameLink ? nameLink.textContent.trim() : id;
    var href = nameLink ? nameLink.getAttribute('href') : ('/trails/' + encodeURIComponent(id) + '/');
    var img = li.querySelector('.entry__plate img');
    var descEl = li.querySelector('.entry__desc');
    var whereEl = li.querySelector('.entry__where');
    var timeEl = li.querySelector('.entry__time dd');
    var seasonEl = li.querySelector('.entry__season dd');
    var gpxEl = li.querySelector('.entry__line .line__status');
    var byEl = li.querySelector('.entry__by');
    var abbrEl = li.querySelector('.entry__abbr');
    return {
      id: id,
      name: name,
      shortName: abbrEl ? abbrEl.textContent.trim() : '',
      href: href,
      kind: d.kind || 'trail',
      isNational: !!li.querySelector('.tag--nst'),
      byline: byEl ? byEl.textContent.trim() : '',
      plateSrc: img ? img.getAttribute('src') : '',
      regionText: whereEl ? whereEl.textContent.trim() : '',
      km: Number(d.km),
      timeText: timeEl ? timeEl.textContent.replace(/\bestimate\b/i, '').trim() : '',
      seasonText: seasonEl ? seasonEl.textContent.replace(/\bestimate\b/i, '').trim() : '',
      shape: d.shape || '',
      walking: d.walking || '',
      terrain: (d.terrain || '').split(' ').filter(Boolean),
      gpx: d.gpx || '',
      gpxText: gpxEl ? gpxEl.textContent.trim() : '',
      climbM: d.climb ? Number(d.climb) : null,
      desc: descEl ? descEl.textContent.trim() : ''
    };
  }

  function rememberName(id, name) {
    if (id && name) compareState.names[id] = name;
  }

  /* Gather names of any entries already on this page. */
  document.querySelectorAll('.entry[data-id]').forEach(function (li) {
    var a = li.querySelector('.entry__name a');
    if (a) rememberName(li.dataset.id, a.textContent.trim());
  });

  function labelOf(id) {
    var li = entryFor(id);
    if (li) {
      var a = li.querySelector('.entry__name a');
      if (a) return a.textContent.trim();
    }
    return compareState.names[id] || id;
  }

  /* Comparison view inside <main> ------------------------------------------- */
  var mainEl = document.getElementById('main') || document.querySelector('main');
  var compareViewEl = null;
  var compareActive = false;
  var compareTriggerEl = null;
  var compareReturnY = 0;

  function lenMarkup(parts) {
    if (!parts) return '';
    return '<span class="len len--inline"><span class="len__mi">' + CompareModel.esc(parts.miText) +
      '</span><span class="len__km">' + CompareModel.esc(parts.kmText) + '</span></span>';
  }

  function elevMarkup(m) {
    var parts = CompareModel.elevationParts(m);
    if (!parts) return '';
    return '<span class="len len--inline"><span class="len__mi">' + CompareModel.esc(parts.ftText) +
      '</span><span class="len__km">' + CompareModel.esc(parts.mText) + '</span></span>';
  }

  function renderCompareCard(item) {
    var e = CompareModel.esc;
    var badges = '';
    if (item.kind === 'route') badges += '<span class="tag tag--route">Route</span>';
    else badges += '<span class="tag">Official trail</span>';
    if (item.isNational) badges += '<span class="tag tag--nst">National Scenic Trail</span>';

    var plate = item.plateSrc
      ? '<div class="plate compare-card__plate"><img src="' + e(item.plateSrc) + '" alt="' + e(item.plateAlt) + '" loading="lazy" decoding="async"></div>'
      : '';

    var saveBtn = '<button class="button button--quiet save compare-card__save" type="button" data-save="' + e(item.id) +
      '" aria-pressed="false"><svg class="star" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path d="m12 2.9 2.8 5.7 6.3.9-4.5 4.4 1.1 6.2L12 17.2l-5.7 3 1.1-6.2-4.5-4.4 6.3-.9z"/></svg>' +
      '<span class="save__word" aria-hidden="true">Save</span><span class="vh">Save ' + e(item.name) + '</span></button>';

    var actions = '';
    if (item.official && CompareModel.validUrl(item.official.url)) {
      actions += '<a class="button button--primary" target="_blank" rel="noopener" href="' + e(item.official.url) + '">' +
        e(item.official.label) + ' <span aria-hidden="true">↗</span></a>';
    }
    actions += '<a class="button button--quiet" href="' + e(item.href) + '">Full trail guide <span aria-hidden="true">→</span></a>';

    var facts = [];
    function addFact(label, htmlVal) {
      if (htmlVal) facts.push('<div class="compare-fact"><dt>' + e(label) + '</dt><dd>' + htmlVal + '</dd></div>');
    }
    addFact('Region', e(item.regionText || 'Not on file'));
    addFact('Distance', item.length ? lenMarkup(item.length) : '');
    addFact('Typical time', e(item.timeText || 'Not on file'));
    addFact('Season', e(item.seasonText || 'Not on file'));
    var shapeVal = e(item.shapeText || 'Not on file');
    if (item.endsText) shapeVal += '<small>' + e(item.endsText) + '</small>';
    addFact('Shape', shapeVal);
    addFact('Travel', e(item.travelText || 'Not on file'));
    if (item.terrainText) addFact('Terrain', e(item.terrainText));
    if (item.gpxText) addFact('GPX', e(item.gpxText));
    if (item.highPointM != null) {
      var hp = (item.highPointName ? e(item.highPointName) + ', ' : '') + elevMarkup(item.highPointM);
      addFact('High point', hp);
    }
    if (item.climbM != null) addFact('Climb', elevMarkup(item.climbM));

    var extraLinks = item.guides.concat(item.links).slice(0, 4).map(function (l) {
      return '<li><a target="_blank" rel="noopener" href="' + e(l.url) + '">' + e(l.label) + ' ↗</a></li>';
    }).join('');

    return '<article class="compare-card" data-compare-id="' + e(item.id) + '">' +
      '<div class="compare-card__top">' + plate +
        '<div class="compare-card__head">' +
          '<p class="compare-card__badges">' + badges + '</p>' +
          '<h2 class="compare-card__name"><a href="' + e(item.href) + '">' + e(item.name) + '</a>' +
            (item.shortName ? ' <span class="entry__abbr">' + e(item.shortName) + '</span>' : '') + '</h2>' +
          (item.byline ? '<p class="compare-card__by">' + e(item.byline) + '</p>' : '') +
        '</div>' +
        saveBtn +
      '</div>' +
      '<p class="compare-card__actions">' + actions + '</p>' +
      '<dl class="compare-card__facts">' + facts.join('') + '</dl>' +
      (item.summary ? '<p class="compare-card__summary">' + e(item.summary) + '</p>' : '') +
      (extraLinks ? '<div class="compare-card__more"><h3>Guides &amp; links</h3><ul>' + extraLinks + '</ul></div>' : '') +
      '<p class="compare-card__foot"><a href="' + e(item.href) + '">Full record &amp; sources →</a>' +
        ' <a href="/trails/' + encodeURIComponent(item.id) + '/trail.toml">TOML</a></p>' +
    '</article>';
  }

  function ensureCompareView() {
    if (compareViewEl || !mainEl) return compareViewEl;
    compareViewEl = document.createElement('section');
    compareViewEl.id = 'compare-view';
    compareViewEl.className = 'container section compare-view';
    compareViewEl.setAttribute('aria-labelledby', 'compare-view-title');
    compareViewEl.hidden = true;
    mainEl.insertBefore(compareViewEl, mainEl.firstChild);
    compareViewEl.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-compare-close], [data-compare-reset], [data-compare-retry]') : null;
      if (!btn) return;
      if (btn.hasAttribute('data-compare-close')) {
        closeCompare(false);
      } else if (btn.hasAttribute('data-compare-reset')) {
        compareState.ids = [];
        compareState.choosing = false;
        saveCompareState(compareState);
        closeCompare(true);
      } else if (btn.hasAttribute('data-compare-retry')) {
        openCompare(compareState.ids, false);
      }
    });
    return compareViewEl;
  }

  function setMainChildrenHidden(hide) {
    if (!mainEl) return;
    Array.prototype.forEach.call(mainEl.children, function (el) {
      if (el === compareViewEl) return;
      if (hide) {
        if (!el.hidden) {
          el.setAttribute('data-compare-hidden', '1');
          el.hidden = true;
        }
      } else if (el.hasAttribute('data-compare-hidden')) {
        el.removeAttribute('data-compare-hidden');
        el.hidden = false;
      }
    });
  }

  function renderCompareContents(ids, byId, err) {
    var view = ensureCompareView();
    if (!view) return;
    var onTrail = !!CompareModel.trailIdFromPath(window.location.pathname);
    var backLabel = onTrail ? '← Back to trail' : '← Results';
    var bar = '<div class="compare-view__bar">' +
      '<button type="button" class="button button--quiet" data-compare-close>' + backLabel + '</button>' +
      '<div class="compare-view__heading">' +
        '<p class="kicker">Side by side</p>' +
        '<h1 class="compare-view__title" id="compare-view-title" tabindex="-1">Compare two hikes</h1>' +
      '</div>' +
      '<button type="button" class="button button--quiet" data-compare-reset>Clear comparison</button>' +
    '</div>';

    var items = ids.map(function (id) {
      var fb = entryFallback(id);
      var rec = byId ? byId[id] : null;
      if (!rec && !fb) return null;
      if (rec) rememberName(rec.id, rec.name);
      return CompareModel.normalize(rec, fb);
    });

    var body = '';
    if (err && items.some(function (x) { return !x; })) {
      body = '<div class="notice"><p>Could not load trail data for comparison.</p>' +
        '<p><button type="button" class="button button--quiet" data-compare-retry>Try again</button></p></div>';
    } else if (items.some(function (x) { return !x; })) {
      body = '<p class="compare-view__loading" role="status">Loading trail details…</p>';
    } else {
      body = '<div class="compare-grid">' + items.map(renderCompareCard).join('') + '</div>';
    }
    view.innerHTML = bar + body;
    syncSaved();
  }

  var compareRequestGen = 0;

  function openCompare(ids, pushUrl) {
    if (!mainEl || !ids || ids.length !== 2) return;
    var clean = [];
    ids.forEach(function (id) { clean = CompareModel.applyPick(clean, id, false); });
    if (clean.length !== 2) return;

    if (!compareActive) {
      compareReturnY = window.scrollY || 0;
      compareTriggerEl = document.activeElement;
    }
    compareState.ids = clean;
    compareState.choosing = false;
    saveCompareState(compareState);

    var view = ensureCompareView();
    setMainChildrenHidden(true);
    view.hidden = false;
    compareActive = true;
    syncCompareUI();

    if (pushUrl) {
      var hash = '#compare=' + clean.map(encodeURIComponent).join(',');
      if (window.location.hash !== hash) {
        try {
          window.history.pushState({ oltCompare: clean }, '', window.location.pathname + window.location.search + hash);
        } catch (e) { /* ignore history restrictions */ }
      }
    }

    var gen = ++compareRequestGen;
    renderCompareContents(clean, trailsById, false);
    window.scrollTo(0, 0);
    var title = document.getElementById('compare-view-title');
    if (title) title.focus({ preventScroll: true });

    if (!trailsById) {
      loadTrailsData().then(function (map) {
        if (gen !== compareRequestGen || !compareActive) return;
        renderCompareContents(clean, map, false);
        saveCompareState(compareState);
        syncCompareUI();
      }, function () {
        if (gen !== compareRequestGen || !compareActive) return;
        renderCompareContents(clean, null, true);
      });
    }
  }

  function hideCompareView() {
    if (!compareActive || !compareViewEl) return;
    compareRequestGen += 1;
    compareViewEl.hidden = true;
    compareActive = false;
    setMainChildrenHidden(false);
    syncCompareUI();
    window.scrollTo(0, compareReturnY);
    if (compareTriggerEl && typeof compareTriggerEl.focus === 'function' && document.contains(compareTriggerEl) && compareTriggerEl.offsetParent !== null) {
      compareTriggerEl.focus({ preventScroll: true });
    } else {
      var fallbackFocus = document.querySelector('[data-compare-toggle], [data-compare-from]');
      if (fallbackFocus) fallbackFocus.focus({ preventScroll: true });
    }
    compareTriggerEl = null;
  }

  function closeCompare(clearPicks) {
    if (clearPicks) {
      compareState.ids = [];
      compareState.choosing = false;
      saveCompareState(compareState);
    }
    if (CompareModel.compareHashIds(window.location.hash)) {
      if (window.history.state && window.history.state.oltCompare) {
        window.history.back();
        return;
      }
      try {
        window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      } catch (e) { /* ignore */ }
    }
    hideCompareView();
  }

  /* Listing page controls + dock + row checkboxes ------------------------- */
  var dockEl = null;
  var resultControls = [];

  function ensureDock() {
    if (dockEl) return dockEl;
    dockEl = document.createElement('div');
    dockEl.className = 'compare-dock';
    dockEl.setAttribute('role', 'region');
    dockEl.setAttribute('aria-label', 'Compare hikes');
    dockEl.hidden = true;
    dockEl.innerHTML =
      '<div class="compare-dock__text" data-dock-text></div>' +
      '<div class="compare-dock__actions">' +
        '<button type="button" class="button button--primary compare-dock__go" data-dock-go hidden>Compare 2</button>' +
        '<button type="button" class="button button--quiet compare-dock__clear" data-dock-clear hidden>Clear picks</button>' +
        '<button type="button" class="button button--quiet compare-dock__done" data-dock-done>Done</button>' +
      '</div>';
    document.body.appendChild(dockEl);
    dockEl.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('button') : null;
      if (!btn) return;
      if (btn.hasAttribute('data-dock-go')) {
        openCompare(compareState.ids, true);
      } else if (btn.hasAttribute('data-dock-clear')) {
        compareState.ids = [];
        compareState.choosing = false;
        saveCompareState(compareState);
        syncCompareUI();
      } else if (btn.hasAttribute('data-dock-done')) {
        compareState.choosing = false;
        saveCompareState(compareState);
        syncCompareUI();
      }
    });
    return dockEl;
  }

  var currentTrailId = CompareModel.trailIdFromPath(window.location.pathname);

  function syncCompareUI() {
    var ids = compareState.ids;
    var choosing = compareState.choosing && ids.length < 2;
    if (compareState.choosing && ids.length === 2) choosing = true;

    resultControls.forEach(function (ctrl) {
      var root = ctrl.root;
      var showChecks = compareState.choosing;
      root.classList.toggle('is-choosing', showChecks);
      ctrl.toggle.setAttribute('aria-pressed', showChecks ? 'true' : 'false');
      ctrl.toggle.classList.toggle('is-ready', ids.length === 2);
      if (ids.length === 2) ctrl.toggle.textContent = 'Compare 2';
      else if (showChecks) ctrl.toggle.textContent = 'Pick two · ' + ids.length + '/2';
      else if (ids.length === 1) ctrl.toggle.textContent = 'Compare (1/2)';
      else ctrl.toggle.textContent = 'Compare';
      ctrl.clear.hidden = ids.length === 0;

      root.querySelectorAll('.entry[data-id]').forEach(function (li) {
        var id = li.dataset.id;
        var picked = ids.indexOf(id) !== -1;
        li.classList.toggle('is-picked', picked);
        var box = li.querySelector('[data-compare-pick]');
        if (box) {
          box.checked = picked;
          box.disabled = !picked && ids.length === 2;
        }
      });
    });

    /* Dock: visible on listing pages when choosing or when picks exist, hidden while comparing. */
    if (resultControls.length && !compareActive && (compareState.choosing || ids.length > 0)) {
      var dock = ensureDock();
      dock.hidden = false;
      document.body.classList.add('has-compare-dock');
      var textEl = dock.querySelector('[data-dock-text]');
      var goBtn = dock.querySelector('[data-dock-go]');
      var clearBtn = dock.querySelector('[data-dock-clear]');
      var doneBtn = dock.querySelector('[data-dock-done]');
      if (ids.length === 2) {
        textEl.textContent = labelOf(ids[0]) + ' vs ' + labelOf(ids[1]);
        goBtn.hidden = false;
        clearBtn.hidden = false;
        doneBtn.hidden = true;
      } else if (ids.length === 1) {
        textEl.textContent = 'Picked 1/2: ' + labelOf(ids[0]) + ' · Pick one more';
        goBtn.hidden = true;
        clearBtn.hidden = false;
        doneBtn.hidden = !compareState.choosing;
      } else {
        textEl.textContent = 'Pick two hikes to compare (0/2)';
        goBtn.hidden = true;
        clearBtn.hidden = true;
        doneBtn.hidden = false;
      }
    } else if (dockEl) {
      dockEl.hidden = true;
      document.body.classList.remove('has-compare-dock');
    }

    /* Trail detail page .trail-actions Compare button */
    if (currentTrailId) {
      document.querySelectorAll('[data-compare-from]').forEach(function (btn) {
        if (ids.length === 1 && ids[0] !== currentTrailId) {
          btn.textContent = 'Compare with ' + labelOf(ids[0]);
          btn.classList.add('is-ready');
        } else if (ids.length === 1 && ids[0] === currentTrailId) {
          btn.textContent = 'Picked to compare (1/2)';
          btn.classList.remove('is-ready');
        } else if (ids.length === 2 && ids.indexOf(currentTrailId) !== -1) {
          btn.textContent = 'View comparison (2)';
          btn.classList.add('is-ready');
        } else {
          btn.textContent = 'Compare';
          btn.classList.remove('is-ready');
        }
      });
    }
  }

  function initListingCompare() {
    var pickTemplate = document.createElement('label');
    pickTemplate.className = 'compare-pick';
    var cbTpl = document.createElement('input');
    cbTpl.type = 'checkbox';
    cbTpl.className = 'compare-pick__input';
    var boxTpl = document.createElement('span');
    boxTpl.className = 'compare-pick__box';
    boxTpl.setAttribute('aria-hidden', 'true');
    pickTemplate.appendChild(cbTpl);
    pickTemplate.appendChild(boxTpl);

    document.querySelectorAll('.results').forEach(function (resultsRoot) {
      var tools = resultsRoot.querySelector('.results-head .results-tools');
      var entries = resultsRoot.querySelectorAll('.entry[data-id]');
      if (!tools || !entries.length) return;

      var clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'button button--quiet compare-clear';
      clearBtn.setAttribute('data-compare-clear', '');
      clearBtn.hidden = true;
      clearBtn.textContent = 'Clear picks';

      var toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'button button--quiet compare-toggle';
      toggleBtn.setAttribute('data-compare-toggle', '');
      toggleBtn.setAttribute('aria-pressed', 'false');
      toggleBtn.textContent = 'Compare';

      tools.appendChild(clearBtn);
      tools.appendChild(toggleBtn);

      entries.forEach(function (li) {
        if (li.querySelector('[data-compare-pick]')) return;
        var id = li.dataset.id;
        var a = li.querySelector('.entry__name a');
        var name = a ? a.textContent.trim() : id;
        var lbl = pickTemplate.cloneNode(true);
        var cb = lbl.querySelector('input');
        cb.setAttribute('data-compare-pick', id);
        cb.setAttribute('aria-label', 'Compare ' + name);
        li.appendChild(lbl);
      });

      toggleBtn.addEventListener('click', function () {
        if (compareState.ids.length === 2) {
          openCompare(compareState.ids, true);
          return;
        }
        compareState.choosing = !compareState.choosing;
        saveCompareState(compareState);
        syncCompareUI();
      });

      clearBtn.addEventListener('click', function () {
        compareState.ids = [];
        compareState.choosing = false;
        saveCompareState(compareState);
        syncCompareUI();
      });

      resultsRoot.addEventListener('change', function (e) {
        var box = e.target && e.target.hasAttribute && e.target.hasAttribute('data-compare-pick') ? e.target : null;
        if (!box) return;
        var id = box.getAttribute('data-compare-pick');
        rememberName(id, labelOf(id));
        compareState.ids = CompareModel.applyPick(compareState.ids, id, true);
        if (compareState.ids.length > 0) compareState.choosing = true;
        saveCompareState(compareState);
        syncCompareUI();
      });

      resultControls.push({ root: resultsRoot, toggle: toggleBtn, clear: clearBtn });
    });
  }

  /* Record journey: remember ordered visible IDs + return URL from lists -- */
  function visibleIdsIn(root) {
    var ids = [], names = {};
    (root || document).querySelectorAll('.entry[data-id]').forEach(function (li) {
      if (li.hidden) return;
      var ol = li.closest('ol.entries');
      if (ol && ol.hidden) return;
      var id = li.dataset.id;
      if (!CompareModel.validId(id)) return;
      ids.push(id);
      var a = li.querySelector('.entry__name a');
      if (a) names[id] = a.textContent.trim();
    });
    return { ids: ids, names: names };
  }

  function currentListReturnUrl() {
    var hash = window.location.hash;
    if (CompareModel.compareHashIds(hash)) hash = '';
    return window.location.pathname + window.location.search + hash;
  }

  function captureJourney(root, clickedId) {
    var info = visibleIdsIn(root);
    if (info.ids.indexOf(clickedId) === -1) return;
    writeSession(JOURNEY_KEY, {
      ids: info.ids,
      names: info.names,
      returnUrl: currentListReturnUrl(),
      expectedId: clickedId,
      scrollY: window.scrollY || 0,
      restoreScroll: false
    });
  }

  function initListingJourney() {
    if (currentTrailId) return;
    var j = readSession(JOURNEY_KEY);
    if (j && j.restoreScroll && j.returnUrl) {
      var here = window.location.pathname + window.location.search;
      if (j.returnUrl.split('#')[0] === here) {
        var y = Number(j.scrollY) || 0;
        j.restoreScroll = false;
        writeSession(JOURNEY_KEY, j);
        window.scrollTo(0, y);
      }
    }

    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest ? e.target.closest('.entry[data-id] .entry__name a') : null;
      if (a) {
        var li = a.closest('.entry[data-id]');
        var root = li ? li.closest('.results') : null;
        if (li && root) captureJourney(root, li.dataset.id);
        return;
      }
      var mapLink = e.target.closest ? e.target.closest('.maplibregl-popup-content a[href^="/trails/"]') : null;
      if (mapLink) {
        var tid = CompareModel.trailIdFromPath(mapLink.pathname);
        var results = document.querySelector('.results');
        if (tid && results) captureJourney(results, tid);
      }
    });
  }

  function initTrailDetail() {
    if (!currentTrailId) return;
    var h1 = document.querySelector('.titleblock h1');
    var trailName = h1 ? h1.textContent.trim() : currentTrailId;
    rememberName(currentTrailId, trailName);

    /* 1. Compare from detail (.trail-actions) */
    var actions = document.querySelector('.trail-actions');
    if (actions && !actions.querySelector('[data-compare-from]')) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'button button--quiet trail-actions__compare';
      btn.setAttribute('data-compare-from', currentTrailId);
      btn.textContent = 'Compare';
      btn.addEventListener('click', function () {
        var ids = compareState.ids;
        if (ids.length === 1 && ids[0] !== currentTrailId) {
          var pair = [ids[0], currentTrailId];
          compareState.ids = pair;
          compareState.choosing = false;
          saveCompareState(compareState);
          openCompare(pair, true);
          return;
        }
        if (ids.length === 2 && ids.indexOf(currentTrailId) !== -1) {
          openCompare(ids, true);
          return;
        }
        compareState.ids = [currentTrailId];
        compareState.choosing = true;
        rememberName(currentTrailId, trailName);
        saveCompareState(compareState);
        var j = readSession(JOURNEY_KEY);
        window.location.href = (j && j.returnUrl) ? j.returnUrl : '/';
      });
      actions.appendChild(btn);
    }

    /* 2. Previous / Next / Back to filtered results (only on relevant journeys) */
    var journey = readSession(JOURNEY_KEY);
    var at = CompareModel.isRelevantJourney(journey, currentTrailId, window.history.state);
    if (at === -1) return;

    try {
      var nextState = Object.assign({}, window.history.state || {}, { oltJourney: true, oltTrailId: currentTrailId });
      window.history.replaceState(nextState, '');
    } catch (e) { /* ignore */ }
    if (journey.expectedId) {
      journey.expectedId = '';
      writeSession(JOURNEY_KEY, journey);
    }

    var trailHead = document.querySelector('.trail-head');
    if (!trailHead || trailHead.querySelector('.journey-bar')) return;

    var bar = document.createElement('nav');
    bar.className = 'journey-bar';
    bar.setAttribute('aria-label', 'Results navigation');

    var back = document.createElement('a');
    back.className = 'journey-bar__back';
    back.href = journey.returnUrl || '/';
    back.textContent = '← Results';
    back.addEventListener('click', function () {
      var cur = readSession(JOURNEY_KEY);
      if (cur) {
        cur.restoreScroll = true;
        writeSession(JOURNEY_KEY, cur);
      }
    });
    bar.appendChild(back);

    var ids = journey.ids;
    var names = journey.names || {};
    if (ids.length > 1) {
      var steps = document.createElement('div');
      steps.className = 'journey-bar__steps';

      function stepLink(targetId, label, prefix) {
        var link = document.createElement('a');
        link.className = 'journey-bar__step';
        link.href = '/trails/' + encodeURIComponent(targetId) + '/';
        link.textContent = label;
        link.setAttribute('aria-label', prefix + ': ' + (names[targetId] || targetId));
        link.addEventListener('click', function () {
          var cur = readSession(JOURNEY_KEY);
          if (cur) {
            cur.expectedId = targetId;
            writeSession(JOURNEY_KEY, cur);
          }
        });
        return link;
      }

      if (at > 0) steps.appendChild(stepLink(ids[at - 1], '‹ Prev', 'Previous hike'));
      var pos = document.createElement('span');
      pos.className = 'journey-bar__pos';
      pos.textContent = (at + 1) + ' of ' + ids.length;
      steps.appendChild(pos);
      if (at < ids.length - 1) steps.appendChild(stepLink(ids[at + 1], 'Next ›', 'Next hike'));
      bar.appendChild(steps);
    }

    var crumb = trailHead.querySelector('.breadcrumb');
    if (crumb && crumb.nextSibling) trailHead.insertBefore(bar, crumb.nextSibling);
    else trailHead.insertBefore(bar, trailHead.firstChild);
  }

  function syncCompareFromHash() {
    var hashIds = CompareModel.compareHashIds(window.location.hash);
    if (hashIds) {
      openCompare(hashIds, false);
    } else if (compareActive) {
      hideCompareView();
    }
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && compareActive) {
      e.preventDefault();
      closeCompare(false);
    }
  });
  window.addEventListener('popstate', syncCompareFromHash);
  window.addEventListener('hashchange', syncCompareFromHash);

  initListingCompare();
  initListingJourney();
  initTrailDetail();
  syncCompareUI();
  syncCompareFromHash();
})();
