import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import sharp from 'sharp';

test('home artwork is decodable, fingerprinted and within budget', async () => {
  const art = JSON.parse(await readFile('data/home-art.json', 'utf8'));
  art.logo = JSON.parse(await readFile('data/home-logo.json', 'utf8'));
  const totals = [0, 0];
  for (const [key, image] of Object.entries(art)) {
    const sources = image.srcSet.split(', ');
    assert.equal(sources.length, 2);
    assert.equal(sources[1], image.src + ' 2x');
    for (const [index, candidate] of sources.entries()) {
      const [src, density] = candidate.split(' ');
      assert.equal(density, (index + 1) + 'x');
      const bytes = await readFile('public' + src);
      const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
      assert.ok(src.endsWith('.' + hash + '.webp'), src);
      const decoded = sharp(bytes);
      const meta = await decoded.metadata();
      assert.equal(meta.format, 'webp');
      assert.equal(meta.width, image.width * (index + 1) / 2);
      if (index === 1) assert.equal(meta.height, image.height);
      await decoded.raw().toBuffer();
      if (!key.includes('/pairs/') || key.includes('/Sad_')) totals[index] += bytes.length;
    }
  }
  assert.ok(totals[0] < 175 * 1024 && totals[1] < 350 * 1024, totals.join(', '));
});
