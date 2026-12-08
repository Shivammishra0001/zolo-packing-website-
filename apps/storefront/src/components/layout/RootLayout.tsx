import { Outlet } from 'react-router-dom'
import { useScrollToTop } from '@/hooks/useScrollToTop'
import { Footer } from './Footer'
import { Header } from './Header'

/** Shared shell for every page: header, page content, footer. */
export function RootLayout() {
  useScrollToTop()
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-4 focus:py-2">
        Skip to content
      </a>
      <Header />
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}
