// Runs inside the current Last.fm tab. Requests and downloads stay in that browser.
async function openExporter(profileUrl = location.href) {
  const username = profileFrom(profileUrl);
  if (document.getElementById('lastfm-local-exporter')) {
    document.getElementById('lastfm-local-exporter').scrollIntoView();
    return;
  }
  const host = document.createElement('section');
  host.id = 'lastfm-local-exporter';
  host.style.cssText = 'position:fixed;z-index:2147483647;right:16px;top:16px;width:min(480px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;background:white;border:2px solid #d51007;border-radius:6px;box-shadow:0 8px 32px #0005';
  const ui = host.attachShadow({ mode: 'open' });
  ui.innerHTML = `
    <style>
      :host{font:16px system-ui;color:#222}*{box-sizing:border-box}
      section{padding:18px}h2{font-size:21px;margin:0 0 8px}p{font-size:14px;line-height:1.5}
      label{display:block;font-size:14px;font-weight:600;margin:12px 0 4px}
      input,select,textarea,button{font:inherit;padding:8px;border:1px solid #999;border-radius:3px}
      input,select,textarea{width:100%}button{cursor:pointer;background:white}
      button:disabled{opacity:.5;cursor:default}.primary{background:#c4141b;color:white;border-color:#c4141b}
      .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.actions{display:flex;gap:8px;margin-top:14px;flex-wrap:wrap}
      [hidden]{display:none!important}:focus-visible{outline:2px solid #c4141b;outline-offset:2px}
      #status{white-space:pre-wrap}small{color:#555}
    </style>
    <section aria-label="Last.fm page exporter">
      <h2>Export your library</h2>
      <p id="account"></p>
      <form>
        <label for="kind">Data</label>
        <select id="kind">
          <option value="artists">Top artists</option><option value="albums">Top albums</option>
          <option value="tracks">Top tracks</option><option value="loved">Loved tracks</option>
          <option value="scrobbles">Scrobbling history</option>
        </select>
        <label for="period">Time period</label>
        <select id="period">
          <option value="ALL">All time</option><option value="LAST_7_DAYS">Last 7 days</option>
          <option value="LAST_30_DAYS">Last 30 days</option><option value="LAST_90_DAYS">Last 90 days</option>
          <option value="LAST_180_DAYS">Last 180 days</option><option value="LAST_365_DAYS">Last 365 days</option>
          <option value="custom">Custom dates</option>
        </select>
        <div class="grid" id="dates" hidden>
          <label>From<input id="from" type="date"></label><label>Through<input id="to" type="date"></label>
        </div>
        <div class="grid" id="ranks">
          <label>From rank<input id="start" type="number" min="1" step="1" value="1"></label>
          <label>Through rank<input id="end" type="number" min="1" step="1" placeholder="All"></label>
        </div>
        <label for="artists">Filter by artist (optional)</label>
        <textarea id="artists" rows="2" placeholder="One artist per line, or separated by commas"></textarea>
        <small>Leave empty to include all artists. Ranks apply after this filter.</small>
        <label for="format">File format</label>
        <select id="format"><option value="csv">CSV</option><option value="json">JSON</option></select>
        <div class="actions">
          <button class="primary" type="submit">Fetch export</button>
          <button id="cancel" type="button" hidden>Cancel</button>
          <button id="download" type="button" hidden>Download</button>
          <button id="close" type="button">Close</button>
        </div>
      </form>
      <p id="status" role="status" aria-live="polite"></p>
      <small>Keep this tab open. Pages load sequentially, with at least two seconds between requests.
      Full history may take hours. Dates preserve Last.fm’s displayed minute precision and account time zone.</small>
    </section>`;
  document.body.append(host);
  const get = (id) => ui.getElementById(id);
  const form = ui.querySelector('form');
  const status = get('status');
  get('account').textContent = 'Account: ' + username;
  let controller;
  let result;
  const inputs = [...form.querySelectorAll('input, select, textarea')];

  function update() {
    const ranked = ['artists', 'albums', 'tracks'].includes(get('kind').value);
    const loved = get('kind').value === 'loved';
    get('period').disabled = loved || !!controller;
    get('ranks').hidden = !ranked;
    get('start').disabled = !ranked || !!controller;
    get('end').disabled = !ranked || !!controller;
    get('dates').hidden = loved || get('period').value !== 'custom';
    get('from').disabled = get('dates').hidden || !!controller;
    get('to').disabled = get('dates').hidden || !!controller;
  }
  function resetResult() {
    result = undefined;
    get('download').hidden = true;
    status.textContent = '';
    update();
  }
  form.addEventListener('change', resetResult);
  form.addEventListener('input', resetResult);
  get('close').addEventListener('click', () => { controller?.abort(); host.remove(); });
  get('cancel').addEventListener('click', () => controller?.abort());

  function pause(ms, signal) {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, ms);
      function abort() { clearTimeout(timer); reject(signal.reason); }
      signal.addEventListener('abort', abort, { once: true });
    });
  }

  async function fetchDocument(url, signal) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      signal.throwIfAborted();
      let response;
      try {
        response = await fetch(url.href, {
          method: 'GET', credentials: 'same-origin', redirect: 'error', signal,
        });
      } catch (error) {
        signal.throwIfAborted();
        if (attempt === 3) throw Error('The page request failed. Open it normally to check your connection or sign-in.');
        await pause(2000 * 2 ** attempt, signal);
        continue;
      }
      if (response.status === 429 || response.status >= 500) {
        if (attempt === 3) throw Error('Last.fm is busy or limiting requests. Please try later.');
        const header = response.headers.get('Retry-After');
        const seconds = Number(header) || (Date.parse(header) - Date.now()) / 1000 || 0;
        await pause(Math.max(seconds * 1000, 4000 * 2 ** attempt), signal);
        continue;
      }
      if (!response.ok) throw Error('Last.fm returned HTTP ' + response.status + '. Open the page normally before retrying.');
      if (!response.headers.get('content-type')?.includes('text/html')) throw Error('Last.fm returned an unexpected page format.');
      // Fetched documents stay detached. Their scripts never execute.
      const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
      if (doc.querySelector('form[action*="/login"]') || doc.querySelector('#challenge-form')) {
        throw Error('Last.fm requires sign-in or verification. Complete it in the normal page, then try again.');
      }
      return doc;
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (controller) return;
    resetResult();
    const kind = get('kind').value;
    const ranked = ['artists', 'albums', 'tracks'].includes(kind);
    let url;
    let bounds;
    try {
      url = pageUrl(username, kind, get('period').value, get('from').value, get('to').value);
      bounds = ranked ? rankBounds(get('start').value, get('end').value) : { start: 1, end: null };
    } catch (error) { status.textContent = error.message; return; }
    const selected = new Set(get('artists').value.split(/[,\r\n]/).map(fold).filter(Boolean));
    controller = new AbortController();
    const signal = controller.signal;
    inputs.forEach((input) => { input.disabled = true; });
    form.querySelector('[type=submit]').disabled = true;
    get('cancel').hidden = false;
    const rows = [];
    let matched = 0;
    let pages = 0;
    let lastRank = 0;
    const visited = new Set();
    const fingerprints = new Set();
    const period = kind === 'loved' ? 'ALL' : get('period').value;
    const format = get('format').value;
    try {
      while (url) {
        signal.throwIfAborted();
        if (visited.has(url.href)) throw Error('A page repeated. Export stopped to avoid duplicate data.');
        visited.add(url.href);
        status.textContent = 'Reading page ' + (pages + 1) + ' · ' + rows.length + ' export rows';
        const page = parsePage(await fetchDocument(url, signal), kind, url);
        const fingerprint = JSON.stringify(page.rows);
        if (page.rows.length && fingerprints.has(fingerprint)) throw Error('Last.fm repeated page contents. Please retry later.');
        fingerprints.add(fingerprint);
        pages += 1;
        for (const row of page.rows) {
          if (ranked && row.library_rank !== lastRank + 1) throw Error('Chart ranks changed during the export. Please retry.');
          if (ranked) lastRank = row.library_rank;
          if (selected.size && !selected.has(fold(row.artist))) continue;
          matched += 1;
          if (matched < bounds.start || (bounds.end !== null && matched > bounds.end)) continue;
          rows.push(ranked ? { rank: matched, ...row } : row);
        }
        if (bounds.end !== null && matched >= bounds.end) break;
        url = page.next;
        if (url) await pause(2000, signal);
      }
      result = { rows, kind, format, period, bounds };
      get('download').hidden = false;
      status.textContent = rows.length + ' rows ready from ' + pages + ' pages. Click Download.';
    } catch (error) {
      status.textContent = signal.aborted
        ? 'Cancelled. Start a new export when ready.'
        : error.message + ' No file was prepared.';
    } finally {
      controller = undefined;
      inputs.forEach((input) => { input.disabled = false; });
      form.querySelector('[type=submit]').disabled = false;
      get('cancel').hidden = true;
      update();
    }
  });

  get('download').addEventListener('click', () => {
    if (!result) return;
    const { rows, kind, format, period, bounds } = result;
    const body = format === 'json' ? JSON.stringify(rows, null, 2) : csvFile(rows, fieldsFor(kind));
    const blob = new Blob([body], { type: format === 'json' ? 'application/json' : 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    const account = username.replace(/[^a-zA-Z0-9_-]/g, '_');
    link.download = account + '-' + kind + '-' + period + '-' + bounds.start + '-' + (bounds.end ?? 'all') + '.' + format;
    ui.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  });
  update();
}

openExporter().catch((error) => window.alert(error.message));
