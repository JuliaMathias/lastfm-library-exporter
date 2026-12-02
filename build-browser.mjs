import { mkdir, readFile, writeFile } from 'node:fs/promises';

// Package a self-contained bookmarklet, including all code in the bookmark itself.
const core = await readFile(new URL('./browser/core.js', import.meta.url), 'utf8');
const interfaceCode = await readFile(new URL('./browser/exporter.js', import.meta.url), 'utf8');
const source = core.replaceAll('export ', '') + '\n' + interfaceCode;
const bookmark = 'javascript:' + encodeURIComponent('void (() => {\n' + source + '\n})()');
const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Install the Last.fm browser exporter</title>
<style>
body{font:17px/1.6 system-ui;color:#222;max-width:700px;margin:50px auto;padding:0 22px}
h1{font-size:30px;line-height:1.2}a{color:#bb1018}.bookmark{display:inline-block;padding:10px 18px;background:#c4141b;color:white;border-radius:4px;font-weight:700}
textarea{width:100%;height:90px;font:14px monospace}
</style>
<h1>Last.fm browser exporter</h1>
<p>Export library pages from your signed-in browser as CSV or JSON.</p>
<ol>
<li>Show your browser’s bookmarks bar.</li>
<li>Drag the red link below onto the bookmarks bar.</li>
<li>Open your Last.fm library, then click the new bookmark to open the exporter.</li>
</ol>
<p><a class="bookmark" href="${escape(bookmark)}">Export Last.fm</a></p>
<p>The bookmark contains the exporter’s code. It reads library pages on www.last.fm
using your existing browser session and downloads the chosen rows to your computer.</p>
<p>Choose artists, albums, tracks, loved tracks, or scrobbles. Set a date range,
optional artist names, and a rank range. Leave the ending rank empty for all results.</p>
<p>Keep the tab open while it runs. Full history can take hours. Last.fm page changes,
sign-in prompts, verification, and rate limits can interrupt an export.</p>
<details><summary>Install by editing a bookmark</summary>
<p>Create a bookmark named Export Last.fm, then replace its URL with this complete value.</p>
<textarea readonly aria-label="Bookmark URL">${escape(bookmark)}</textarea>
</details>
</html>`;
await mkdir(new URL('./dist/', import.meta.url), { recursive: true });
await writeFile(new URL('./dist/browser-exporter.html', import.meta.url), html);
await writeFile(new URL('./dist/browser-exporter.js', import.meta.url), source);
console.log('Built dist/browser-exporter.html');
