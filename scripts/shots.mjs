// Captures d'écran de contrôle (téléphone et ordinateur, clair et sombre).
// Usage : npm run build && npx vite preview --port 4173 &  puis  node scripts/shots.mjs
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'

const BASE = process.env.BASE ?? 'http://localhost:4173/mijote/'
const OUT = 'shots'
await mkdir(OUT, { recursive: true })

const RECIPE = `Voici une recette :

# 🍝 Lasagnes à la bolognaise

Un grand classique fondant et généreux.

**Pour 6 personnes** · Préparation : 30 min · Cuisson : 1 h 15

## Ingrédients
### Pour la bolognaise
- 500 g de bœuf haché
- 1 oignon
- 2 gousses d'ail
- 800 g de tomates concassées
### Pour la béchamel
- 50 g de beurre
- 50 g de farine
- 75 cl de lait

## Étapes
1. **Préparer la bolognaise** : faire revenir l'oignon 5 min, ajouter la viande puis les tomates. Laisser mijoter 45 min.
2. **Béchamel** : faire fondre le beurre, ajouter la farine puis le lait en fouettant (10 min).
3. **Cuire** au four à 180 °C pendant 30 min.`

const browser = await chromium.launch()

async function phone(scheme) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: scheme,
    locale: 'fr-FR',
    serviceWorkers: 'block',
  })
  return ctx.newPage()
}

const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// --- Téléphone, clair ---------------------------------------------------
{
  const page = await phone('light')
  page.on('pageerror', (e) => console.log('ERREUR PAGE', e.message))
  page.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text()))
  await page.goto(BASE)
  await wait(1200)
  await shot(page, '01-liste-vide')

  const input = page.getByPlaceholder('Ajouter un article')
  for (const t of ['2 kg pommes de terre', 'lait', '200 g de beurre', 'pâtes', 'papier toilette', 'oignons', 'yaourts nature']) {
    await input.fill(t)
    await input.press('Enter')
    await wait(150)
  }
  await page.locator('body').click({ position: { x: 5, y: 300 } })
  await wait(1500)
  await shot(page, '02-liste')

  await page.getByRole('checkbox').first().click()
  await wait(200)
  await shot(page, '03-coche-en-cours')
  await page.getByRole('checkbox').nth(1).click()
  await wait(900)
  await shot(page, '04-coches')

  await page.getByRole('checkbox').first().click({ delay: 600 })
  await wait(600)
  await shot(page, '05-appui-long')
  await page.keyboard.press('Escape')
  await wait(400)

  await page.locator('[data-tab="recettes"]:visible').click()
  await wait(700)
  await shot(page, '06-recettes-vide')
  await page.getByText('Voir un exemple').click()
  await wait(900)
  await shot(page, '07-recette')
  await page.getByRole('button', { name: 'Courses' }).click()
  await wait(700)
  await shot(page, '08-recette-courses')
  await page.getByRole('button', { name: /^Ajouter \d+/ }).click()
  await wait(350)
  await shot(page, '09-envol')
  await wait(1200)

  await page.evaluate(() => (location.hash = '#/recettes/importer'))
  await wait(600)
  await shot(page, '10-import-vide')
  await page.locator('textarea').fill(RECIPE)
  await wait(500)
  await shot(page, '11-import-apercu')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await wait(1200)
  await shot(page, '12-recette-importee')

  await page.locator('[data-tab="semaine"]:visible').click()
  await wait(700)
  await shot(page, '13-semaine-vide')
  await page.getByRole('button', { name: /Ajouter un repas .* soir/ }).nth(2).click()
  await wait(500)
  await shot(page, '14-ajout-repas')
  await page.getByPlaceholder("Qu'est-ce qu'on mange ?").fill('Pizza')
  await page.keyboard.press('Enter')
  await wait(500)
  await page.getByRole('button', { name: /Ajouter un repas .* midi/ }).nth(3).click()
  await wait(400)
  await page.getByRole('button', { name: /Lasagnes/ }).click()
  await wait(800)
  await shot(page, '15-semaine')

  await page.evaluate(() => (location.hash = '#/recettes'))
  await wait(700)
  await shot(page, '16-recettes')

  await page.evaluate(() => (location.hash = '#/reglages'))
  await wait(700)
  await shot(page, '17-reglages')

  await page.locator('[data-tab="recettes"]:visible').click()
  await wait(400)
  await page.getByText('Risotto aux champignons').first().click()
  await wait(600)
  await page.getByRole('button', { name: 'Cuisiner' }).click()
  await wait(900)
  await shot(page, '18-cuisine')

  await page.evaluate(() => (location.hash = '#/liste'))
  await wait(900)
  await shot(page, '19-liste-apres-recette')
  const state = await page.evaluate(() => localStorage.length)
  console.log('localStorage', state)
  await page.context().storageState({ path: `${OUT}/state.json` })
}

// --- Téléphone, sombre ----------------------------------------------------
{
  const page = await phone('dark')
  await page.goto(BASE)
  await wait(900)
  for (const t of ['tomates', 'basilic', '250 g de mozzarella']) {
    await page.getByPlaceholder('Ajouter un article').fill(t)
    await page.keyboard.press('Enter')
    await wait(120)
  }
  await page.getByRole('checkbox').first().click()
  await wait(900)
  await shot(page, '20-sombre-liste')
  await page.locator('[data-tab="recettes"]:visible').click()
  await wait(400)
  await page.getByText('Voir un exemple').click()
  await wait(900)
  await shot(page, '21-sombre-recette')
}

// --- Ordinateur ------------------------------------------------------------
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, locale: 'fr-FR', serviceWorkers: 'block' })
  const page = await ctx.newPage()
  await page.goto(BASE)
  await wait(900)
  for (const t of ['2 kg pommes de terre', 'lait', '200 g de beurre', 'pâtes', 'oignons']) {
    await page.getByPlaceholder('Ajouter un article').fill(t)
    await page.keyboard.press('Enter')
    await wait(120)
  }
  await page.getByRole('checkbox').nth(1).click()
  await wait(900)
  await shot(page, '22-ordi-liste')
  await page.locator('[data-tab="recettes"]:visible').click()
  await wait(400)
  await page.getByText('Voir un exemple').click()
  await wait(900)
  await shot(page, '23-ordi-recette')
  await page.getByRole('article').getByRole('button', { name: 'Semaine' }).click()
  await wait(600)
  await shot(page, '24-ordi-prevoir')
  await page.getByRole('button', { name: 'À caser cette semaine' }).click()
  await wait(500)
  await page.locator('[data-tab="semaine"]:visible').click()
  await wait(900)
  await shot(page, '25-ordi-semaine')
}

await browser.close()
console.log('Captures dans', OUT)
