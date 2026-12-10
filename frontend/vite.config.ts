import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

export default defineConfig(({ mode }) => {
  const rootEnv = loadEnv(mode, projectRoot, '')
  const localEnv = loadEnv(mode, process.cwd(), '')
  const neonRealtimeUrl = rootEnv.NEON_REALTIME_URL || localEnv.NEON_REALTIME_URL || process.env.NEON_REALTIME_URL || ''
  const rawApiUrl = localEnv.VITE_API_URL || rootEnv.VITE_API_URL || process.env.VITE_API_URL || ''
  let apiOrigin = ''
  try {
    if (rawApiUrl) apiOrigin = new URL(rawApiUrl).origin
  } catch {
    apiOrigin = ''
  }

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'inject-api-preconnect',
        transformIndexHtml(html) {
          if (!apiOrigin) return html
          const tags = `\n    <link rel="dns-prefetch" href="${apiOrigin}" />\n    <link rel="preconnect" href="${apiOrigin}" crossorigin />`
          return html.replace('</head>', `${tags}\n  </head>`)
        },
      },
    ],
    define: {
      'import.meta.env.VITE_NEON_REALTIME_URL': JSON.stringify(neonRealtimeUrl),
    },
  }
})
