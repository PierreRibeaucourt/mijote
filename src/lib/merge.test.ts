import { describe, expect, it } from 'vitest'
import { combineItems, planAliases, resolveAlias } from './merge'
import { productKey } from './text'
import type { ListItem } from './types'

const item = (name: string, more: Partial<ListItem> = {}): ListItem => ({
  id: name,
  storeId: 's',
  aisleId: null,
  name,
  checked: false,
  order: 0,
  createdAt: 0,
  updatedAt: 0,
  ...more,
})

describe('combineItems', () => {
  it('additionne les quantités compatibles', () => {
    const m = combineItems(item('crème', { qty: 20, unit: 'cl' }), [item('crème légère', { qty: 100, unit: 'ml' })])
    expect([m.name, m.qty, m.unit]).toEqual(['crème', 30, 'cl'])
  })

  it('garde en précision ce qui ne s’additionne pas', () => {
    const m = combineItems(item('crème', { qty: 20, unit: 'cl', note: 'bio' }), [
      item('crème fraîche', { qty: 2, unit: 'c. à s.' }),
      item('crème légère', { qty: 1, unit: 'pot', note: 'Bio' }),
    ])
    expect([m.qty, m.unit, m.note]).toEqual([20, 'cl', 'bio, + 2 c. à s., + 1 pot'])
  })

  it('prend la quantité d’une ligne qui en a une, réunit les recettes', () => {
    const m = combineItems(item('champignons', { sources: [{ recipeId: 'a', title: 'Quiche' }] }), [
      item('champignons de Paris', {
        qty: 250,
        unit: 'g',
        aisleId: 'frais',
        sources: [{ recipeId: 'b', title: 'Blanquette' }],
      }),
    ])
    expect([m.qty, m.unit, m.aisleId, m.sources?.map((s) => s.title)]).toEqual([
      250,
      'g',
      'frais',
      ['Quiche', 'Blanquette'],
    ])
  })

  it('reste à acheter si une des lignes l’était', () => {
    expect(combineItems(item('a', { checked: true, checkedAt: 5 }), [item('b')]).checked).toBe(false)
    const both = combineItems(item('a', { checked: true, checkedAt: 5 }), [item('b', { checked: true, checkedAt: 9 })])
    expect([both.checked, both.checkedAt]).toEqual([true, 9])
  })
})

describe('fusions retenues', () => {
  const alias = (name: string, into: string) => ({ id: productKey(name), name, into, updatedAt: 0 })
  const map = (...a: ReturnType<typeof alias>[]) => new Map(a.map((x) => [x.id, x]))

  it('envoie un produit fusionné sur sa ligne, au pluriel près', () => {
    const m = map(alias('champignons de Paris', 'champignons'))
    expect(resolveAlias('Champignon de paris', m)).toBe('champignons')
    expect(resolveAlias('champignons', m)).toBeNull()
  })

  it('retient les noms absorbés, pas celui gardé', () => {
    const p = planAliases('Crème', ['crème', 'crème légère 4%', 'Crème fraîche'], [])
    expect(p.put.map((a) => [a.name, a.into])).toEqual([
      ['crème légère 4%', 'Crème'],
      ['Crème fraîche', 'Crème'],
    ])
  })

  it('suit une chaîne de fusions sans tourner en rond', () => {
    const old = [alias('crème légère', 'crème fraîche')]
    const p = planAliases('crème', ['crème fraîche'], old)
    const m = map(...p.put)
    expect(resolveAlias('crème légère', m)).toBe('crème')
    const back = planAliases('crème fraîche', ['crème'], p.put)
    expect(back.remove).toEqual([productKey('crème fraîche')])
  })
})

describe('quantités qui ne s’additionnent pas', () => {
  it('les cumule entre elles en précision', () => {
    const a = combineItems(item('champignon', { qty: 800, unit: 'g' }), [item('champignon', { qty: 2 })])
    expect([a.qty, a.unit, a.note]).toEqual([800, 'g', '+ 2'])
    const b = combineItems(a, [item('champignon', { qty: 2, note: 'bruns' })])
    expect([b.qty, b.unit, b.note]).toEqual([800, 'g', 'bruns, + 4'])
  })
})
