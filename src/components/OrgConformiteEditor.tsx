'use client'

// Éditeur du SOCLE DE CONFORMITÉ au niveau organisation. Permet à un ADMIN / RSSI /
// Risk Manager de renseigner directement la conformité de référence de l'org
// (par référentiel), sans passer par une analyse — ce qui débloque le dashboard
// /conformite (auparavant en impasse quand aucun suivi n'existait). Réutilise la
// grille ConformiteGrid + l'API /api/organizations/[orgId]/conformite.

import { grouperReferentielsSocle } from '@/lib/socle-referentiels'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Save, CheckCircle2, Trash2 } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import EnTetePage from '@/components/ui/EnTetePage'
import MenuActions from '@/components/ui/MenuActions'
import ConformiteGrid from '@/components/ConformiteGrid'
import { avecAnciennesExigences } from '@/lib/anciennes-exigences'
import ConformiteHistory from '@/components/ConformiteHistory'
import TraitementsRegistre from '@/components/TraitementsRegistre'
import type { FrameworkControl } from '@/lib/frameworks-data'
import { conformiteStats, type ConformiteEntry, type ConformiteStatut } from '@/lib/conformite'
import { confronterDeclaration, type CouvertureExigenceLite } from '@/lib/conformite-constats'

interface RefOpt { code: string; nom: string }

const etiquette = 'block min-w-0 text-sm font-medium text-gray-700'
const champ = 'mt-1 block min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-base text-gray-900 pointer-coarse:min-h-11 dark:border-gray-600 dark:bg-gray-800'

export default function OrgConformiteEditor({ orgId, orgNom, referentiels, initialRef, multiSuivi = false, lockRef = false, recommandes = [], avant, note }: {
  orgId: string
  orgNom: string
  referentiels: RefOpt[]
  initialRef: string
  /** Portée ENTITE : plusieurs suivis nommés par référentiel. */
  multiSuivi?: boolean
  /** Page détaillée d'un référentiel ciblé (?ref=) → référentiel verrouillé (pas de sélecteur). */
  lockRef?: boolean
  /** n° 53 : codes recommandés pour le secteur de l'organisation, présentés en tête du sélecteur. */
  recommandes?: string[]
  /** Lien de retour, au-dessus du titre. */
  avant?: ReactNode
  /** Aide affichée après le titre. */
  note?: ReactNode
}) {
  const { t, locale } = useTranslation()
  const c = t.conformiteSocle
  const [ref, setRef] = useState(initialRef)
  // Suivi ciblé : '' = org-wide ; sinon libellé d'entité/socle (multi-suivis).
  const [entite, setEntite] = useState('')
  const [suivis, setSuivis] = useState<{ entite: string; nom: string | null; taux: number }[]>([])
  const [newSuivi, setNewSuivi] = useState('')
  const [entries, setEntries] = useState<ConformiteEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [snapshotting, setSnapshotting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  // Rafraîchit le registre des traitements après création/rattachement depuis la grille.
  const [traitementsKey, setTraitementsKey] = useState(0)
  // Reprendre la conformité d'une analyse.
  const [analysesDispo, setAnalysesDispo] = useState<{ id: string; nom: string; count: number }[]>([])
  const [importFrom, setImportFrom] = useState('')
  const [importing, setImporting] = useState(false)

  // Contrôles du référentiel sélectionné — résolus côté serveur (builtin OU custom).
  const [exigences, setExigences] = useState<FrameworkControl[]>([])
  // Anciennes exigences (référentiel mis à jour) : affichées seulement si ce suivi les a évaluées.
  const controles = useMemo(() => avecAnciennesExigences(ref, exigences, entries.map(e => e.ref), locale), [ref, exigences, entries, locale])
  const stats = useMemo(() => conformiteStats(entries, controles.length), [entries, controles.length])
  // Ce que constatent le contrôle permanent et l'audit sur chaque exigence (lecture seule).
  const [couverture, setCouverture] = useState<CouvertureExigenceLite[]>([])
  const constats = useMemo(() => confronterDeclaration(couverture, entries), [couverture, entries])
  const nbAnomalies = [...constats.values()].filter(x => x.statut === 'ANOMALIE').length
  const nbDivergences = [...constats.values()].filter(x => x.divergent).length

  // Changer de référentiel repart sur le suivi org-wide.
  useEffect(() => { setEntite('') }, [ref])

  useEffect(() => {
    let annule = false
    setLoading(true); setError(null)
    const qs = `referentiel=${encodeURIComponent(ref)}&entite=${encodeURIComponent(entite)}`
    Promise.all([
      fetch(`/api/organizations/${orgId}/conformite?${qs}`).then(r => r.ok ? r.json() : null),
      fetch(`/api/referentiels/exigences?code=${encodeURIComponent(ref)}`).then(r => r.ok ? r.json() : null),
      fetch(`/api/organizations/${orgId}/conformite/import?referentiel=${encodeURIComponent(ref)}`).then(r => r.ok ? r.json() : null),
      fetch(`/api/organizations/${orgId}/conformite/suivis?referentiel=${encodeURIComponent(ref)}`).then(r => r.ok ? r.json() : null),
      fetch(`/api/referentiels/couverture?code=${encodeURIComponent(ref)}`).then(r => r.ok ? r.json() : null).catch(() => null),
    ])
      .then(([conf, exi, imp, sv, cov]) => {
        if (annule) return
        setCouverture(Array.isArray(cov?.parExigence) ? cov.parExigence : [])
        setEntries(Array.isArray(conf?.entries) ? conf.entries : [])
        setExigences(Array.isArray(exi?.exigences) ? exi.exigences.map((e: { ref: string; nom: string; categorie?: string }) => ({ ref: e.ref, nom: e.nom, categorie: e.categorie })) : [])
        setAnalysesDispo(Array.isArray(imp?.analyses) ? imp.analyses : [])
        setSuivis(Array.isArray(sv?.suivis) ? sv.suivis : [])
        setImportFrom('')
      })
      .catch(() => { if (!annule) setError(c.loadError) })
      .finally(() => { if (!annule) setLoading(false) })
    return () => { annule = true }
  }, [orgId, ref, entite, reloadKey, c.loadError])

  function creerSuivi() {
    const nom = newSuivi.trim().slice(0, 80)
    if (!nom) return
    // Optimiste : ajoute le suivi à la liste et bascule dessus (créé en base au 1er contrôle coté).
    setSuivis(s => s.some(x => x.entite === nom) ? s : [...s, { entite: nom, nom, taux: 0 }])
    setNewSuivi(''); setEntite(nom)
  }

  async function reprendreAnalyse() {
    if (!importFrom) return
    setImporting(true); setError(null)
    const res = await fetch(`/api/organizations/${orgId}/conformite/import`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ referentiel: ref, entite, analyseId: importFrom }),
    })
    setImporting(false)
    if (!res.ok) { setError(c.saveError); return }
    setSavedAt(Date.now()); setReloadKey(k => k + 1)
  }

  // Persiste le changement d'UN contrôle (statut + commentaire + traitement).
  async function persist(e: ConformiteEntry) {
    const res = await fetch(`/api/organizations/${orgId}/conformite`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        referentiel: ref, entite, ref: e.ref, statut: e.statut,
        commentaire: e.commentaire ?? null, traitement: e.traitement ?? null,
      }),
    })
    if (!res.ok) { setError(c.saveError); return }
    setSavedAt(Date.now())
  }

  function onChange(next: ConformiteEntry[]) {
    const avant = new Map(entries.map(e => [e.ref, e]))
    setEntries(next)
    setError(null)
    for (const e of next) {
      const b = avant.get(e.ref)
      if (!b || b.statut !== e.statut || b.commentaire !== e.commentaire || b.traitement !== e.traitement) persist(e)
    }
  }

  async function arreterSuivi() {
    const suffix = entite ? ` — ${entite}` : ''
    if (!confirm(c.stopConfirm.replace('{ref}', ref).replace('{suffix}', suffix))) return
    setError(null)
    const qs = `referentiel=${encodeURIComponent(ref)}&entite=${encodeURIComponent(entite)}`
    const res = await fetch(`/api/organizations/${orgId}/conformite?${qs}`, { method: 'DELETE' })
    if (!res.ok) { setError(c.saveError); return }
    setEntite(''); setEntries([]); setSavedAt(null); setReloadKey(k => k + 1)
  }

  async function figerVersion() {
    setSnapshotting(true); setError(null)
    const res = await fetch(`/api/organizations/${orgId}/conformite`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ referentiel: ref, entite, label: new Date().toLocaleDateString(locale) }),
    })
    setSnapshotting(false)
    if (res.ok) setSavedAt(Date.now()); else setError(c.saveError)
  }

  return (
    <div className="space-y-6">
      <EnTetePage avant={avant} titre={c.title} sousTitre={<p className="max-w-3xl">{c.subtitle.replace('{org}', orgNom)}</p>}
        actions={<>
          {savedAt && (
            <span role="status" className="inline-flex items-center gap-1 text-sm text-green-700">
              <CheckCircle2 size={16} aria-hidden="true" /> {c.saved}
            </span>
          )}
          <button type="button" onClick={figerVersion} disabled={snapshotting || stats.evalues === 0} title={c.snapshotHint}
            className="btn-secondary inline-flex items-center gap-2 text-sm disabled:opacity-50">
            <Save size={16} aria-hidden="true" /> {snapshotting ? c.snapshotting : c.snapshot}
          </button>
          {/* Arrêter le suivi supprime l'historique : à part de « Figer », avec la même confirmation. */}
          {stats.evalues > 0 && <MenuActions libelle={t.nav.plusActions} variante="icone" actions={[{ libelle: c.stopBtn, Icone: Trash2, danger: true, onSelect: arreterSuivi }]} />}
        </>} />

      {note}

      <div className="grid items-end gap-4 md:grid-cols-2">
        {lockRef ? (
          <div className="text-sm text-gray-600">
            <span className="block font-medium">{c.referentiel}</span>
            <span className="mt-1 block text-lg font-semibold text-gray-900">{referentiels.find(r => r.code === ref)?.nom ?? ref}</span>
          </div>
        ) : (
          <label className={etiquette}>
            <span>{c.referentiel}</span>
            <select value={ref} onChange={e => setRef(e.target.value)} className={champ}>
              {(() => {
                const g = grouperReferentielsSocle(referentiels, recommandes)
                const opt = (r: RefOpt) => <option key={r.code} value={r.code}>{r.nom}</option>
                return g.recommandes.length
                  ? <><optgroup label={c.recommandesSecteur}>{g.recommandes.map(opt)}</optgroup><optgroup label={c.autresReferentiels}>{g.autres.map(opt)}</optgroup></>
                  : g.autres.map(opt)
              })()}
            </select>
          </label>
        )}
        {/* Sélecteur de suivi (portée ENTITE : plusieurs suivis nommés par référentiel) */}
        {multiSuivi && (
          <label className={etiquette}>
            <span>{c.suiviLabel}</span>
            <select value={entite} onChange={e => setEntite(e.target.value)} className={champ}>
              <option value="">{c.suiviOrg}</option>
              {suivis.filter(s => s.entite).map(s => (
                <option key={s.entite} value={s.entite}>{(s.nom || s.entite)} — {s.taux}%</option>
              ))}
            </select>
          </label>
        )}
        {multiSuivi && (
          <div className="flex items-end gap-2 md:col-start-2">
            <label className={`${etiquette} grow`}>
              <span>{c.suiviNew}</span>
              <input value={newSuivi} onChange={e => setNewSuivi(e.target.value)} placeholder={c.suiviNewPh} className={champ} />
            </label>
            <button type="button" onClick={creerSuivi} disabled={!newSuivi.trim()} className="btn-secondary min-h-10 text-sm disabled:opacity-50">{c.suiviAdd}</button>
          </div>
        )}
      </div>

      {/* Reprendre la conformité d'une analyse — proposé UNIQUEMENT tant que le suivi
          est vide (première fois) ; inutile une fois le référentiel déjà renseigné. */}
      {analysesDispo.length > 0 && stats.evalues === 0 && (
        <div className="card flex flex-wrap items-center gap-3 px-4 py-3 text-base">
          <span className="text-gray-900">{c.importLabel}</span>
          <select value={importFrom} onChange={e => setImportFrom(e.target.value)} aria-label={c.importLabel} className={`${champ} mt-0! w-auto! max-w-full`}>
            <option value="">{c.importSelect}</option>
            {analysesDispo.map(a => <option key={a.id} value={a.id}>{a.nom} ({a.count})</option>)}
          </select>
          <button onClick={reprendreAnalyse} disabled={!importFrom || importing} className="btn-secondary min-h-10 text-sm disabled:opacity-50">
            {importing ? c.importing : c.importBtn}
          </button>
        </div>
      )}

      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 text-red-700 px-3 py-2 text-sm">{error}</div>}

      {!loading && nbAnomalies > 0 && (
        <div role="status" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-base text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          {t.conformiteConstats.banner.replace('{n}', String(nbAnomalies))}
          {nbDivergences > 0 && <> {t.conformiteConstats.bannerDivergences.replace('{n}', String(nbDivergences))}</>}
        </div>
      )}

      {loading
        ? <p className="py-8 text-center text-base text-gray-600">{t.loading}</p>
        : <ConformiteGrid controles={controles} entries={entries} onChange={onChange} showVulnCatalog={false} constats={constats} pleineHauteur
            traitementCtx={{ orgId, referentiel: ref, entite }} onTraitementsChanged={() => setTraitementsKey(k => k + 1)}
            apresStatistiques={<>
              {/* Avant la liste (longue et sans défilement interne), repliés : toujours à portée. */}
              {/* Historique & tendance du taux — la version se fige via le bouton « Figer » de l'en-tête, donc canEdit=false. */}
              <div className="card px-4 py-3 [&>div]:mt-0 [&>div]:border-t-0 [&>div]:pt-0">
                <ConformiteHistory key={`${ref}|${entite}|${reloadKey}`} orgId={orgId} referentiel={ref} entite={entite} locale={locale} canEdit={false} />
              </div>
              {/* Registre des traitements réels (plans / dérogations / acceptations de risque) */}
              <TraitementsRegistre key={`${ref}|${entite}|${traitementsKey}`} orgId={orgId} referentiel={ref} entite={entite} locale={locale} canEdit />
            </>} />}
    </div>
  )
}
