import type { MetadataRoute } from 'next'
import { urlPublique } from '@/lib/url-publique'

/** Adresse de l'instance lue à l'exécution, pas à la construction de l'image. */
export const dynamic = 'force-dynamic'

/**
 * sitemap.xml dynamique — Next.js App Router
 * Liste les pages publiques statiques pour l'indexation SEO.
 * Les pages authentifiées (dashboard, analyses…) sont exclues.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const BASE_URL = urlPublique()
  return [
    {
      url: BASE_URL,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 1,
    },
    {
      url: `${BASE_URL}/auth/signin`,
      lastModified: new Date(),
      changeFrequency: 'yearly',
      priority: 0.5,
    },
    {
      url: `${BASE_URL}/auth/register`,
      lastModified: new Date(),
      changeFrequency: 'yearly',
      priority: 0.6,
    },
    {
      url: `${BASE_URL}/legal/privacy`,
      lastModified: new Date(),
      changeFrequency: 'yearly',
      priority: 0.2,
    },
    {
      url: `${BASE_URL}/legal/mentions`,
      lastModified: new Date(),
      changeFrequency: 'yearly',
      priority: 0.2,
    },
  ]
}
