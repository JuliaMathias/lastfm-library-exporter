import assert from 'node:assert/strict';
import { test } from 'node:test';
import { csvFile, fieldsFor, nextPage, pageUrl, profileFrom, rankBounds } from '../browser/core.js';

test('browser exporter fixes the account and date range in each page URL', () => {
  assert.equal(profileFrom('https://www.last.fm/user/Example/library'), 'Example');
  assert.throws(() => profileFrom('https://elsewhere.test/user/Example'));
  const first = pageUrl('Example', 'albums', 'custom', '2025-01-01', '2025-12-31');
  const next = nextPage(first, '?page=2');
  assert.equal(next.pathname, '/user/Example/library/albums');
  assert.equal(next.searchParams.get('from'), '2025-01-01');
  assert.equal(next.searchParams.get('to'), '2025-12-31');
  assert.throws(() => nextPage(first, 'https://elsewhere.test/?page=2'));
  assert.throws(() => nextPage(first, '/user/Other/library/albums?page=2'));
  assert.throws(() => nextPage(first, '?page=3'));
  assert.throws(() => nextPage(first, '?page=2&from=2024-01-01'));
  assert.equal(pageUrl('Example', 'tracks', 'LAST_365_DAYS').searchParams.get('date_preset'), 'LAST_365_DAYS');
  assert.equal(pageUrl('Example', 'loved', 'ALL').pathname, '/user/Example/loved');
});

test('browser rank bounds and CSV preserve fields and protect formula-like names', () => {
  assert.deepEqual(rankBounds('501', '1000'), { start: 501, end: 1000 });
  assert.deepEqual(rankBounds('', ''), { start: 1, end: null });
  assert.throws(() => rankBounds('1', '0'));
  assert.throws(() => rankBounds('2', '1'));
  const csv = csvFile([{ rank: 1, library_rank: 9, artist: '=Danger, "name"', scrobbles: 5 }], fieldsFor('artists'));
  assert.match(csv, /"'=Danger, ""name"""/);
  assert.ok(fieldsFor('scrobbles').includes('lastfm_timezone'));
  assert.ok(fieldsFor('loved').includes('loved_at_displayed'));
});
