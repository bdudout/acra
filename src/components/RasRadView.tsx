'use client'

// ─── Vue RAS / RAD ───────────────────────────────────────────────────────────
// En-tête (titre, sorties PDF réunies dans « Exporter »), puis la situation avant la règle.
// Deux blocs : la DÉCLARATION d'appétence (RAS) — seuils d'appétit par catégorie,
// maturité visée par référentiel — et le TABLEAU DE BORD (RAD) — position réelle
// face à ces limites, avec un voyant par indicateur et un voyant global. Données
// assemblées côté serveur (lib/ras-rad.server) ; règles des voyants : lib/ras-rad.

import Link from 'next/link'
import { Download } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import ModuleGuide from '@/components/ModuleGuide'
import EnTetePage from '@/components/ui/EnTetePage'
import MenuActions from '@/components/ui/MenuActions'
import type { Voyant } from '@/lib/ras-rad'
import type { RasExportData } from '@/lib/ras-export'
import Illustration from '@/components/ui/Illustration'

export interface RasRadData {
  global: Voyant
  modules: { registre: boolean; maturite: boolean; kri: boolean }
  appetit: (RasExportData & { voyant: Voyant }) | null
  maturite: { code: string; nom: string; cible: number | null; averageCurrent: number | null; averageTarget: number | null; belowTarget: number; assessed: number; total: number; voyant: Voyant }[]
  kri: { total: number; alerte: number; critique: number; enAlerte: { intitule: string; statut: string; valeur: number | null; unite: string | null }[]; voyant: Voyant } | null
}

const COULEUR: Record<Voyant, string> = {
  VERT: 'bg-green-500', ORANGE: 'bg-amber-500', ROUGE: 'bg-red-600', GRIS: 'bg-gray-300 dark:bg-gray-600',
}

export default function RasRadView({ data }: { data: RasRadData }) {
  const { t, locale } = useTranslation()
  const nombre = (n: number | null) => (n === null ? '—' : new Intl.NumberFormat(locale).format(n))
  const a = t.appetence
  const voyants = a.voyants as Record<Voyant, string>
  const pastille = (v: Voyant) => (
    <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-medium text-gray-900">
      <span aria-hidden="true" className={`inline-block size-3 rounded-full ${COULEUR[v]}`} />{voyants[v]}
    </span>
  )
  const off = <p className="mt-1 text-sm text-gray-600">{a.moduleOff}</p>

  return (
    <div className="space-y-6">
      <EnTetePage titre={a.title} sousTitre={<p className="max-w-3xl">{a.subtitle}</p>} actions={<>
        <MenuActions libelle={t.nav.exporter} Icone={Download} actions={[
          { libelle: a.exportRasRad, href: '/api/appetence/export' },
          data.modules.registre && { libelle: a.exportRas, href: '/api/appetit/ras' },
        ]} />
        <Illustration id="B3" className="h-[84px] w-28 max-sm:hidden! lg:order-first" />
      </>} />
      <ModuleGuide guide={a.guide} replie />

      {/* ── RAD ── */}
      <section aria-labelledby="rad-title" className="card p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div>
            <h2 id="rad-title" className="text-xl font-semibold text-gray-900">{a.radTitle}</h2>
            <p className="mt-1 text-base text-gray-600">{a.radIntro}</p>
          </div>
          <p className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-lg font-bold text-gray-900">
            <span className="text-base font-normal text-gray-700">{a.globalLabel} :</span>
            <span aria-hidden="true" className={`inline-block size-4 rounded-full ${COULEUR[data.global]}`} /><span>{voyants[data.global]}</span>
          </p>
        </div>
        <div className="mt-4 grid gap-5 lg:grid-cols-3">
          <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"><h3 className="text-base font-semibold text-gray-900">{a.appetitIndicator}</h3>{data.appetit && pastille(data.appetit.voyant)}</div>
            {!data.appetit ? off : (
              <>
                <p className="mt-2 text-base tabular-nums text-gray-900">{a.appetitDetail.replace('{dans}', String(data.appetit.synthese.dansAppetit)).replace('{evalues}', String(data.appetit.synthese.evalues)).replace('{hors}', String(data.appetit.synthese.horsAppetit))}</p>
                {data.appetit.depassements.length > 0 && (
                  <>
                    <h4 className="mt-3 text-sm font-semibold text-gray-700">{a.depassements}</h4>
                    <ul className="mt-1 space-y-2 text-sm">
                      {data.appetit.depassements.map((d, i) => (
                        <li key={i} className="flex justify-between gap-3"><span className="min-w-0 text-gray-900 wrap-break-word">{d.intitule}</span><span className="shrink-0 tabular-nums text-red-700">{d.niveauResiduel} · {a.ecart.replace('{n}', String(d.ecart))}</span></li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}
          </div>
          <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
            <h3 className="text-base font-semibold text-gray-900">{a.maturiteIndicator}</h3>
            {!data.modules.maturite ? off : data.maturite.length === 0 ? <p className="mt-2 text-sm text-gray-600">{a.noMaturite}</p> : (
              <ul className="mt-2 space-y-3 text-sm">
                {data.maturite.map(m => (
                  <li key={m.code}>
                    <div className="flex flex-wrap justify-between gap-x-3"><span className="font-medium text-gray-900">{m.nom}</span>{pastille(m.voyant)}</div>
                    <p className="tabular-nums text-gray-600">{a.maturiteDetail.replace('{cur}', nombre(m.averageCurrent)).replace('{tgt}', nombre(m.averageTarget)).replace('{below}', String(m.belowTarget))}</p>
                  </li>
                ))}
              </ul>
            )}
            {data.modules.maturite && <Link href="/maturite" className="mt-3 inline-flex min-h-6 items-center text-sm font-medium text-ebios-700 hover:underline pointer-coarse:min-h-11">{a.openMaturite}</Link>}
          </div>
          <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"><h3 className="text-base font-semibold text-gray-900">{a.kriIndicator}</h3>{data.kri && pastille(data.kri.voyant)}</div>
            {!data.kri ? off : (
              <>
                <p className="mt-2 text-base tabular-nums text-gray-900">{a.kriDetail.replace('{critique}', String(data.kri.critique)).replace('{alerte}', String(data.kri.alerte)).replace('{total}', String(data.kri.total))}</p>
                <ul className="mt-2 space-y-2 text-sm">
                  {data.kri.enAlerte.map((k, i) => (
                    <li key={i} className="flex justify-between gap-3"><span className="min-w-0 text-gray-900 wrap-break-word">{k.intitule}</span><span className={`shrink-0 tabular-nums ${k.statut === 'CRITIQUE' ? 'text-red-700' : 'text-amber-800'}`}>{nombre(k.valeur)}{k.unite ? ` ${k.unite}` : ''}</span></li>
                  ))}
                </ul>
                <Link href="/kri" className="mt-3 inline-flex min-h-6 items-center text-sm font-medium text-ebios-700 hover:underline pointer-coarse:min-h-11">{a.openKri}</Link>
              </>
            )}
          </div>
        </div>
        <p className="mt-4 text-sm text-gray-600">{a.rules}</p>
      </section>

      {/* ── RAS ── */}
      <section aria-labelledby="ras-title" className="card p-4 sm:p-6">
        <h2 id="ras-title" className="text-xl font-semibold text-gray-900">{a.rasTitle}</h2>
        <p className="mt-1 text-base text-gray-600">{a.rasIntro}</p>
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          <div>
            <h3 className="text-base font-semibold text-gray-900">{a.seuilGlobal}</h3>
            {!data.modules.registre ? off : (
              <>
                <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900">{data.appetit?.seuilGlobal ?? a.noSeuil}</p>
                <h4 className="mt-3 text-sm font-semibold text-gray-700">{a.categories}</h4>
                {data.appetit && data.appetit.categories.length > 0 ? (
                  <ul className="mt-1 divide-y text-base divide-gray-200">
                    {data.appetit.categories.map(c => <li key={c.code} className="flex justify-between gap-3 py-2"><span>{c.label}</span><span className="tabular-nums font-medium">{c.seuil}</span></li>)}
                  </ul>
                ) : <p className="mt-1 text-sm text-gray-600">{a.noCategories}</p>}
                <Link href="/cartographie" className="btn-secondary mt-4 inline-block text-sm">{a.editAppetit}</Link>
              </>
            )}
          </div>
          <div>
            <h3 className="text-base font-semibold text-gray-900">{a.maturiteTargets}</h3>
            {!data.modules.maturite ? off : data.maturite.length === 0 ? <p className="mt-1 text-sm text-gray-600">{a.noMaturite}</p> : (
              <ul className="mt-1 divide-y text-base divide-gray-200">
                {data.maturite.map(m => <li key={m.code} className="flex justify-between gap-3 py-2"><span>{m.nom}</span><span className="tabular-nums text-gray-600">{a.cible} {nombre(m.cible ?? m.averageTarget)}</span></li>)}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
