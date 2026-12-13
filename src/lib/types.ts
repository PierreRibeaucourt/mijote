export type Collection = 'recipes' | 'stores' | 'listItems' | 'meals' | 'productAisles' | 'pantry' | 'books' | 'aliases'

export const COLLECTIONS: Collection[] = ['recipes', 'stores', 'listItems', 'meals', 'productAisles', 'pantry', 'books', 'aliases']

/** Champs communs à tout ce qui se synchronise. */
export interface BaseRecord {
  id: string
  updatedAt: number
  /** Suppression en attente d'envoi aux autres appareils. */
  deleted?: boolean
}

export interface Ingredient {
  id: string
  /** Texte d'origine, tel que saisi ou importé. */
  raw: string
  qty?: number
  /** Borne haute d'une fourchette (« 2 à 3 »). */
  qtyMax?: number
  /** Quantité non chiffrée (« quelques », « un peu »). */
  qtyText?: string
  unit?: string
  name: string
  note?: string
}

export interface IngredientGroup {
  id: string
  name?: string
  items: Ingredient[]
}

export interface Step {
  id: string
  /** Intertitre de partie (« La pâte »), affiché avant l'étape. */
  section?: string
  title?: string
  text: string
}

export interface Recipe extends BaseRecord {
  title: string
  description?: string
  servings: number
  prepMinutes?: number
  cookMinutes?: number
  restMinutes?: number
  ingredientGroups: IngredientGroup[]
  steps: Step[]
  tips?: string[]
  notes?: string
  photoId?: string
  source?: string
  /** Carnets où la recette est rangée (elle peut être dans plusieurs). */
  bookIds?: string[]
  /** Calories estimées par Gemini, à la demande. */
  nutrition?: Nutrition
  createdAt: number
}

/** Estimation des calories d'une recette, ingrédient par ingrédient. */
export interface Nutrition {
  items: { name: string; grams: number; kcal: number }[]
  /** Poids du plat prêt à servir, en grammes (l'eau évaporée ou absorbée compte). */
  cookedGrams: number
  /** Les ingrédients au moment du calcul : s'ils changent, l'estimation est à refaire. */
  basis: string
  at: number
}

/** Carnet de recettes : un classeur nommé. Les recettes retiennent les carnets où elles sont. */
export interface Book extends BaseRecord {
  name: string
  order: number
  createdAt: number
  /**
   * Couverture sur l'étagère. Sans rien : les photos des dernières recettes du carnet.
   * « recette » : la photo de coverRecipeId ; « creee » : une image créée, coverPhotoId.
   * Les deux sont gardés même quand on revient à l'automatique, pour y revenir.
   */
  cover?: 'recette' | 'creee'
  coverRecipeId?: string
  coverPhotoId?: string
}

export type AisleKind =
  | 'fruits-legumes'
  | 'boulangerie'
  | 'boucherie-poissonnerie'
  | 'frais'
  | 'epicerie-salee'
  | 'epicerie-sucree'
  | 'boissons'
  | 'surgeles'
  | 'hygiene-maison'
  | 'divers'

export interface Aisle {
  id: string
  name: string
  kind?: AisleKind
}

export interface Store extends BaseRecord {
  name: string
  order: number
  /** L'ordre du tableau est l'ordre du parcours dans le magasin. */
  aisles: Aisle[]
}

export interface ItemSource {
  recipeId: string
  title: string
}

export interface ListItem extends BaseRecord {
  storeId: string
  aisleId: string | null
  name: string
  qty?: number
  unit?: string
  note?: string
  checked: boolean
  checkedAt?: number
  order: number
  sources?: ItemSource[]
  createdAt: number
}

/** Mémoire « ce produit va dans ce rayon, dans ce magasin ». */
export interface ProductAisle extends BaseRecord {
  storeId: string
  key: string
  name: string
  aisleId: string | null
  usedAt: number
}

/**
 * Fusion retenue : un produit ajouté sous ce nom va sur la ligne d'un autre, dans toutes les listes
 * (« crème légère 4 % » sur « Crème »). L'identifiant est la clé du nom absorbé (productKey).
 */
export interface ProductAlias extends BaseRecord {
  name: string
  into: string
}

/** Produit qu'on a toujours à la maison : pas coché d'office quand on ajoute une recette aux courses. */
export interface PantryItem extends BaseRecord {
  name: string
}

export type Slot = 'midi' | 'gouter' | 'soir'

export const SLOTS: Slot[] = ['midi', 'gouter', 'soir']

export const SLOT_LABEL: Record<Slot, string> = {
  midi: 'Midi',
  gouter: 'Goûter',
  soir: 'Soir',
}

export interface Meal extends BaseRecord {
  /** Lundi de la semaine, AAAA-MM-JJ. */
  weekStart: string
  /** null = « À caser ». */
  date: string | null
  slot: Slot | null
  order: number
  recipeId?: string
  title: string
  servings?: number
  note?: string
  createdAt: number
}

export interface RecordMap {
  recipes: Recipe
  stores: Store
  listItems: ListItem
  meals: Meal
  productAisles: ProductAisle
  pantry: PantryItem
  books: Book
  aliases: ProductAlias
}
