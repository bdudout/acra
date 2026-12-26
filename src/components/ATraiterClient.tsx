'use client'

// ─── Page « À traiter » ──────────────────────────────────────────────────────
// Ce qui attend la personne connectée, toutes organisations confondues : mêmes règles et mêmes destinataires que l'e-mail
// quotidien de relances, sans attendre le mail. Regroupé par urgence ; chaque élément mène à l'objet concerné — dans son
// organisation : un élément d'une autre organisation que l'active y bascule d'abord (POST /api/org/active).
import { useEffect, useState, type MouseEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import { formatDate } from '@/lib/format'
import Illustration from '@/components/ui/Illustration'

interface Element { categorie: string; intitule: string; type: 'EN_RETARD' | 'EN_ATTENTE' | 'ECHEANCE_PROCHE' | 'PERIODIQUE'; echeance: string | null; organisationId: string; organisation: string; lien: string; libelleCategorie: string; etat: string }
const ORDRE = ['EN_RETARD', 'EN_ATTENTE', 'ECHEANCE_PROCHE', 'PERIODIQUE'] as const
const TON: Record<string, string> = { EN_RETARD: 'border-red-300 dark:border-red-700', EN_ATTENTE: 'border-amber-300 dark:border-amber-700', ECHEANCE_PROCHE: 'border-amber-200 dark:border-amber-800', PERIODIQUE: 'border-gray-200 dark:border-gray-700' }

/** L'état vient du serveur avec la date ISO des e-mails de relance : affichée ici dans la langue (jour civil, donc UTC). */
const etatLocalise = (i: Element, locale: string) => (i.echeance ? i.etat.replace(i.echeance, formatDate(i.echeance, locale, 'UTC')) : i.etat)

export default function ATraiterClient() {
  const { t, locale } = useTranslation()
  const a = t.aTraiter
  const router = useRouter()
  const [items, setItems] = useState<Element[] | null>(null)
  const [activeOrgId, setActiveOrgId] = useState<string | null | undefined>(undefined)
  const [erreur, setErreur] = useState(false)
  useEffect(() => {
    fetch('/api/a-traiter').then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: { items?: Element[]; activeOrgId?: string | null }) => { setItems(j.items ?? []); setActiveOrgId(j.activeOrgId) }).catch(() => setErreur(true))
  }, [])
  async function ouvrir(e: MouseEvent<HTMLAnchorElement>, i: Element) {
    if (activeOrgId === undefined || !i.organisationId || i.organisationId === activeOrgId) return
    e.preventDefault()
    await fetch('/api/org/active', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orgId: i.organisationId }) }).catch(() => null)
    router.push(i.lien); router.refresh()
  }
  if (erreur) return <p role="alert" className="text-sm text-red-700">{a.erreur}</p>
  if (!items) return <p className="text-sm text-gray-500">{a.chargement}</p>
  if (!items.length) return <div className="py-4 text-center text-base text-gray-600 dark:text-gray-300"><Illustration id="V7" />{a.vide}</div>
  const plusieursOrgs = new Set(items.map(i => i.organisationId)).size > 1
  return (
    <div className="space-y-5">
      {ORDRE.map(type => {
        const groupe = items.filter(i => i.type === type)
        if (!groupe.length) return null
        const titre = `${a.groupes[type]} (${groupe.length})`
        return (
          <section key={type} aria-label={titre} className={`rounded-lg border-l-4 ${TON[type]} bg-white px-4 py-3 shadow-xs dark:bg-gray-800`}>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">{titre}</h2>
            <ul className="mt-1 divide-y divide-gray-200 dark:divide-gray-700">
              {groupe.map((i, k) => (
                <li key={`${i.categorie}-${k}`} className="flex flex-col gap-x-6 py-2.5 sm:flex-row sm:items-baseline sm:justify-between">
                  <div className="min-w-0">
                    <Link href={i.lien} onClick={e => void ouvrir(e, i)} className="font-medium text-ebios-700 wrap-break-word hover:underline dark:text-ebios-300 pointer-coarse:py-1">{i.intitule}</Link>
                    <p className="text-sm text-gray-600 dark:text-gray-300">
                      <span>{i.libelleCategorie}</span>
                      {plusieursOrgs && i.organisation && <span> · {i.organisation}</span>}
                    </p>
                  </div>
                  <span className={`shrink-0 text-sm tabular-nums ${type === 'EN_RETARD' ? 'font-medium text-red-700 dark:text-red-300' : 'text-gray-700 dark:text-gray-200'}`}>{etatLocalise(i, locale)}</span>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
      <p className="text-sm text-gray-600 dark:text-gray-300">{a.note}</p>
    </div>
  )
}
