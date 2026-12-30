import { notFound } from 'next/navigation'
import { OgImageScreen } from './OgImageScreen'

/**
 * Development-only screenshot target for public/og-image.png.
 * It renders query strings as an invoice card, so on the real domain it would be a spoofing tool.
 */
export default function OgImagePage() {
  if (process.env.NODE_ENV === 'production') notFound()
  return <OgImageScreen />
}
