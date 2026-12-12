import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useLayoutEffect } from 'react'
import { InstallBanner, UpdateToast } from './components/AppBanners'
import { SideNav, TabBar, TimerBar } from './components/Shell'
import { Toaster } from './components/toast'
import { AuthScreen } from './features/auth/AuthScreen'
import { ListScreen } from './features/list/ListScreen'
import { ListsScreen } from './features/list/ListsScreen'
import { CookingMode } from './features/recipes/CookingMode'
import { ImportScreen } from './features/recipes/ImportScreen'
import { PhotoImport } from './features/recipes/PhotoImport'
import { RecipeEditor } from './features/recipes/RecipeEditor'
import { RecipePage } from './features/recipes/RecipePage'
import { RecipesScreen } from './features/recipes/RecipesScreen'
import { SettingsScreen } from './features/settings/SettingsScreen'
import { WeekScreen } from './features/week/WeekScreen'
import { ensureDefaults } from './lib/actions'
import { applyScroll, useRoute, type Route } from './lib/router'
import { useAuth } from './lib/session'
import { onPulled } from './lib/sync'

function screenFor(route: Route) {
  const [first, second, third] = route.path
  switch (first) {
    case 'recettes':
      if (second === 'importer') return <ImportScreen />
      if (second === 'photo') return <PhotoImport />
      if (second === 'carnet') return <RecipesScreen key={`carnet/${third ?? 'tout'}`} bookId={third ?? 'tout'} query={route.query} />
      if (second === 'nouvelle') return <RecipeEditor key="new" query={route.query} />
      if (second && third === 'modifier') return <RecipeEditor key={second} id={second} query={route.query} />
      if (second && third === 'cuisiner') return <CookingMode id={second} query={route.query} />
      if (second) return <RecipePage key={second} id={second} query={route.query} />
      return <RecipesScreen key="carnets" />
    case 'semaine':
      return <WeekScreen weekStart={second} />
    case 'reglages':
      return <SettingsScreen />
    case 'listes':
      return <ListsScreen />
    default:
      return <ListScreen storeId={first === 'liste' ? second : undefined} />
  }
}

export function App() {
  const auth = useAuth()
  const route = useRoute()
  useLayoutEffect(applyScroll, [route.key])

  useEffect(() => {
    if (auth.status === 'local') void ensureDefaults()
  }, [auth.status])
  useEffect(() => onPulled(() => void ensureDefaults()), [])

  if (auth.status === 'loading') return null
  if (auth.status === 'signedOut' || route.path[0] === 'compte') return <AuthScreen />

  const cooking = route.path[2] === 'cuisiner'
  return (
    <div className="min-h-dvh md:flex">
      {!cooking && <SideNav />}
      <div className="min-w-0 flex-1">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={route.key || 'liste'}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
          >
            {screenFor(route)}
          </motion.div>
        </AnimatePresence>
      </div>
      {!cooking && <TabBar />}
      <TimerBar />
      <Toaster />
      <UpdateToast />
      {!cooking && <InstallBanner />}
    </div>
  )
}
