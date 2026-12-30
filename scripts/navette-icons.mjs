// Génère les icônes de l'application SEN TRAJET Navette à partir du pictogramme SEN TRAJET.
// Usage : node scripts/navette-icons.mjs
import sharp from "sharp";

const SRC = "public/icons/icon-512.png";
const OUT = "public/navette/icons";
const INK = "#080808";
const GOLD = "#C99A32";

async function render(size, { maskable = false } = {}) {
  // Zone sûre d'une icône « maskable » : le cercle central de 80 %.
  const area = maskable ? 0.62 : 0.86;
  const pin = Math.round(size * area * 0.78);
  const label = { w: Math.round(size * area * 0.78), h: Math.round(size * area * 0.2) };
  const top = Math.round((size - (pin * 0.82 + label.h)) / 2);
  const pinImg = await sharp(SRC).resize(pin, pin).png().toBuffer();
  const badge = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${label.w}" height="${label.h}">
      <rect width="100%" height="100%" rx="${label.h / 2}" fill="${GOLD}"/>
      <text x="50%" y="52%" dominant-baseline="middle" text-anchor="middle" font-family="DejaVu Sans" font-weight="bold"
        font-size="${Math.round(label.h * 0.52)}" letter-spacing="${Math.round(label.h * 0.06)}" fill="${INK}">NAVETTE</text>
    </svg>`,
  );
  return sharp({ create: { width: size, height: size, channels: 4, background: INK } })
    .composite([
      { input: pinImg, left: Math.round((size - pin) / 2), top: top - Math.round(pin * 0.09) },
      { input: badge, left: Math.round((size - label.w) / 2), top: top + Math.round(pin * 0.82) },
    ])
    .png()
    .toBuffer();
}

const jobs = [
  ["icon-192.png", 192, false],
  ["icon-512.png", 512, false],
  ["icon-maskable-512.png", 512, true],
  ["apple-touch-icon.png", 180, false],
];
for (const [name, size, maskable] of jobs) {
  await sharp(await render(size, { maskable })).toFile(`${OUT}/${name}`);
  console.log(`${OUT}/${name}`);
}
