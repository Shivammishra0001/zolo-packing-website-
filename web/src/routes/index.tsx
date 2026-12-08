import type { ComponentType } from 'react'
import { createBrowserRouter } from 'react-router-dom'
import { RootLayout } from '@/components/layout/RootLayout'
import { LoadingState } from '@/components/ui/StatusMessage'
import HomePage from '@/pages/HomePage'

// Inner pages load on demand, so the home page ships less JavaScript.
const load = (importer: () => Promise<{ default: ComponentType }>) => async () => ({
  Component: (await importer()).default,
})

/** Every URL in the site. Add a page here and, if it belongs in the menu, in data/navigation.ts. */
export const router = createBrowserRouter([
  {
    Component: RootLayout,
    HydrateFallback: LoadingState,
    children: [
      { path: '/', Component: HomePage },
      { path: '/products', lazy: load(() => import('@/pages/ProductsPage')) },
      { path: '/products/:slug', lazy: load(() => import('@/pages/ProductDetailPage')) },
      { path: '/custom-packaging', lazy: load(() => import('@/pages/CustomPackagingPage')) },
      { path: '/sustainability', lazy: load(() => import('@/pages/SustainabilityPage')) },
      { path: '/about', lazy: load(() => import('@/pages/AboutPage')) },
      { path: '/contact', lazy: load(() => import('@/pages/ContactPage')) },
      { path: '*', lazy: load(() => import('@/pages/NotFoundPage')) },
    ],
  },
])
