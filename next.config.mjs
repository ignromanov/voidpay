import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// NEXT_PUBLIC_* is inlined at build time, so a Worker runtime secret never reaches the browser.
// WORKERS_CI is set only by Cloudflare Workers Builds: local and GitHub CI builds may omit the ID.
if (process.env.WORKERS_CI && !process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID) {
  throw new Error(
    'NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID is missing. Add it as a build variable in Workers Builds ' +
      '(Worker -> Settings -> Build); a runtime secret is not enough. See docs/deploy-cloudflare.md.'
  )
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  async rewrites() {
    return [
      {
        source: '/v/:match*',
        destination: 'https://m.voidpay.xyz/:match*',
      },
    ]
  },

  // Single source of truth for response headers (Cloudflare Workers has no vercel.json).
  // Values are ported verbatim from the former vercel.json; changes need a security review.
  async headers() {
    // Build-time switch: the dev deploy (dev.voidpay.xyz) must never be indexed.
    const devNoindex =
      process.env.DEPLOY_ENV === 'dev'
        ? [{ source: '/(.*)', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] }]
        : []
    return [
      ...devNoindex,
      {
        source: '/pay/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
      {
        source: '/invoice/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
      {
        source: '/history/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
      {
        source: '/og-image/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
      {
        source: '/_next/static/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/api/rpc',
        headers: [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }],
      },
      {
        source: '/api/transfers',
        headers: [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }],
      },
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
          // Origin only, on every request: ?og= must not reach the analytics rewrite or our API logs.
          // Not no-referrer: Formspree and the WalletConnect domain check may read the origin from it.
          { key: 'Referrer-Policy', value: 'strict-origin' },
          {
            key: 'Permissions-Policy',
            value:
              'camera=(), microphone=(), geolocation=(), accelerometer=(), gyroscope=(), magnetometer=(), usb=(), serial=(), hid=(), display-capture=(), autoplay=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'Content-Security-Policy',
            value:
              "default-src 'self'; script-src 'self' 'unsafe-eval' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.walletconnect.com https://api.web3modal.org; font-src 'self' data:; connect-src 'self' https://*.walletconnect.com https://*.walletconnect.org wss://relay.walletconnect.com wss://relay.walletconnect.org https://api.web3modal.org https://formspree.io; frame-src https://verify.walletconnect.com https://verify.walletconnect.org; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self' https://formspree.io; frame-ancestors 'none'",
          },
        ],
      },
    ]
  },

  poweredByHeader: false,
  reactStrictMode: true,
  typedRoutes: true,

  // Compiler optimizations
  compiler: {
    removeConsole: process.env.NODE_ENV === 'production' ? { exclude: ['error', 'warn'] } : false,
  },

  // Experimental features for better performance
  experimental: {
    // Inline critical CSS into <head> to eliminate render-blocking stylesheet requests
    inlineCss: true,
    // Optimize memory usage and tree-shaking for large dependencies
    optimizePackageImports: [
      '@radix-ui/react-dialog',
      '@radix-ui/react-popover',
      '@radix-ui/react-select',
      'wagmi',
      'viem',
      '@rainbow-me/rainbowkit',
      'framer-motion',
      '@web3icons/react',
      'lucide-react',
      'react-hook-form',
    ],
  },

  // Turbopack configuration
  turbopack: {
    // Workspace root = this project dir. Worktrees install their own node_modules, and Next aligns the
    // output file tracing root with this value, so it must not point above the checkout.
    root: __dirname,
  },

  // Webpack fallback for production builds (still uses webpack)
  webpack: (config) => {
    // Enable WebAssembly for brotli-wasm (codec compression)
    config.experiments = { ...config.experiments, asyncWebAssembly: true }

    // Polyfills for Web3 libraries in the browser
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
      net: false,
      tls: false,
      // Suppress MetaMask SDK React Native import warnings
      '@react-native-async-storage/async-storage': false,
      // Suppress WalletConnect pino-pretty import warnings
      'pino-pretty': false,
    }

    return config
  },
}

export default nextConfig
