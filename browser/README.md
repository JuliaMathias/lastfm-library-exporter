# Browser exporter

Run `node build-browser.mjs` at the repository root, open
`dist/browser-exporter.html` in your browser, and drag **Export Last.fm** onto
the bookmarks bar. Open your own library on https://www.last.fm and click
the bookmark. Your browser may require you to create a bookmark and paste
the complete URL from the installer's expandable instructions.

Choose the export type, period, optional artist filter and rank range. Use
ranks 1–500 for the top 500, or 501–1000 for the next 500. Keep the ending
rank blank to export all results. Rank numbering is applied after filtering;
the CSV also includes the original `library_rank`.

**Fetch export** reads the pages. Once ready, click **Download**. This separate
download action avoids restrictions on automatic downloads after a long run.
CSV and JSON use the same rows. Every page is requested sequentially with a
two-second pause. Temporary errors retry with backoff. Sign-in prompts,
verification, unexpected layouts and invalid pagination stop the run.
Cancel or close discards the in-memory result. A new run starts at page one. Last.fm paginates the current library, so new
scrobbles, deletions, or edits during an export can shift page contents.
For a historical snapshot, use a custom range ending before today and avoid
editing your library during the run.

The bookmark runs inside Last.fm and uses the browser's existing session.
It reads the selected profile only and makes GET requests to that profile's
library or loved-track pages. Keep the tab open until the export is ready.
It does not persist exports, log credentials, or send the extracted rows to
a separate server.

Dates are the full timestamps displayed by Last.fm, with minute precision,
page language and the displayed account time zone in separate fields.
The website does not supply exact UTC scrobble seconds through these fields.
Loved tracks currently support an all-time export. Use Last.fm's own date
presets or custom date range for library views.

For an artist name containing a comma, the current filter treats the comma
as a separator. Leave the filter empty to include every artist in the view.

## Implementation

- `core.js` validates account URLs and pagination, parses detached Last.fm
  tables, and serializes exported fields.
- `exporter.js` owns the floating form, sequential requests, cancellation,
  in-memory results, and download.
- `../build-browser.mjs` creates the self-contained install page and script.

The bookmarklet uses the browser's standard javascript URL behavior. Some
browsers or site content-security policies can block bookmarklets. The
installer provides the complete URL to avoid copying truncated code.
[MDN javascript URL reference](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Schemes/javascript)

## Manual checks

Use your own signed-in profile with English Last.fm display language.

1. Open the library, activate the bookmark, choose Artists and ranks 1–3,
   fetch, and download CSV. Compare names and play counts with the visible chart.
2. Export ranks 49–52 and check the page boundary has all four original ranks.
3. Choose Albums or Tracks and Last 365 days, then export ranks 1–5.
   Compare with the matching Last.fm chart.
4. Choose Loved tracks and verify names and full displayed dates match.
5. Export a small custom date range of scrobbles and verify repeated plays
   remain repeated, and every date is represented with Last.fm's time zone.
6. Start a multi-page run, cancel, and check no completed file is offered.
   Reopen the bookmark and confirm it creates only one panel.

Record browser/version, profile, date range, requested ranks, row count,
comparison outcome and whether a download succeeded. Keep listening data
out of the public issue. Delete only test downloads after reviewing them.

Pass when rows and counts match, requested rank boundaries hold, and an
interrupted or failed run never offers a completed file.

## Verification record

The Node suite passed 11 tests. A local browser harness passed 29 DOM checks
covering all five table types, repeated plays, dates, counts, missing fields,
and unexpected pages. The browser controls started a synthetic run for
ranks 49–52 across two pages. The subsequent verification tool session expired, so file delivery and live Last.fm bookmark activation are
unverified. Run the manual checks above after installing the bookmark.
