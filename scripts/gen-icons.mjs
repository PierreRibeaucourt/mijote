// Génère les icônes PNG de l'app à partir de public/icon.svg (plein cadre, pour Android).
import sharp from 'sharp'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const svg = await readFile(new URL('../public/icon.svg', import.meta.url))
const rounded = await readFile(new URL('../public/favicon.svg', import.meta.url))
const out = (name) => fileURLToPath(new URL(`../public/${name}`, import.meta.url))

await sharp(svg).resize(512, 512).png().toFile(out('maskable-512.png'))
await sharp(rounded).resize(512, 512).png().toFile(out('pwa-512.png'))
await sharp(rounded).resize(192, 192).png().toFile(out('pwa-192.png'))
await sharp(svg).resize(180, 180).png().toFile(out('apple-touch-icon.png'))
console.log('Icônes générées')
