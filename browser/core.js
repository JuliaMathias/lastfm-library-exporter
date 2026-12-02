// Reads only library table fields and validated pagination URLs from Last.fm documents.
export const kinds = ['artists', 'albums', 'tracks', 'scrobbles', 'loved'];
export const fold = (name) => name.trim().normalize('NFC').toLowerCase();

export function profileFrom(url) {
  const parsed = new URL(url);
  const match = parsed.pathname.match(/^\/user\/([^/]+)(?:\/|$)/);
  if (parsed.origin !== 'https://www.last.fm' || !match) throw Error('Open your profile on www.last.fm first.');
  return decodeURIComponent(match[1]);
}

export function pageUrl(username, kind, period, from, to) {
  if (!kinds.includes(kind)) throw Error('Choose an export type.');
  const route = kind === 'loved' ? '/loved' : '/library' + (kind === 'scrobbles' ? '' : '/' + kind);
  const url = new URL('/user/' + encodeURIComponent(username) + route, 'https://www.last.fm');
  if (kind === 'loved') return url;
  if (period === 'custom') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
      throw Error('Enter a start and end date in order.');
    }
    url.searchParams.set('from', from);
    url.searchParams.set('to', to);
  } else {
    if (!['ALL', 'LAST_7_DAYS', 'LAST_30_DAYS', 'LAST_90_DAYS', 'LAST_180_DAYS', 'LAST_365_DAYS'].includes(period)) {
      throw Error('Choose a supported period.');
    }
    url.searchParams.set('date_preset', period);
  }
  return url;
}

export function nextPage(current, href) {
  if (!href) return null;
  const next = new URL(href, current);
  const previous = new URL(current);
  const page = Number(next.searchParams.get('page'));
  if (next.origin !== previous.origin || next.pathname !== previous.pathname ||
      !Number.isSafeInteger(page) || page !== Number(previous.searchParams.get('page') || 1) + 1) {
    throw Error('Last.fm returned an unexpected next-page link.');
  }
  for (const [key, value] of previous.searchParams) {
    if (key !== 'page' && next.searchParams.get(key) !== value) {
      // Last.fm sometimes emits ?page=2 without repeating the current date range.
      if (next.searchParams.has(key)) throw Error('Last.fm changed the export date range.');
      next.searchParams.set(key, value);
    }
  }
  for (const key of next.searchParams.keys()) {
    if (key !== 'page' && !previous.searchParams.has(key)) throw Error('Unexpected pagination parameters.');
  }
  return next;
}

export function rankBounds(from, to) {
  const start = from.trim() ? Number(from) : 1;
  const end = to.trim() ? Number(to) : null;
  if (!Number.isSafeInteger(start) || start < 1 ||
      (end !== null && (!Number.isSafeInteger(end) || end < start))) {
    throw Error('Enter positive whole-number ranks in order.');
  }
  return { start, end };
}

function text(element) {
  return element?.textContent?.trim() ?? '';
}

function label(link) {
  return link?.getAttribute('title') || text(link);
}

export function parsePage(doc, kind, current) {
  const page = new URL(current);
  const language = doc.documentElement?.lang ?? '';
  const rows = [];
  const timezoneLink = [...doc.querySelectorAll('a')].find((a) => /Time zone:/.test(text(a)));
  const timezone = text(timezoneLink).replace(/^Time zone:\s*/, '');
  const candidates = [...doc.querySelectorAll('tr.chartlist-row')];
  for (const row of candidates) {
    const nameLink = row.querySelector('.chartlist-name a');
    // Last.fm includes empty placeholder rows for alternate grid layouts.
    if (!nameLink) continue;
    const name = label(nameLink);
    const artist = kind === 'artists' ? name : label(row.querySelector('.chartlist-artist a'));
    if (!name || !artist) throw Error('A library row is missing its name or artist.');
    const lastfm_url = new URL(nameLink.getAttribute('href'), page).href;
    const result = { artist };
    if (kind === 'albums') result.album = name;
    else if (kind !== 'artists') result.track = name;

    if (['artists', 'albums', 'tracks'].includes(kind)) {
      const rank = Number(text(row.querySelector('.chartlist-index')).replace(/[,\s]/g, ''));
      const countText = text(row.querySelector('.chartlist-count-bar-value')).replace(/[,\s]/g, '');
      const number = countText.match(/^\d+/)?.[0];
      if (!Number.isSafeInteger(rank) || rank < 1 || !number) {
        throw Error('A chart row is missing its rank or play count.');
      }
      result.library_rank = rank;
      result.scrobbles = Number(number);
    } else {
      const stamp = row.querySelector('.chartlist-timestamp [title]');
      if (!stamp) {
        const cell = row.querySelector('.chartlist-timestamp');
        if (/scrobbling now/i.test(text(cell))) continue;
        throw Error('A track is missing its full displayed date. Export stopped.');
      }
      result[kind === 'loved' ? 'loved_at_displayed' : 'played_at_displayed'] = stamp.getAttribute('title');
      result.lastfm_timezone = timezone || 'Unspecified by Last.fm';
      result.page_language = language;
      result.album = row.querySelector('.chartlist-image img')?.getAttribute('alt') ?? '';
      result.loved = row.querySelector('[data-toggle-button-current-state="loved"]') !== null;
    }
    result.lastfm_url = lastfm_url;
    rows.push(result);
  }
  const nextLink = doc.querySelector('.pagination-next a');
  if (!rows.length) {
    const empty = [...doc.querySelectorAll('.no-data, .library-empty, .chartlist-empty, .alert-info, .empty-message')]
      .some((node) => /no (?:tracks|artists|albums|scrobbles|music)|haven.t (?:listened|scrobbled|loved)/i.test(text(node)));
    if (!empty || nextLink) {
      throw Error('No recognizable library rows. Sign-in, verification, or a page change may be blocking the export.');
    }
  }
  return { rows, next: nextPage(page, nextLink?.getAttribute('href')) };
}

export function fieldsFor(kind) {
  if (['artists', 'albums', 'tracks'].includes(kind)) {
    return ['rank', 'library_rank', 'artist', ...(kind === 'artists' ? [] : [kind === 'albums' ? 'album' : 'track']),
      'scrobbles', 'lastfm_url'];
  }
  return [kind === 'loved' ? 'loved_at_displayed' : 'played_at_displayed',
    'lastfm_timezone', 'page_language', 'artist', 'track', 'album', 'loved', 'lastfm_url'];
}

export function csvFile(rows, fields) {
  const escape = (value) => {
    const original = String(value ?? '');
    const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(original) ? "'" + original : original;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return '\uFEFF' + fields.join(',') + '\r\n' +
    rows.map((row) => fields.map((field) => escape(row[field])).join(',')).join('\r\n') + '\r\n';
}
