import type { Aisle, AisleKind, ProductAisle, Store } from './types'
import { keyWords, productKey, uid } from './text'

export const DEFAULT_AISLES: { name: string; kind: AisleKind }[] = [
  { name: 'Fruits et légumes', kind: 'fruits-legumes' },
  { name: 'Boulangerie', kind: 'boulangerie' },
  { name: 'Boucherie et poissonnerie', kind: 'boucherie-poissonnerie' },
  { name: 'Frais', kind: 'frais' },
  { name: 'Épicerie salée', kind: 'epicerie-salee' },
  { name: 'Épicerie sucrée', kind: 'epicerie-sucree' },
  { name: 'Boissons', kind: 'boissons' },
  { name: 'Surgelés', kind: 'surgeles' },
  { name: 'Hygiène et maison', kind: 'hygiene-maison' },
  { name: 'Divers', kind: 'divers' },
]

export function defaultAisles(): Aisle[] {
  return DEFAULT_AISLES.map((a) => ({ id: uid(), ...a }))
}

// Produits courants, par rayon. Les clés passent par la même normalisation que les saisies.
const DICT: Record<AisleKind, string> = {
  'fruits-legumes': `pomme, poire, banane, orange, citron, citron vert, clementine, mandarine, pamplemousse, fraise,
    framboise, myrtille, cerise, peche, nectarine, abricot, prune, raisin, kiwi, ananas, mangue, melon, pasteque,
    grenade, figue, avocat, tomate, tomate cerise, concombre, courgette, aubergine, poivron, piment, carotte,
    oignon, oignon rouge, echalote, ail, poireau, celeri, celeri rave, fenouil, radis, betterave, salade, laitue,
    mache, roquette, epinard, chou, chou fleur, chou rouge, brocoli, haricot vert, petit pois frais, pomme de terre,
    patate, patate douce, courge, potiron, butternut, champignon, champignon de paris, gingembre, persil, coriandre,
    basilic, menthe, ciboulette, thym, romarin, aneth, estragon, sauge, laurier, endive, artichaut, asperge, navet,
    panais, topinambour, citronnelle, cebette, oignon nouveau, pousse epinard, fruit, legume, herbe fraiche`,
  boulangerie: `pain, baguette, brioche, croissant, pain au chocolat, pain complet, pain de campagne, ficelle,
    viennoiserie, pain burger, pain hamburger, pain pita, fougasse`,
  'boucherie-poissonnerie': `poulet, blanc de poulet, cuisse de poulet, boeuf, veau, porc, agneau, dinde, canard, steak,
    steak hache, viande, viande hachee, hache, saucisse, merguez, chipolata, escalope, cote, roti, magret, filet mignon,
    gigot, paleron, bavette, entrecote, saumon, cabillaud, colin, merlu, lieu, dorade, bar, truite, crevette, moule,
    gambas, poisson, saint jacques, calamar, encornet, lapin`,
  frais: `lait, beurre, creme, creme fraiche, creme liquide, yaourt, fromage, fromage blanc, fromage rape, emmental,
    gruyere, comte, parmesan, mozzarella, burrata, feta, chevre, ricotta, mascarpone, camembert, brie, roquefort,
    reblochon, raclette, cheddar, oeuf, jambon, jambon cru, lardon, bacon, chorizo, coppa, pancetta, saucisson,
    pate feuilletee, pate brisee, pate sablee, pate a pizza, gnocchi, ravioli, tortellini, tofu, houmous, faisselle,
    skyr, petit suisse, creme dessert, blanc de dinde, surimi, saumon fume`,
  'epicerie-salee': `pate, spaghetti, penne, tagliatelle, fusilli, coquillette, lasagne, riz, riz basmati, risotto,
    semoule, quinoa, boulgour, lentille, pois chiche, haricot rouge, haricot blanc, flageolet, huile, huile olive,
    vinaigre, vinaigre balsamique, sel, poivre, epice, cumin, curry, paprika, curcuma, piment espelette, muscade,
    origan, herbe de provence, moutarde, mayonnaise, ketchup, sauce, sauce soja, sauce tomate, pesto, bouillon,
    cube bouillon, concentre tomate, coulis tomate, tomate concassee, pulpe tomate, conserve, olive, cornichon, capre,
    thon, sardine, maquereau, mais, lait coco, creme coco, nouille, vermicelle, chapelure, crouton, chips, cacahuete,
    tortilla, wrap, pain de mie, biscotte, galette de riz, ail semoule, oignon frit, tahini, nuoc mam`,
  'epicerie-sucree': `sucre, sucre glace, sucre roux, cassonade, farine, levure, levure boulangere, bicarbonate,
    chocolat, chocolat noir, pepite chocolat, cacao, confiture, miel, cafe, the, tisane, biscuit, gateau, cereale,
    muesli, flocon avoine, compote, sirop, sirop erable, vanille, extrait vanille, gousse vanille, amande, poudre amande,
    noisette, noix, noix de cajou, pistache, raisin sec, fruit sec, abricot sec, datte, pate a tartiner, maizena,
    fecule, caramel, nappage, gelatine, agar agar, lait concentre, praline, cannelle, speculoos, boudoir`,
  boissons: `eau, eau gazeuse, jus, jus orange, jus pomme, soda, coca, limonade, biere, vin, vin blanc, vin rouge, cidre,
    champagne, prosecco, rhum, whisky, vodka, gin, porto, martini, sirop menthe, lait vegetal, lait amande, lait avoine,
    boisson`,
  surgeles: `surgele, glace, sorbet, frite, poisson pane, legume surgele, pizza surgelee, glacon, petit pois surgele,
    epinard surgele, crevette surgelee`,
  'hygiene-maison': `papier toilette, essuie tout, sopalin, liquide vaisselle, pastille lave vaisselle, lessive,
    adoucissant, eponge, shampoing, gel douche, dentifrice, brosse a dent, savon, sac poubelle, deodorant, coton,
    coton tige, mouchoir, film alimentaire, papier aluminium, papier cuisson, javel, nettoyant, couche, lingette,
    rasoir, serviette hygienique, tampon, creme solaire`,
  divers: '',
}

const PHRASES: [string, AisleKind][] = []
const SINGLE = new Map<string, AisleKind>()
for (const [kind, list] of Object.entries(DICT) as [AisleKind, string][]) {
  for (const entry of list.split(',')) {
    const key = productKey(entry)
    if (!key) continue
    if (key.includes(' ')) PHRASES.push([key, kind])
    else if (!SINGLE.has(key)) SINGLE.set(key, kind)
  }
}
PHRASES.sort((a, b) => b[0].length - a[0].length)

/** Rayon probable d'un produit, d'après le dictionnaire. */
export function guessKind(name: string): AisleKind | undefined {
  const words = keyWords(name)
  if (!words.length) return undefined
  if (words.includes('surgele')) return 'surgeles'
  const key = ` ${words.join(' ')} `
  for (const [phrase, kind] of PHRASES) if (key.includes(` ${phrase} `)) return kind
  const first = SINGLE.get(words[0])
  if (first) return first
  for (const w of words.slice(1)) {
    const k = SINGLE.get(w)
    if (k) return k
  }
  return undefined
}

/**
 * Rayon d'un produit dans un magasin : d'abord ce que l'app a retenu,
 * sinon le dictionnaire, sinon « À classer » (null).
 */
export function guessAisle(store: Store, name: string, memory: Map<string, ProductAisle>): string | null {
  const mem = memory.get(`${store.id}:${productKey(name)}`)
  if (mem && (mem.aisleId === null || store.aisles.some((a) => a.id === mem.aisleId))) return mem.aisleId
  const kind = guessKind(name)
  if (!kind) return null
  return store.aisles.find((a) => a.kind === kind)?.id ?? null
}
