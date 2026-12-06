import fs from 'node:fs/promises';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const RAW_DIR = path.resolve('public/models/raw');
const OUT_DIR = path.resolve('public/models');

await MeshoptEncoder.ready;
await fs.mkdir(OUT_DIR, { recursive: true });

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    'meshopt.encoder': MeshoptEncoder,
  });

const files = (await fs.readdir(RAW_DIR)).filter((f) => f.endsWith('.glb'));

let totalIn = 0;
let totalOut = 0;

for (const file of files) {
  const inPath = path.join(RAW_DIR, file);
  const outPath = path.join(OUT_DIR, file);
  const inStat = await fs.stat(inPath);
  totalIn += inStat.size;

  const doc = await io.read(inPath);

  // Safely compress & resize embedded textures to 512x512 WebP (stripping problematic ICC tags)
  for (const tex of doc.getRoot().listTextures()) {
    const imgBytes = tex.getImage();
    if (!imgBytes) continue;
    try {
      const compressed = await sharp(Buffer.from(imgBytes), { failOn: 'none' })
        .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();
      tex.setImage(new Uint8Array(compressed));
      tex.setMimeType('image/webp');
    } catch {
      // Keep original embedded JPEG if exotic colorspace header encountered
    }
  }

  await doc.transform(
    dedup(),
    weld(),
    prune(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' })
  );

  await io.write(outPath, doc);
  const outStat = await fs.stat(outPath);
  totalOut += outStat.size;
  console.log(
    `[GLB Optimized] ${file.padEnd(24)} ${(inStat.size / 1024).toFixed(1).padStart(7)} KB -> ${(outStat.size / 1024).toFixed(1).padStart(6)} KB`
  );
}

console.log(
  `\nTotal GLB Payload: ${(totalIn / 1024).toFixed(1)} KB -> ${(totalOut / 1024).toFixed(1)} KB (${(
    (1 - totalOut / totalIn) *
    100
  ).toFixed(1)}% reduction)`
);
