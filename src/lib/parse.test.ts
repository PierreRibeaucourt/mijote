import { describe, expect, it } from 'vitest'
import { parseIngredient } from './ingredient'
import { addAmounts, formatIngredientParts, scaleAmount, formatAmount } from './quantity'
import { parseDraft, parseRecipe } from './recipeParser'
import { recipeToText } from './recipeText'
import { guessKind } from './aisles'
import { findDurations, inflect, parseDuration, productKey, productMatcher } from './text'
import type { Recipe } from './types'

const ing = (s: string) => {
  const { raw: _raw, ...rest } = parseIngredient(s)
  return rest
}

describe('ingrédients', () => {
  it.each([
    ['200 g de farine', { qty: 200, unit: 'g', name: 'farine' }],
    ['200g farine', { qty: 200, unit: 'g', name: 'farine' }],
    ['2 oignons', { qty: 2, name: 'oignons' }],
    ['3 œufs', { qty: 3, name: 'œufs' }],
    ['½ citron', { qty: 0.5, name: 'citron' }],
    ['1/2 citron vert', { qty: 0.5, name: 'citron vert' }],
    ['1 ½ c. à c. de sel', { qty: 1.5, unit: 'c. à c.', name: 'sel' }],
    ["2 c. à soupe d'huile d'olive", { qty: 2, unit: 'c. à s.', name: "huile d'olive" }],
    ['1 cuillère à café de cumin', { qty: 1, unit: 'c. à c.', name: 'cumin' }],
    ['1,5 kg de pommes de terre', { qty: 1.5, unit: 'kg', name: 'pommes de terre' }],
    ['25 cl de crème liquide', { qty: 25, unit: 'cl', name: 'crème liquide' }],
    ["2 à 3 gousses d'ail", { qty: 2, qtyMax: 3, unit: 'gousse', name: 'ail' }],
    ['Une pincée de sel', { qty: 1, unit: 'pincée', name: 'sel' }],
    ['1 boîte (400 g) de tomates concassées', { qty: 1, unit: 'boîte', name: 'tomates concassées', note: '400 g' }],
    ['2 gros oignons, émincés', { qty: 2, name: 'gros oignons', note: 'émincés' }],
    ['200 g de chocolat noir (70 %)', { qty: 200, unit: 'g', name: 'chocolat noir', note: '70 %' }],
    ['quelques feuilles de basilic', { qtyText: 'quelques', unit: 'feuille', name: 'basilic' }],
    ['Sel, poivre', { name: 'Sel, poivre' }],
    ["Huile d'olive : 2 c. à s.", { qty: 2, unit: 'c. à s.', name: "Huile d'olive" }],
    ['Farine (200 g)', { qty: 200, unit: 'g', name: 'Farine' }],
    ['100 g de noix', { qty: 100, unit: 'g', name: 'noix' }],
    ['1 noix de beurre', { qty: 1, unit: 'noix', name: 'beurre' }],
    ['1 laitue', { qty: 1, name: 'laitue' }],
    ['2 l de lait', { qty: 2, unit: 'l', name: 'lait' }],
    ['une demi-botte de persil', { qty: 0.5, unit: 'botte', name: 'persil' }],
    ['- **150 g** de lardons', { qty: 150, unit: 'g', name: 'lardons' }],
    ['1 pâte feuilletée', { qty: 1, name: 'pâte feuilletée' }],
    ['2 cups flour', { qty: 2, unit: 'cup', name: 'flour' }],
  ])('%s', (input, expected) => {
    expect(ing(input)).toEqual(expect.objectContaining(expected))
  })
})

describe('quantités', () => {
  const show = (s: string, f: number) => {
    const p = formatIngredientParts(parseIngredient(s), f)
    return `${p.amount} ${p.rest}`.trim()
  }
  it('met à l’échelle avec des arrondis lisibles', () => {
    expect(show('200 g de farine', 1.5)).toBe('300 g de farine')
    expect(show('250 g de farine', 4 / 3)).toBe('335 g de farine')
    expect(show('2 oignons', 0.5)).toBe('1 oignon')
    expect(show('1 oignon rouge', 3)).toBe('3 oignons rouges')
    expect(show('1 pomme de terre', 2)).toBe('2 pommes de terre')
    expect(show('3 œufs', 0.5)).toBe('1 ½ œuf')
    expect(show('1 gousse d’ail', 2)).toBe("2 gousses d'ail")
    expect(show('800 g de bœuf', 1.5)).toBe('1,2 kg de bœuf')
    expect(show('1 c. à s. de sucre', 0.5)).toBe('½ c. à s. de sucre')
    expect(show('50 cl de lait', 3)).toBe('1,5 l de lait')
    expect(show("2 c. à s. d'huile", 1)).toBe("2 c. à s. d'huile")
    expect(show('Sel, poivre', 2)).toBe('Sel, poivre')
  })
  it('additionne les unités compatibles', () => {
    expect(addAmounts({ qty: 200, unit: 'g' }, { qty: 1, unit: 'kg' })).toEqual({ qty: 1.2, unit: 'kg' })
    expect(addAmounts({ qty: 2 }, { qty: 3 })).toEqual({ qty: 5, unit: undefined })
    expect(addAmounts({ qty: 20, unit: 'cl' }, { qty: 100, unit: 'ml' })).toEqual({ qty: 30, unit: 'cl' })
    expect(addAmounts({ qty: 200, unit: 'g' }, { qty: 2, unit: 'c. à s.' })).toBeNull()
    expect(formatAmount(scaleAmount({ qty: 2, unit: 'c. à c.' }, 1 / 3))).toBe('⅔ c. à c.')
  })
})

describe('texte', () => {
  it('accorde les noms', () => {
    expect(inflect('citron vert', true)).toBe('citrons verts')
    expect(inflect('poireaux', false)).toBe('poireau')
    expect(inflect('pommes de terre', false)).toBe('pomme de terre')
  })
  it('lit les durées', () => {
    expect(parseDuration('1 h 30')).toBe(90)
    expect(parseDuration('1h30')).toBe(90)
    expect(parseDuration('45 min')).toBe(45)
    expect(parseDuration('2 heures')).toBe(120)
    expect(findDurations('Cuire 10 min puis laisser reposer 1 h 15. Four à 180 °C.').map((d) => d.minutes)).toEqual([10, 75])
    expect(findDurations('Laisser mijoter 8 à 10 minutes.').map((d) => d.minutes)).toEqual([10])
  })
  it('compare les produits', () => {
    expect(productKey('Pommes de terre')).toBe(productKey('pomme de terre'))
    expect(productKey('Œufs')).toBe(productKey('oeuf'))
  })
})

describe('rayons', () => {
  it.each([
    ['Pommes de terre', 'fruits-legumes'],
    ["jus d'orange", 'boissons'],
    ['crème fraîche', 'frais'],
    ['lait de coco', 'epicerie-salee'],
    ['pâte feuilletée', 'frais'],
    ['pâtes', 'epicerie-salee'],
    ['œufs', 'frais'],
    ['épinards surgelés', 'surgeles'],
    ["huile d'olive", 'epicerie-salee'],
    ['farine', 'epicerie-sucree'],
    ['Papier toilette', 'hygiene-maison'],
    ['steak haché', 'boucherie-poissonnerie'],
    ['gros oignons', 'fruits-legumes'],
  ])('%s', (name, kind) => {
    expect(guessKind(name)).toBe(kind)
  })
})

const CLAUDE_FR = `Voici une recette de lasagnes à la bolognaise, parfaite pour un dimanche :

# 🍝 Lasagnes à la bolognaise

Un grand classique fondant et généreux, avec une béchamel maison.

**Pour 6 personnes** · Préparation : 30 min · Cuisson : 1 h 15

## Ingrédients

### Pour la bolognaise
- 500 g de bœuf haché
- 1 oignon
- 2 gousses d'ail
- 800 g de tomates concassées
- 2 c. à soupe d'huile d'olive

### Pour la béchamel
- 50 g de beurre
- 50 g de farine
- 75 cl de lait
- Sel, poivre, muscade

### Montage
- 12 feuilles de lasagnes
- 100 g de parmesan râpé

## Étapes

1. **Préparer la bolognaise** : faire revenir l'oignon et l'ail dans l'huile 5 min, ajouter la viande puis les tomates. Laisser mijoter 45 min.
2. **Préparer la béchamel** : faire fondre le beurre, ajouter la farine, puis le lait petit à petit en fouettant (10 min).
3. **Monter les lasagnes** : alterner pâtes, bolognaise et béchamel.
   Terminer par la béchamel et le parmesan.
4. **Cuire** au four à 180 °C pendant 30 min.

## Astuces
- Préparées la veille, elles sont encore meilleures.
- Laisse reposer 10 min avant de servir.

Bon appétit ! Tu veux une version végétarienne ?`

const CLAUDE_STEPS_AS_HEADINGS = `## Tarte aux pommes

Pour 8 parts
Temps de préparation : 20 min | Cuisson : 40 min

**Ingrédients :**
- 1 pâte brisée
- 6 pommes
- 50 g de sucre

**Préparation :**

### 1. Préparer les pommes
Éplucher et couper les pommes en fines lamelles.

### 2. Garnir
Disposer les pommes sur la pâte, saupoudrer de sucre.

### 3. Cuire (40 min)
Enfourner à 200 °C.`

const PLAIN = `Salade de lentilles
Pour 2 personnes
- 200 g de lentilles vertes
- 1 échalote
- 2 c. à s. de vinaigre
1. Cuire les lentilles 20 min.
2. Émincer l'échalote et mélanger le tout.`

describe('recettes', () => {
  it('lit une recette de Claude avec groupes, durées et astuces', () => {
    const r = parseRecipe(CLAUDE_FR)!
    expect(r.title).toBe('Lasagnes à la bolognaise')
    expect(r.description).toBe('Un grand classique fondant et généreux, avec une béchamel maison.')
    expect(r.servings).toBe(6)
    expect(r.prepMinutes).toBe(30)
    expect(r.cookMinutes).toBe(75)
    expect(r.ingredientGroups.map((g) => g.name)).toEqual(['Pour la bolognaise', 'Pour la béchamel', 'Montage'])
    expect(r.ingredientGroups[0].items).toHaveLength(5)
    expect(r.ingredientGroups[2].items[0]).toEqual(expect.objectContaining({ qty: 12, unit: 'feuille', name: 'lasagnes' }))
    expect(r.steps).toHaveLength(4)
    expect(r.steps[0].title).toBe('Préparer la bolognaise')
    expect(r.steps[2].text).toBe('alterner pâtes, bolognaise et béchamel. Terminer par la béchamel et le parmesan.')
    expect(r.steps[3]).toEqual(expect.objectContaining({ title: 'Cuire', text: 'au four à 180 °C pendant 30 min.' }))
    expect(r.tips).toEqual(['Préparées la veille, elles sont encore meilleures.', 'Laisse reposer 10 min avant de servir.'])
  })

  it('lit les étapes en intertitres', () => {
    const r = parseRecipe(CLAUDE_STEPS_AS_HEADINGS)!
    expect(r.title).toBe('Tarte aux pommes')
    expect(r.servings).toBe(8)
    expect(r.prepMinutes).toBe(20)
    expect(r.cookMinutes).toBe(40)
    expect(r.ingredientGroups[0].items.map((i) => i.name)).toEqual(['pâte brisée', 'pommes', 'sucre'])
    expect(r.steps.map((s) => s.title)).toEqual(['Préparer les pommes', 'Garnir', 'Cuire (40 min)'])
    expect(r.steps[1].text).toBe('Disposer les pommes sur la pâte, saupoudrer de sucre.')
  })

  it('lit un texte sans titres markdown', () => {
    const r = parseRecipe(PLAIN)!
    expect(r.title).toBe('Salade de lentilles')
    expect(r.servings).toBe(2)
    expect(r.ingredientGroups[0].items).toHaveLength(3)
    expect(r.steps).toHaveLength(2)
  })

  it('reconnaît les intertitres écrits seuls sur leur ligne', () => {
    const r = parseRecipe(
      [
        'Risotto aux champignons',
        '',
        'Pour 4 personnes',
        '',
        'Ingrédients',
        '- 300 g de riz arborio',
        '- 1 oignon',
        '',
        'Étapes',
        '1. Émincer l’oignon.',
        '2. Cuire le riz.',
        '',
        'Conseils',
        'Servir aussitôt.',
      ].join('\n'),
    )!
    expect(r.title).toBe('Risotto aux champignons')
    expect(r.description).toBeUndefined()
    expect(r.servings).toBe(4)
    expect(r.ingredientGroups[0].items.map((i) => i.name)).toEqual(['riz arborio', 'oignon'])
    expect(r.steps.map((s) => s.text)).toEqual(['Émincer l’oignon.', 'Cuire le riz.'])
    expect(r.tips).toEqual(['Servir aussitôt.'])
    // Un titre de recette qui commence par un mot de section reste le titre.
    expect(parseRecipe('Recette des crêpes\n- 250 g de farine\n1. Mélanger.')!.title).toBe('Recette des crêpes')
  })

  it('lit le JSON schema.org', () => {
    const r = parseRecipe(
      JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'Recipe',
        name: 'Crêpes',
        recipeYield: '4 personnes',
        prepTime: 'PT10M',
        cookTime: 'PT1H',
        recipeIngredient: ['250 g de farine', '4 œufs', '50 cl de lait'],
        recipeInstructions: [{ '@type': 'HowToStep', text: 'Mélanger.' }, { '@type': 'HowToStep', text: 'Cuire.' }],
      }),
    )!
    expect(r.title).toBe('Crêpes')
    expect(r.servings).toBe(4)
    expect(r.cookMinutes).toBe(60)
    expect(r.ingredientGroups[0].items).toHaveLength(3)
    expect(r.steps.map((s) => s.text)).toEqual(['Mélanger.', 'Cuire.'])
  })

  it('relit ce qu’il écrit', () => {
    const r = parseRecipe(CLAUDE_FR)!
    const again = parseRecipe(recipeToText({ ...r, servings: r.servings ?? 4 } as Recipe))!
    expect(again.title).toBe(r.title)
    expect(again.servings).toBe(6)
    expect(again.cookMinutes).toBe(75)
    expect(again.ingredientGroups.map((g) => g.items.length)).toEqual(r.ingredientGroups.map((g) => g.items.length))
    expect(again.steps.map((s) => s.title)).toEqual(r.steps.map((s) => s.title))
    expect(again.tips).toEqual(r.tips)
  })

  it('refuse un texte qui n’est pas une recette', () => {
    expect(parseRecipe('Bonjour, comment ça va ?')).toBeNull()
  })

  it('ne range jamais l’intertitre des étapes parmi les ingrédients', () => {
    const avec = (h: string) =>
      parseRecipe(`Gratin\n\nIngrédients\n- 500 g de pommes de terre\n- 20 cl de crème\n${h}\n1. Éplucher.\n2. Cuire 45 min.`)!
    for (const h of [
      'ETAPES',
      'ÉTAPES',
      'Étapes de préparation',
      'ETAPES DE LA RECETTE',
      'ÉTAPES DE CUISSON',
      'Préparation de la recette',
      '- ETAPES',
      '• Étapes',
      '1. ÉTAPES',
      '**2. Étapes**',
      '## Étapes de préparation détaillées pour un gratin réussi',
      '​ÉTAPES',
    ]) {
      const r = avec(h)
      expect(r.ingredientGroups.flatMap((g) => g.items.map((i) => i.raw)), h).toEqual(['500 g de pommes de terre', '20 cl de crème'])
      expect(r.ingredientGroups.every((g) => !g.name), h).toBe(true)
      expect(r.steps.length, h).toBe(2)
    }
  })

  it('range les notes dans les astuces, pas dans les étapes', () => {
    for (const h of ['NOTES', 'NOTES DU CHEF', '## Mes notes', 'Quelques notes', 'Bon à savoir', '3. Notes', 'Notes et astuces']) {
      const r = parseRecipe(`# Riz\n\n## Ingrédients\n- 200 g de riz\n\n## Étapes\n1. Rincer.\n2. Cuire 12 min.\n\n${h}\nSe garde 2 jours.`)!
      expect(r.steps.map((s) => s.text), h).toEqual(['Rincer.', 'Cuire 12 min.'])
      expect(r.tips, h).toEqual(['Se garde 2 jours.'])
    }
  })

  it('garde les groupes, les titres d’étape et les ingrédients qui ressemblent à un intertitre', () => {
    const r = parseRecipe(
      '# Tarte\n## Ingrédients\n### Pour la pâte\n- 200 g de farine\n- Préparation pour flan\n## Étapes\n### Étape 1 : Préparer la pâte\nMélanger.\n### Étape 2 : Garnir\nDisposer.\n3. Conseil : ne pas trop cuire.',
    )!
    expect(r.ingredientGroups[0].name).toBe('Pour la pâte')
    expect(r.ingredientGroups[0].items.map((i) => i.raw)).toEqual(['200 g de farine', 'Préparation pour flan'])
    expect(r.steps.map((s) => s.title)).toEqual(['Préparer la pâte', 'Garnir', undefined])
    expect(r.steps[2].text).toBe('Conseil : ne pas trop cuire.')
  })

  it('lit une recette partagée depuis Claude (puces, unités anglaises, minuteurs)', () => {
    const r = parseRecipe(
      [
        'Lentilles aux saucisses fumées',
        '',
        'Un plat complet en cocotte.',
        '',
        'INGRÉDIENTS',
        '• 160 g lentilles vertes crues (sans trempage)',
        '• 1 tbsp concentré de tomate',
        '• 1 pinch poivre',
        '',
        'ÉTAPES',
        '1. Pique les saucisses.',
        '2. Fais dorer les saucisses 3 à 4 min. Retire-les. ⏱ 3min 30s',
        '3. Cuis à couvert 25 à 30 min. ⏱ 27min 30s',
        '',
        'NOTES',
        'Pas de sel : les saucisses sont déjà salées.',
      ].join('\n'),
    )!
    expect(r.ingredientGroups).toHaveLength(1)
    expect(r.ingredientGroups[0].items.map((i) => [i.qty, i.unit, i.name])).toEqual([
      [160, 'g', 'lentilles vertes crues'],
      [1, 'c. à s.', 'concentré de tomate'],
      [1, 'pincée', 'poivre'],
    ])
    expect(r.steps.map((s) => s.text)).toEqual([
      'Pique les saucisses.',
      'Fais dorer les saucisses 3 à 4 min. Retire-les.',
      'Cuis à couvert 25 à 30 min.',
    ])
    expect(r.tips).toEqual(['Pas de sel : les saucisses sont déjà salées.'])
  })

  it('reconnaît un intertitre entouré de décorations ou de caractères invisibles', () => {
    const lrm = String.fromCharCode(0x200e)
    for (const [e, n] of [
      ['■ ÉTAPES', '— NOTES —'],
      [`${lrm}ÉTAPES${lrm}`, `${lrm}NOTES`],
      ['𝗘𝗧𝗔𝗣𝗘𝗦', '𝗡𝗢𝗧𝗘𝗦'],
    ]) {
      const r = parseRecipe(`Riz\n\nINGRÉDIENTS\n• 200 g de riz\n• 1 pincée de sel\n\n${e}\n1. Rincer.\n2. Cuire 12 min.\n\n${n}\nSe garde 2 jours.`)!
      expect(r.ingredientGroups.flatMap((g) => g.items.map((i) => i.raw)), e).toEqual(['200 g de riz', '1 pincée de sel'])
      expect(r.steps.map((s) => s.text), e).toEqual(['Rincer.', 'Cuire 12 min.'])
      expect(r.tips, n).toEqual(['Se garde 2 jours.'])
    }
  })

  it('lit une recette copiée depuis un site', () => {
    const r = parseRecipe(
      'Tarte aux poireaux\n\nINGRÉDIENTS\n6 personnes\n1 pâte brisée\n3 poireaux\n2 œufs\n\nÉTAPES\nÉtape 1\nÉmincer les poireaux.\nÉtape 2\nFaire fondre 15 min.\nÉtape 3\nCuire 35 min.',
    )!
    expect(r.servings).toBe(6)
    expect(r.ingredientGroups[0].items.map((i) => i.raw)).toEqual(['1 pâte brisée', '3 poireaux', '2 œufs'])
    expect(r.steps.map((s) => s.text)).toEqual(['Émincer les poireaux.', 'Faire fondre 15 min.', 'Cuire 35 min.'])
  })

  it('relit un brouillon incomplet sans le refuser', () => {
    const vide = parseDraft('# \nPour 4 personnes\n\n## Ingrédients\n\n## Étapes')
    expect(vide.title).toBe('')
    expect(vide.servings).toBe(4)
    expect(vide.ingredientGroups).toEqual([])
    expect(vide.steps).toEqual([])
    expect(parseDraft('').title).toBe('')
    const titre = parseDraft('# Pâtes au pesto\nPour 2 personnes\n\n## Ingrédients\n\n## Étapes')
    expect(titre.title).toBe('Pâtes au pesto')
    expect(titre.servings).toBe(2)
  })
})

describe('produits toujours à la maison', () => {
  const atHome = productMatcher(['Sel', 'Poivre', "Huile d'olive", 'Farine', 'Épices', 'Paprika'])

  it('reconnaît un produit de la liste, même dans un nom plus long', () => {
    for (const s of [
      '1 pincée de sel',
      'Sel et poivre',
      'gros sel',
      'poivre du moulin',
      "2 c. à soupe d'huile d'olive",
      '200 g de farine',
      '1 c. à café de paprika fumé',
      'mélange 4 épices',
    ])
      expect(atHome(parseIngredient(s).name), s).toBe(true)
  })

  it('ne confond pas des produits voisins', () => {
    for (const s of ['2 poivrons', 'huile de tournesol', "selle d'agneau", '1 oignon', '50 g de sucre'])
      expect(atHome(parseIngredient(s).name), s).toBe(false)
  })
})

describe('recette lue sur une photo', () => {
  it('reconnaît les unités notées à la main, sans « de »', () => {
    const p = (s: string) => {
      const { raw: _raw, ...rest } = parseIngredient(s)
      return rest
    }
    expect(p('1 pincée sel')).toEqual({ qty: 1, unit: 'pincée', name: 'sel' })
    expect(p('2 gousses ail')).toEqual({ qty: 2, unit: 'gousse', name: 'ail' })
    expect(p('1 sachet levure')).toEqual({ qty: 1, unit: 'sachet', name: 'levure' })
    expect(p('2 c.s. sucre')).toEqual({ qty: 2, unit: 'c. à s.', name: 'sucre' })
    expect(p('250g farine')).toEqual({ qty: 250, unit: 'g', name: 'farine' })
    expect(p('1 bouquet garni')).toEqual({ qty: 1, name: 'bouquet garni' })
  })

  it('lit la transcription de Gemini, avec la note en astuce', () => {
    const r = parseRecipe(`Voici la transcription de la recette :

## Gâteau au yaourt de Mamie

**Pour 6 personnes**

### Ingrédients
* 1 pot de yaourt nature
* 3 pots de farine
* 1/2 pot d'huile

### Préparation
1. Préchauffer le four à 180 °C.
2. Mélanger le yaourt et la farine.

**Note :** on peut ajouter le zeste d'un citron.`)!
    expect(r.title).toBe('Gâteau au yaourt de Mamie')
    expect(r.servings).toBe(6)
    expect(r.ingredientGroups[0].items).toHaveLength(3)
    expect(r.steps).toHaveLength(2)
    expect(r.tips).toEqual(["on peut ajouter le zeste d'un citron."])
  })

  it('sépare les étapes non numérotées, une phrase par ligne', () => {
    const r = parseRecipe(`Gâteau au yaourt
Pour 6 personnes
Ingrédients :
1 pot de yaourt nature
3 œufs
Préparation :
Préchauffer le four à 180 °C.
Mélanger le yaourt et les œufs,
puis verser dans le moule.
Cuire 35 minutes.
Astuce : un zeste de citron.`)!
    expect(r.ingredientGroups[0].items).toHaveLength(2)
    expect(r.steps.map((s) => s.text)).toEqual([
      'Préchauffer le four à 180 °C.',
      'Mélanger le yaourt et les œufs, puis verser dans le moule.',
      'Cuire 35 minutes.',
    ])
    expect(r.tips).toEqual(['un zeste de citron.'])
  })
})
