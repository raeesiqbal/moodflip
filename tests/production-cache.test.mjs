import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Run with node --test tests/production-cache.test.mjs after next build.
test('production cache boundaries and crawlable homepage', async () => {
  const root = '.next/server/app/';
  const { headers } = JSON.parse(await readFile('.next/routes-manifest.json', 'utf8'));
  const cache = path => headers.filter(rule => new RegExp(rule.regex).test(path))
    .flatMap(rule => rule.headers).find(h => h.key.toLowerCase() === 'cache-control')?.value;
  for (const path of ['/api/user/activity', '/api/payments/status', '/admin', '/profile', '/auth/confirm', '/checkout', '/login', '/reset-password']) {
    assert.match(cache(path), /private, no-store/, path);
  }
  for (const path of ['/', '/about', '/moods/feeling-anxious', '/robots.txt', '/sitemap.xml']) {
    assert.doesNotMatch(cache(path) || '', /no-store/, path);
  }
  const logo = JSON.parse(await readFile('data/home-logo.json', 'utf8'));
  assert.match(cache(logo.src), /immutable/);
  const html = await readFile(root + 'index.html', 'utf8');
  assert.match(html, /rel="canonical" href="https:\/\/moodflip\.coach\/"/);
  assert.match(html, /How are you feeling/);
  assert.doesNotMatch(html, /http-equiv="Cache-Control"|caches\.delete\(/i);
  assert.match(await readFile(root + 'robots.txt.body', 'utf8'), /Sitemap: https:\/\/moodflip\.coach\/sitemap.xml/i);
  assert.match(await readFile(root + 'sitemap.xml.body', 'utf8'), /<loc>https:\/\/moodflip\.coach\/moods\//);
});
