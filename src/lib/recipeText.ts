import type { Recipe } from './types'
import { formatMinutes } from './text'

/** Consigne à coller dans Claude (ou ChatGPT, Gemini) pour des recettes lisibles par Mijote. */
export const CLAUDE_INSTRUCTION = `Quand tu me donnes une recette, présente-la toujours dans ce format, sans tableau :

# Nom de la recette
Une phrase de description.
Pour 4 personnes · Préparation : 15 min · Cuisson : 30 min · Repos : 10 min

## Ingrédients
### Pour la pâte (seulement si la recette a plusieurs parties)
- 200 g de farine
- 2 œufs
- 1 c. à soupe d'huile d'olive

## Étapes
1. **Titre court de l'étape** : description, avec les durées écrites en chiffres (10 min).
2. …

## Astuces
- …`

/** Texte de la recette dans le format d'import : sert à copier, partager et éditer en texte. */
export function recipeToText(r: Pick<Recipe, 'title' | 'description' | 'servings' | 'prepMinutes' | 'cookMinutes' | 'restMinutes' | 'ingredientGroups' | 'steps' | 'tips'>): string {
  const out: string[] = [`# ${r.title}`]
  if (r.description) out.push(r.description)
  const meta = [`Pour ${r.servings} ${r.servings > 1 ? 'personnes' : 'personne'}`]
  if (r.prepMinutes) meta.push(`Préparation : ${formatMinutes(r.prepMinutes)}`)
  if (r.cookMinutes) meta.push(`Cuisson : ${formatMinutes(r.cookMinutes)}`)
  if (r.restMinutes) meta.push(`Repos : ${formatMinutes(r.restMinutes)}`)
  out.push(meta.join(' · '), '', '## Ingrédients')
  for (const g of r.ingredientGroups) {
    if (g.name) out.push(`### ${g.name}`)
    for (const i of g.items) if (i.raw.trim()) out.push(`- ${i.raw.trim()}`)
  }
  out.push('', '## Étapes')
  let n = 1
  for (const s of r.steps) {
    if (s.section) out.push(`### ${s.section}`)
    out.push(`${n++}. ${s.title ? `**${s.title}** : ` : ''}${s.text}`)
  }
  if (r.tips?.length) {
    out.push('', '## Astuces')
    for (const t of r.tips) out.push(`- ${t}`)
  }
  return out.join('\n')
}
