'use client'

/**
 * DeferredDemo - Loads the interactive invoice demo when it is about to be seen
 * Feature: 012-landing-page (Performance Optimization)
 *
 * The demo is the only heavy part of the landing (invoice paper, creator store),
 * so it is the only section left out of the server HTML. Its heading is in the
 * placeholder and therefore still reaches crawlers.
 *
 * The import() must stay inside an effect, otherwise the bundler puts the demo
 * into the initial chunk.
 */

import { useEffect, useState, type ComponentType } from 'react'

import { Heading, Text } from '@/shared/ui/typography'

import { BelowFoldLoader } from './BelowFoldLoader'

const loadDemo = () => import('../demo-section/DemoSection')

/** Same header, paddings and min-height as DemoSection, to keep the swap from moving the page */
function DemoPlaceholder() {
  return (
    <section
      className="relative flex w-full flex-col items-center py-16 md:py-32"
      aria-labelledby="demo-heading"
    >
      <header className="mb-16 space-y-3 px-4 text-center">
        <Heading variant="h1" as="h2" id="demo-heading">
          See Real Invoices
        </Heading>
        <Text variant="large" className="mx-auto max-w-lg text-zinc-400">
          Each invoice is a self-contained URL. Use any of them as a template.
        </Text>
      </header>
      <div className="w-full max-w-[1400px] px-4" aria-hidden="true">
        <div className="mx-auto min-h-[75vh] max-w-3xl animate-pulse rounded-2xl bg-zinc-900/30 motion-reduce:animate-none" />
      </div>
    </section>
  )
}

function LazyDemo() {
  const [Demo, setDemo] = useState<ComponentType | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    loadDemo()
      .then((m) => setDemo(() => m.DemoSection))
      .catch((error) => {
        console.error('[DeferredDemo] Failed to load the demo:', error)
        setFailed(true)
      })
  }, [])

  if (failed) {
    return (
      <div className="py-20 text-center">
        <p className="text-zinc-400">Failed to load the demo.</p>
        <button
          onClick={() => window.location.reload()}
          className="mt-4 rounded-lg bg-violet-600 px-4 py-2 text-sm text-white hover:bg-violet-500"
        >
          Refresh Page
        </button>
      </div>
    )
  }

  return Demo ? <Demo /> : <DemoPlaceholder />
}

/** Fetches the demo chunk and the /create page while the browser is idle */
function useIdlePreload() {
  useEffect(() => {
    const preload = () => {
      loadDemo().catch(() => {
        // Only a preload: LazyDemo reports the failure
      })

      if ('connection' in navigator) {
        const connection = navigator.connection as { saveData?: boolean }
        if (connection?.saveData) return
      }

      const link = document.createElement('link')
      link.rel = 'prefetch'
      link.href = '/create'
      link.as = 'document'
      document.head.appendChild(link)
    }

    // Safari has no requestIdleCallback
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(preload, { timeout: 2000 })
      return () => window.cancelIdleCallback(id)
    }
    const id = setTimeout(preload, 100)
    return () => clearTimeout(id)
  }, [])
}

export function DeferredDemo() {
  useIdlePreload()

  return (
    <BelowFoldLoader skeleton={<DemoPlaceholder />} rootMargin="400px">
      <LazyDemo />
    </BelowFoldLoader>
  )
}
