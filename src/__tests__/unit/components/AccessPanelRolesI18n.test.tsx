// v2-rejeu-7 (KO-R7-2) : les rôles des collaborateurs du panneau de partage restaient en français
// (« Direction métier », « Conformité », « Contrôleur », « Lecteur ») en en/de/es/it : AccessPanel affichait
// ROLE_LABELS (libellés français en dur de lib/permissions) au lieu de t.roles.
// §4 du même rejeu : à 375 px, nom et e-mail des collaborateurs étaient tronqués à 1 ou 2 caractères.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AccessPanel from '@/components/AccessPanel'
import { de } from '@/lib/i18n/de'
import { ROLE_LABELS } from '@/lib/permissions'

vi.mock('@/lib/i18n/context', async () => {
  const { de } = await import('@/lib/i18n/de')
  return { useTranslation: () => ({ t: de, locale: 'de' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))

const ROLES = ['DIRECTION_METIER', 'CONFORMITE', 'CONTROLEUR', 'LECTEUR'] as const
const NOM_LONG = 'Marie-Christine de La Rochefoucauld-Montmorency'
const acces = ROLES.map((role, i) => ({
  id: `acc${i}`, userId: `u${i + 2}`, permission: 'LECTURE',
  user: { id: `u${i + 2}`, name: i === 0 ? NOM_LONG : `Personne ${i}`, email: `personne${i}@exemple.example`, role },
}))

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(acces), { status: 200, headers: { 'Content-Type': 'application/json' } })))
})
afterEach(() => vi.unstubAllGlobals())

function rendre() {
  render(<AccessPanel analyseId="a1" statut="EN_COURS" ownerId="u1" ownerName="Propriétaire" ownerEmail="p@exemple.example"
    currentUserId="u1" currentUserRole="ANALYSTE" canManage canSubmit={false} canApprove={false} />)
}

describe('AccessPanel — rôle d\'instance des collaborateurs non affiché (sécurité 1.0.7)', () => {
  it('seule la permission sur l\'analyse est affichée, traduite ; jamais le rôle d\'instance, même si une réponse le contenait', async () => {
    rendre()
    await screen.findByText(NOM_LONG)
    expect(screen.getAllByText(de.access.permLabels.LECTURE).length).toBeGreaterThanOrEqual(ROLES.length)
    for (const r of ROLES) {
      expect(screen.queryByText(de.roles[r])).toBeNull()
      expect(screen.queryByText(ROLE_LABELS[r])).toBeNull()
    }
  })

  it('à 375 px : nom et e-mail lisibles (largeur minimale, retour à la ligne, pas de troncature)', async () => {
    rendre()
    const nom = await screen.findByText(NOM_LONG)
    const email = screen.getByText('personne0@exemple.example')
    for (const el of [nom, email]) {
      const cls = (el.getAttribute('class') ?? '').split(/\s+/)
      expect(cls).not.toContain('truncate')
      expect(cls).toContain('break-words')
    }
    const bloc = nom.parentElement
    const clsBloc = (bloc?.getAttribute('class') ?? '').split(/\s+/)
    // Le bloc texte garde une largeur lisible : sous 640 px il occupe la ligne à côté de l'avatar
    // (badges de rôle et permission en dessous), avec une largeur minimale de 8rem.
    expect(clsBloc).toEqual(expect.arrayContaining(['flex-1', 'min-w-[8rem]', 'basis-[calc(100%-2.75rem)]', 'sm:basis-0']))
  })
})

// ─── Garde : aucun écran n'affiche ROLE_LABELS (français en dur) ────────────
function fichiers(dir: string, sortie: string[] = []): string[] {
  for (const nom of readdirSync(dir)) {
    const p = join(dir, nom)
    if (statSync(p).isDirectory()) { if (nom !== '__tests__') fichiers(p, sortie) } else if (p.endsWith('.tsx')) sortie.push(p)
  }
  return sortie
}

describe('libellés de rôles à l’écran via l’i18n (KO-R7-2)', () => {
  it('aucun composant .tsx n’affiche ROLE_LABELS', () => {
    const ROOT = process.cwd()
    const fautifs = fichiers(join(ROOT, 'src')).filter(f => /ROLE_LABELS\[/.test(readFileSync(f, 'utf8'))).map(f => f.replace(ROOT + '/', ''))
    expect(fautifs).toEqual([])
  })
})
