import type { MetadataRoute } from 'next'
import { urlPublique } from '@/lib/url-publique'

/** Adresse de l'instance lue à l'exécution, pas à la construction de l'image. */
export const dynamic = 'force-dynamic'

/**
 * robots.txt dynamique — Next.js App Router
 * Autorise l'indexation des pages publiques, bloque les routes API et admin.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/auth/signin', '/auth/register'],
        disallow: ['/api/', '/admin/', '/dashboard', '/analyses', '/configuration'],
      },
    ],
    sitemap: `${urlPublique()}/sitemap.xml`,
  }
}
