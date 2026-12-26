// ─── Écran de conformité restreint à la SoA (Lecteur, Métier) ─────────────────
// Rendu par /conformite quand `accesEcranSoa` renvoie 'soa' (option d'organisation `soaLectureSeuleActive`) :
// liste des déclarations d'applicabilité téléchargeables (CSV, PDF, PPTX) des organisations où la SoA est ouverte au
// rôle. Ni taux, ni cadrans, ni évaluations détaillées, ni plans, ni lien d'édition : lecture seule stricte.
import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import Navbar from '@/components/Navbar'
import EnTetePage from '@/components/ui/EnTetePage'
import { getServerT, getServerLocale } from '@/lib/i18n'
import { listReferentiels } from '@/lib/referentiel.server'

/** `orgIds` : organisations déjà filtrées par la règle `motifRefusSoa` (jamais vide = « toutes »). */
export default async function ConformiteSoaSeule({ orgIds }: { orgIds: string[] }) {
  const t = await getServerT()
  const locale = await getServerLocale()
  const c = t.conformiteGlobal

  const confs = orgIds.length === 0 ? [] : await prisma.conformite.findMany({
    where: { organizationId: { in: orgIds } },
    select: { organizationId: true, referentiel: true, organization: { select: { nom: true, path: true } } },
  })

  // Une ligne par (organisation, référentiel) : plusieurs suivis d'entités partagent la même SoA d'organisation.
  const lignes = new Map<string, { orgId: string; orgNom: string; path: string; ref: string }>()
  for (const cf of confs) {
    const cle = `${cf.organizationId}|${cf.referentiel}`
    if (!lignes.has(cle)) lignes.set(cle, { orgId: cf.organizationId, orgNom: cf.organization?.nom ?? cf.organizationId, path: cf.organization?.path ?? '/', ref: cf.referentiel })
  }
  const nomRef = new Map<string, string>()
  for (const orgId of new Set([...lignes.values()].map(l => l.orgId))) {
    for (const r of await listReferentiels(orgId, locale)) nomRef.set(`${orgId}|${r.code}`, r.nom)
  }
  const rows = [...lignes.values()]
    .map(l => ({ ...l, refNom: nomRef.get(`${l.orgId}|${l.ref}`) ?? l.ref }))
    .sort((a, b) => a.path.localeCompare(b.path) || a.refNom.localeCompare(b.refNom))

  const base = (orgId: string, ref: string) => `/api/organizations/${orgId}/conformite/soa?referentiel=${encodeURIComponent(ref)}`
  const formats = [
    { code: 'CSV', suffixe: '' },
    { code: 'PDF', suffixe: '&format=pdf' },
    { code: 'PPTX', suffixe: '&format=pptx' },
  ]

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" className="cadre py-8">
        <EnTetePage titre={c.soaSeuleTitle} sousTitre={<p className="max-w-3xl">{c.soaSeuleSubtitle}</p>} />
        <div className="card p-4 sm:p-6">
          {rows.length === 0 ? (
            <p className="text-base text-gray-600">{c.soaSeuleEmpty}</p>
          ) : (
            <div>
              <table className="w-full text-base max-sm:block">
                <thead className="max-sm:hidden">
                  <tr className="text-left text-sm text-gray-600 border-b border-gray-200">
                    <th scope="col" className="py-2 pr-4 font-medium">{c.orgCol}</th>
                    <th scope="col" className="py-2 pr-4 font-medium">{c.soaSeuleRefCol}</th>
                    <th scope="col" className="py-2 font-medium">{c.soaSeuleDownloadCol}</th>
                  </tr>
                </thead>
                <tbody className="max-sm:block">
                  {rows.map(r => (
                    <tr key={`${r.orgId}|${r.ref}`} className="border-b border-gray-200 last:border-0 max-sm:block max-sm:py-3">
                      <td className="py-3 pr-4 font-medium text-gray-900 max-sm:block max-sm:py-0.5">{r.orgNom}</td>
                      <td className="py-3 pr-4 text-gray-700 max-sm:block max-sm:py-0.5">{r.refNom}</td>
                      <td className="py-3 max-sm:block max-sm:py-0.5">
                        <span className="inline-flex gap-4">
                          {formats.map(f => (
                            <Link key={f.code} prefetch={false} href={`${base(r.orgId, r.ref)}${f.suffixe}`}
                              aria-label={c.soaSeuleLienAria.replace('{format}', f.code).replace('{ref}', r.refNom).replace('{org}', r.orgNom)}
                              className="inline-flex min-h-6 items-center text-ebios-700 underline underline-offset-2 hover:no-underline pointer-coarse:min-h-11">{f.code}</Link>
                          ))}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
