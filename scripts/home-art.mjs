import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { mkdir, readdir, writeFile } from 'node:fs/promises';

const assets = {
  'moodflip-logo': 400,
  'flip-my-mood-arrow': 360,
  'sunrise-artwork': 1024,
  'action-botanical-branch': 192,
  'zen-mascot-orb': 240,
  'motivational-hands-heart': 128,
  'motivational-leaves-orb': 128,
};
for (const mood of ['sad','fearful','angry','disgusted','bad']) {
  assets['moods/clouds/purple/cloud-' + mood] = 240;
}
for (const name of (await readdir('public/moods/pairs')).sort()) {
  if (name.endsWith('.png')) assets['moods/pairs/' + name.slice(0,-4)] = 128;
}

await mkdir('public/home-art', { recursive: true });
const manifest = {};
for (const [key, width] of Object.entries(assets)) {
  const variants = [];
  for (const size of [width / 2, width]) {
    const { data, info } = await sharp('public/' + key + '.png')
      .resize(size).webp({ quality: 85 }).toBuffer({ resolveWithObject: true });
    const hash = createHash('sha256').update(data).digest('hex').slice(0,16);
    const src = '/home-art/' + key.split('/').pop() + '.' + hash + '.webp';
    await writeFile('public' + src, data);
    variants.push({ src, width: info.width, height: info.height });
  }
  const [small, large] = variants;
  manifest[key] = { ...large, srcSet: small.src + ' 1x, ' + large.src + ' 2x' };
}
await writeFile('data/home-logo.json', JSON.stringify(manifest['moodflip-logo'], null, 2) + '\n');
delete manifest['moodflip-logo'];
await writeFile('data/home-art.json', JSON.stringify(manifest, null, 2) + '\n');
