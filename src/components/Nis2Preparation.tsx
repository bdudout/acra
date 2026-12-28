'use client'

// ─── Préparation NIS 2 ───────────────────────────────────────────────────────
// Statut en haut, une action principale (« Prochaine étape »), six lignes d'étape repliées. Les états arrivent calculés du
// serveur ; seuls le statut, quelques dates et un contact se saisissent ici (docs/specs/preparation-nis2.md).
import { useId, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ExternalLink } from 'lucide-react'
import EnTetePage from '@/components/ui/EnTetePage'
import SectionRepliable from '@/components/ui/SectionRepliable'
import { useTranslation } from '@/lib/i18n/context'
import { apiErrorMessage } from '@/lib/api-error'
import { formatDate } from '@/lib/format'
import { clearNavModulesCache, NAV_MODULES_CHANGES } from '@/lib/nav-modules-cache'
import { ACTIVITES_HORS_LOI, ACTIVITES_PROPRES, EFFECTIFS, FINANCES, SECTEURS_CRITIQUES, SECTEURS_HAUTEMENT_CRITIQUES, STATUTS_NIS2, TYPES_ENTITE, questionsUtiles, reglementExecutionVise, suggererStatut,
  type EtapeId, type EtatEtape, type QuestionNis2, type ReponsesNis2, type StatutNis2 } from '@/lib/nis2-preparation'
import type { OrganisationGroupe, PreparationVue } from '@/lib/nis2-preparation.server'
import Illustration from '@/components/ui/Illustration'

const SITE_ANSSI = 'https://messervices.cyber.gouv.fr/nis2'
const REGLEMENT_EXECUTION = 'https://eur-lex.europa.eu/eli/reg_impl/2024/2690/oj'
const BLEU = 'bg-ebios-100 text-ebios-800 dark:bg-ebios-500/20 dark:text-ebios-200'
const GRIS = 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200'
const TON_ETAT: Record<EtatEtape, string> = {
  a_faire: GRIS, en_cours: 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200',
  fait: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300', dora: BLEU,
}
const LIEN = 'inline-flex min-h-11 items-center gap-1 font-medium text-ebios-700 hover:underline dark:text-ebios-300'

function Pastille({ ton, children }: { ton: string; children: ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-medium ${ton}`}>{children}</span>
}

type Champ = 'preEnregistreLe' | 'contactNom' | 'contactEmail' | 'mesuresApprouveesLe' | 'directionFormeeLe' | 'contactAnssiVerifieLe' | 'exerciceLe'
type Resultat = { ok: true } | { ok: false; message: string; champs: string[] }

export default function Nis2Preparation({ vue, active, peutGerer, estAdmin, referentiels, groupe }: {
  vue: PreparationVue
  /** L'organisation affichée est l'organisation active : ses écrans s'ouvrent directement. */
  active: boolean
  peutGerer: boolean
  estAdmin: boolean
  referentiels: { code: string; nom: string }[]
  /** Organisations gérées du périmètre, par page ; null : pas de vue groupe. */
  groupe: { lignes: OrganisationGroupe[]; page: number; pages: number } | null
}) {
  const { t, locale } = useTranslation()
  const n = t.nis2Prep
  const u = n.ui
  const router = useRouter()
  const { statut, mesures, ecarts, prochaine } = vue
  const [echecLien, setEchecLien] = useState(false)
  const etat = (id: EtapeId) => vue.etapes.find(e => e.id === id)?.etat

  async function enregistrer(corps: Record<string, unknown>): Promise<Resultat> {
    try {
      const r = await fetch(`/api/organizations/${vue.orgId}/nis2`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) })
      if (r.ok) {
        router.refresh()
        // Le statut décide de l'entrée du menu : la barre se met à jour.
        if ('statut' in corps) window.dispatchEvent(new Event(NAV_MODULES_CHANGES))
        return { ok: true }
      }
      const d = await r.json().catch(() => ({})) as { error?: string; fields?: string[] }
      return { ok: false, message: apiErrorMessage(d.error, t, u.erreur), champs: d.fields ?? [] }
    } catch { return { ok: false, message: u.erreur, champs: [] } }
  }

  // Les autres écrans portent sur l'organisation active : on y bascule d'abord si besoin.
  async function ouvrir(e: MouseEvent<HTMLAnchorElement>, href: string) {
    if (active) return
    e.preventDefault(); setEchecLien(false)
    // Ctrl / Cmd / Maj + clic : l'onglet s'ouvre tout de suite, sa page une fois l'organisation choisie.
    const onglet = e.metaKey || e.ctrlKey || e.shiftKey ? window.open('', '_blank') : null
    const r = await fetch('/api/org/active', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orgId: vue.orgId }) }).catch(() => null)
    if (!r?.ok) { onglet?.close(); setEchecLien(true); return }
    clearNavModulesCache()
    if (onglet) onglet.location.href = href
    else window.location.assign(href)
  }
  const lien = (href: string, texte: string, className = LIEN) => <Link href={href} onClick={e => void ouvrir(e, href)} className={className}>{texte}</Link>

  const evaluation = `/conformite/socle?ref=${encodeURIComponent(mesures.referentiel)}`
  // Éditeur utilisable : conformité suivie au niveau de l'organisation et référentiel actif. Sinon l'étape explique pourquoi.
  const refActif = !peutGerer || referentiels.some(r => r.code === mesures.referentiel)
  const evaluable = vue.conformiteOrganisation && refActif
  const lienPlan = ecarts.sansAction > 0 || mesures.evalues === 0 ? evaluation : '/actions?origine=conformite'
  const nomEtape = prochaine ? n.etapes[prochaine].nom : ''
  const hrefProchaine = !evaluable && prochaine === 'mesures' ? '#nis2-mesures' : prochaine === 'mesures' ? evaluation : prochaine === 'plan' ? lienPlan : `#nis2-${prochaine}`
  const libelleProchaine = u.prochaine.replace('{etape}', nomEtape)

  // Sans statut NIS 2 mais avec des obligations : jamais présenté comme « à déterminer ».
  const libelleStatut = (o: Pick<PreparationVue, 'statut' | 'horsStatut'>) => (o.horsStatut ? u.sansStatut : n.statuts[o.statut])

  const section = (id: EtapeId, contenu: ReactNode, ouvert = false) => {
    const e = etat(id)
    const numero = vue.etapes.findIndex(x => x.id === id) + 1
    return (
      <SectionRepliable key={id} id={`nis2-${id}`} ouvertParDefaut={ouvert} titre={numero ? `${numero}. ${n.etapes[id].nom}` : n.etapes[id].nom}
        resume={e && <Pastille ton={TON_ETAT[e]}>{n.etats[e]}</Pastille>}>
        <div className="space-y-3 text-base text-gray-700">
          <p className="max-w-3xl">{n.etapes[id].texte}</p>
          {e === 'dora' ? <p>{u.doraEtape}</p> : contenu}
        </div>
      </SectionRepliable>
    )
  }
  const pageGroupe = (page: number) => `/conformite/nis2?org=${encodeURIComponent(vue.orgId)}&page=${page}`
  const saisie = (champs: Champ[]) => <Saisie champs={champs} vue={vue} peutGerer={peutGerer} enregistrer={enregistrer} />

  return (
    <>
      <EnTetePage avant={<Link href="/conformite" className="text-ebios-700 hover:underline dark:text-ebios-300">← {u.retour}</Link>}
        titre={u.titre} sousTitre={u.sousTitre.replace('{org}', vue.nom)} actions={<Illustration id="B2" className="h-[84px] w-28 max-sm:hidden!" />} />

      <section aria-label={n.etapes.statut.nom} className="card mb-4 flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="min-w-0 space-y-1">
          <p className="flex flex-wrap items-center gap-2 text-xl font-semibold text-gray-900">
            {libelleStatut(vue)}
            {!peutGerer && <Pastille ton={GRIS}>{u.lectureSeule}</Pastille>}
          </p>
          {vue.statutConfirmeLe && <p className="text-sm text-gray-600">{u.confirmeLe.replace('{date}', formatDate(vue.statutConfirmeLe, locale))}</p>}
          {vue.avancement.total > 0 && <p className="text-base text-gray-700">{u.avancement.replace('{n}', String(vue.avancement.faites)).replace('{total}', String(vue.avancement.total))}</p>}
          {vue.horsStatut && <p className="max-w-3xl text-base text-gray-700">{n.motifs[vue.horsStatut === 'BUREAU' ? 'bureauEnregistrement' : 'etatRegalien']}</p>}
          {statut === 'NON_CONCERNEE' ? <p className="text-base text-gray-700">{u.nonConcernee}</p>
            : !prochaine ? <p className="text-base text-gray-700">{u.termine}</p>
            : !peutGerer && <p className="text-base text-gray-700">{u.prochaineLecture.replace('{etape}', nomEtape)}</p>}
        </div>
        {peutGerer && prochaine && (hrefProchaine.startsWith('#')
          ? <a href={hrefProchaine} className="btn-primary min-h-11 text-center sm:shrink-0">{libelleProchaine}</a>
          : lien(hrefProchaine, libelleProchaine, 'btn-primary min-h-11 text-center sm:shrink-0'))}
      </section>

      {echecLien && <p role="alert" className="mb-4 text-base text-red-700 dark:text-red-300">{u.erreurLien}</p>}

      {vue.financiere && (
        <aside className="card mb-4 border-l-4 border-l-ebios-600 p-4 text-base text-gray-700">
          <p className="font-semibold text-gray-900">{u.doraTitre}</p>
          <p className="max-w-4xl">{statut === 'NON_CONCERNEE' ? u.doraTexteHors : u.doraTexte}</p>
          {vue.reglementaireActive && lien('/reglementaire', u.doraLien)}
        </aside>
      )}

      <div className="space-y-3">
        {section('statut', <AideStatut vue={vue} peutGerer={peutGerer} enregistrer={enregistrer} />, statut === 'A_DETERMINER' && !vue.horsStatut)}
        {vue.etapes.length > 0 && <>
          {etat('enregistrement') && section('enregistrement', <>
            <a href={SITE_ANSSI} target="_blank" rel="noopener noreferrer" className={LIEN}>{u.lienAnssi}<ExternalLink size={15} aria-hidden="true" /></a>
            {saisie(['preEnregistreLe', 'contactNom', 'contactEmail'])}
          </>)}
          {etat('direction') && section('direction', <>{saisie(['mesuresApprouveesLe', 'directionFormeeLe'])}{peutGerer && lien('/documents', u.lienDocuments)}</>)}
          {etat('mesures') && section('mesures', <>
            <p>{u.evalues.replace('{n}', String(mesures.evalues)).replace('{total}', String(mesures.total)).replace('{taux}', String(mesures.taux))}</p>
            {mesures.facultatifs && <p className="text-sm text-gray-600">{u.facultatifs.replace('{n}', String(mesures.facultatifs.evalues)).replace('{total}', String(mesures.facultatifs.total))}</p>}
            {mesures.nis2Couvertes !== null && <p className="text-sm text-gray-600">{u.nis2Couvertes.replace('{n}', String(mesures.nis2Couvertes))}</p>}
            {!vue.conformiteOrganisation ? <p>{u.conformiteIndisponible}</p>
              : !refActif ? <p>{u.referentielInactif.replace('{ref}', mesures.nom)}</p>
              : peutGerer && lien(evaluation, (etat('mesures') === 'fait' ? u.revoir : etat('mesures') === 'en_cours' ? u.continuer : u.commencer).replace('{ref}', mesures.nom))}
            {vue.recyfObligatoire && <p className="text-sm text-gray-600">{u.recyfObligatoire}</p>}
            {vue.reponses?.type === 'OIV' && <p className="text-sm text-gray-600">{u.recyfOiv}</p>}
            {reglementExecutionVise(vue.reponses) && (
              <div className="text-sm text-gray-600">
                <p>{u.reglementExecution}</p>
                <a href={REGLEMENT_EXECUTION} target="_blank" rel="noopener noreferrer" className={LIEN}>{u.lienReglement}<ExternalLink size={15} aria-hidden="true" /></a>
              </div>
            )}
            {peutGerer && <ChoixReferentiel code={mesures.referentiel} nom={mesures.nom} referentiels={referentiels} enregistrer={enregistrer} />}
          </>)}
          {etat('incidents') && section('incidents', <>
            <p>{u.moduleIncidents.replace('{etat}', vue.incidentsActive ? u.actif : u.inactif)} {!vue.incidentsActive && !estAdmin && u.demanderAdmin}</p>
            {vue.incidentsActive && !vue.delaisNis2Suivis && <p>{u.delaisInactifs} {estAdmin ? lien('/incidents#configuration-incidents', u.lienDelais) : u.demanderAdmin}</p>}
            {vue.exercice?.test && <p>{u.exerciceRepris.replace('{date}', formatDate(vue.exercice.le, locale, 'UTC'))}</p>}
            {saisie(vue.exercice?.test ? ['contactAnssiVerifieLe'] : ['contactAnssiVerifieLe', 'exerciceLe'])}
            {vue.incidentsActive ? lien('/incidents', u.lienIncidents) : estAdmin && lien('/configuration?section=options', u.lienActiver)}
          </>)}
          {etat('plan') && section('plan', <>
            <p>{mesures.evalues === 0 ? u.evaluerDabord : ecarts.total === 0 ? u.aucunEcart : u.ecarts.replace('{n}', String(ecarts.total)).replace('{m}', String(ecarts.sansAction))}</p>
            {vue.suiviEntites && <p className="text-sm text-gray-600">{u.suiviEntites}</p>}
            {ecarts.sansAction > 0 ? peutGerer && lien(evaluation, u.lienTraiter) : ecarts.total > 0 && lien('/actions?origine=conformite', u.lienPlan)}
          </>)}
        </>}
      </div>

      {groupe && (
        <section className="card mt-6 p-4 sm:p-6" aria-labelledby="nis2-groupe">
          <h2 id="nis2-groupe" className="text-xl font-semibold text-gray-900">{u.groupeTitre}</h2>
          <p className="mb-3 text-sm text-gray-600">{u.groupeAide}</p>
          <div className="overflow-x-auto" tabIndex={0} role="group" aria-labelledby="nis2-groupe">
            <table className="w-full text-left text-sm text-gray-700">
              <thead><tr className="border-b border-gray-200">
                {[u.colOrganisation, u.colStatut, u.colAvancement, u.colProchaine].map(c => <th key={c} scope="col" className="py-2 pr-4 font-semibold text-gray-900">{c}</th>)}
              </tr></thead>
              <tbody>{groupe.lignes.map(o => (
                <tr key={o.orgId} className="border-b border-gray-100 last:border-0" aria-current={o.orgId === vue.orgId ? 'true' : undefined}>
                  <th scope="row" className="py-2 pr-4 font-medium">
                    <Link href={`/conformite/nis2?org=${encodeURIComponent(o.orgId)}`} aria-label={u.ouvrir.replace('{org}', o.nom)} className={LIEN}>{o.nom}</Link>
                  </th>
                  <td className="py-2 pr-4">{libelleStatut(o)}</td>
                  <td className="py-2 pr-4 tabular-nums">{o.avancement.total ? `${o.avancement.faites} / ${o.avancement.total}` : '—'}</td>
                  <td className="py-2">{o.prochaine ? n.etapes[o.prochaine].nom : '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {groupe.pages > 1 && (
            <nav aria-label={t.pagination.navigation} className="mt-3 flex flex-wrap items-center gap-4 text-sm text-gray-600">
              {groupe.page > 1 && <Link href={pageGroupe(groupe.page - 1)} className={LIEN}>{t.pagination.precedente}</Link>}
              <span>{t.pagination.page.replace('{page}', String(groupe.page)).replace('{pages}', String(groupe.pages))}</span>
              {groupe.page < groupe.pages && <Link href={pageGroupe(groupe.page + 1)} className={LIEN}>{t.pagination.suivante}</Link>}
            </nav>
          )}
        </section>
      )}

      <p className="mt-6 max-w-4xl text-sm text-gray-600">{u.mention}</p>
    </>
  )
}

/** Aide au statut (quatre questions au plus) : la suggestion préremplit le choix, la personne confirme ou change. */
function AideStatut({ vue, peutGerer, enregistrer }: { vue: PreparationVue; peutGerer: boolean; enregistrer: (c: Record<string, unknown>) => Promise<Resultat> }) {
  const { t } = useTranslation()
  const n = t.nis2Prep
  const u = n.ui
  const uid = useId()
  const [r, setR] = useState<ReponsesNis2>(vue.reponses ?? {})
  const [choix, setChoix] = useState<StatutNis2 | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const [resultat, setResultat] = useState<Resultat | null>(null)
  const s = suggererStatut(r)
  const modifie = JSON.stringify(r) !== JSON.stringify(vue.reponses ?? {})
  const retenu = choix ?? (s && (modifie || vue.statut === 'A_DETERMINER') ? s.statut : vue.statut)

  const suggestion = s && (
    <div role="status" className="rounded-lg border border-gray-200 bg-gray-50 p-3 dark:bg-gray-900/40">
      <p className="font-semibold text-gray-900">{u.suggestion.replace('{statut}', n.statuts[s.statut])}</p>
      <p>{n.motifs[s.motif]}</p>
      {s.reserves.map(r => <p key={r}>{n.reserves[r]}</p>)}
      <p className="text-sm text-gray-600">{u.article.replace('{article}', s.article.replaceAll(' et ', ` ${u.articleEt} `).replace(' à ', ` ${u.articleA} `))}</p>
    </div>
  )
  if (!peutGerer) return suggestion || null

  function repondre(q: QuestionNis2, valeur: string) {
    const suite = { ...r, [q]: valeur || undefined } as ReponsesNis2
    // Une réponse devenue inutile est oubliée : seules les réponses affichées sont enregistrées.
    const utiles = questionsUtiles(suite)
    setR(Object.fromEntries(Object.entries(suite).filter(([k, v]) => v && utiles.includes(k as QuestionNis2))) as ReponsesNis2)
    setChoix(null); setResultat(null)
  }
  const options = (valeurs: readonly string[], libelles: Record<string, string>) => valeurs.map(v => <option key={v} value={v}>{libelles[v]}</option>)
  const OPTIONS: Record<QuestionNis2, ReactNode> = {
    type: options(TYPES_ENTITE, n.types),
    secteur: <>
      <optgroup label={u.groupeHautementCritiques}>{options(SECTEURS_HAUTEMENT_CRITIQUES, n.secteurs)}</optgroup>
      <optgroup label={u.groupeCritiques}>{options(SECTEURS_CRITIQUES, n.secteurs)}</optgroup>
      <optgroup label={u.groupePropres}>{options(ACTIVITES_PROPRES, n.secteurs)}</optgroup>
      <optgroup label={u.groupeAutres}>{options(ACTIVITES_HORS_LOI, n.secteurs)}</optgroup>
    </>,
    effectif: options(EFFECTIFS, n.effectifs),
    finances: options(FINANCES, n.finances),
  }
  async function confirmer(e: FormEvent) {
    e.preventDefault()
    if (envoi) return
    setEnvoi(true)
    const res = await enregistrer({ statut: retenu, ...(modifie && { reponses: Object.keys(r).length ? r : null }) })
    if (res.ok) setChoix(null)
    setResultat(res); setEnvoi(false)
  }
  return (
    <form onSubmit={confirmer} className="max-w-3xl space-y-3">
      <p className="text-sm text-gray-600">{u.aideStatut}</p>
      {questionsUtiles(r).map(q => (
        <div key={q}>
          <label htmlFor={`${uid}-${q}`} className="label">{u[`question_${q}`]}</label>
          <select id={`${uid}-${q}`} aria-describedby={q === 'effectif' ? `${uid}-taille` : undefined} className="input min-h-11" value={r[q] ?? ''} onChange={e => repondre(q, e.target.value)}>
            <option value="">{u.choisir}</option>
            {OPTIONS[q]}
          </select>
          {q === 'effectif' && <p id={`${uid}-taille`} className="mt-1 text-sm text-gray-600">{u.aideTaille}</p>}
        </div>
      ))}
      {suggestion}
      <div>
        <label htmlFor={`${uid}-retenu`} className="label">{u.retenu}</label>
        <select id={`${uid}-retenu`} className="input min-h-11" value={retenu} onChange={e => { setChoix(e.target.value as StatutNis2); setResultat(null) }}>
          {options(STATUTS_NIS2, n.statuts)}
        </select>
      </div>
      <Retour resultat={resultat} />
      <button type="submit" aria-disabled={envoi} className="btn-secondary min-h-11">{u.confirmer}</button>
    </form>
  )
}

function Retour({ resultat }: { resultat: Resultat | null }) {
  const { t } = useTranslation()
  if (!resultat) return null
  return resultat.ok ? <p role="status" className="text-sm text-green-700 dark:text-green-300">{t.nis2Prep.ui.enregistre}</p>
    : <p role="alert" className="text-sm text-red-700 dark:text-red-300">{resultat.message}</p>
}

/** Dates et contact d'une étape ; en lecture seule, les valeurs seulement. */
function Saisie({ champs, vue, peutGerer, enregistrer }: { champs: Champ[]; vue: PreparationVue; peutGerer: boolean; enregistrer: (c: Record<string, unknown>) => Promise<Resultat> }) {
  const { t, locale } = useTranslation()
  const u = t.nis2Prep.ui
  const uid = useId()
  const [valeurs, setValeurs] = useState<Partial<Record<Champ, string>>>(() => Object.fromEntries(champs.map(c => [c, vue.saisie[c] ?? ''])))
  const [envoi, setEnvoi] = useState(false)
  const [resultat, setResultat] = useState<Resultat | null>(null)
  const estDate = (c: Champ) => c.endsWith('Le')

  if (!peutGerer) return (
    <dl className="space-y-1">
      {champs.map(c => { const v = vue.saisie[c]; return <div key={c} className="flex flex-wrap gap-x-2"><dt>{u[c]}</dt><dd className="font-medium text-gray-900 wrap-anywhere">{!v ? u.nonRenseigne : estDate(c) ? formatDate(v, locale, 'UTC') : v}</dd></div> })}
    </dl>
  )
  const refuse = (c: Champ) => !!resultat && !resultat.ok && resultat.champs.includes(c)
  async function soumettre(e: FormEvent) {
    e.preventDefault()
    // Seuls les champs modifiés partent : un autre onglet ou une autre personne a pu changer le reste.
    const modifies = champs.map(c => [c, valeurs[c]?.trim() || null] as const).filter(([c, v]) => v !== vue.saisie[c])
    if (envoi || modifies.length === 0) return
    setEnvoi(true)
    setResultat(await enregistrer(Object.fromEntries(modifies)))
    setEnvoi(false)
  }
  return (
    <form onSubmit={soumettre} noValidate className="max-w-3xl space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {champs.map(c => (
          <div key={c}>
            <label htmlFor={`${uid}-${c}`} className="label">{u[c]}</label>
            <input id={`${uid}-${c}`} type={estDate(c) ? 'date' : c === 'contactEmail' ? 'email' : 'text'} autoComplete="off" maxLength={c === 'contactNom' ? 120 : c === 'contactEmail' ? 254 : undefined}
              className="input min-h-11" value={valeurs[c] ?? ''} aria-invalid={refuse(c) || undefined} aria-describedby={refuse(c) ? `${uid}-${c}-err` : undefined}
              onChange={e => { setValeurs({ ...valeurs, [c]: e.target.value }); setResultat(null) }} />
            {refuse(c) && <p id={`${uid}-${c}-err`} className="mt-1 text-sm text-red-700 dark:text-red-300">{estDate(c) ? u.erreurDate : c === 'contactEmail' ? u.erreurEmail : u.erreur}</p>}
          </div>
        ))}
      </div>
      <Retour resultat={resultat} />
      <button type="submit" aria-disabled={envoi} className="btn-secondary min-h-11">{u.enregistrer}</button>
    </form>
  )
}

/** Référentiel suivi (R4). L'évaluation du ReCyF, si elle existe, est conservée. */
function ChoixReferentiel({ code, nom, referentiels, enregistrer }: { code: string; nom: string; referentiels: { code: string; nom: string }[]; enregistrer: (c: Record<string, unknown>) => Promise<Resultat> }) {
  const { t } = useTranslation()
  const u = t.nis2Prep.ui
  const uid = useId()
  const [resultat, setResultat] = useState<Resultat | null>(null)
  const [envoi, setEnvoi] = useState(false)
  // Référentiel désactivé depuis : il reste affiché tant qu'il est suivi.
  const [choix, setChoix] = useState(code)
  const options = referentiels.some(r => r.code === code) ? referentiels : [{ code, nom }, ...referentiels]
  return (
    <form className="max-w-3xl space-y-2" onSubmit={async e => {
      e.preventDefault()
      if (envoi || choix === code) return
      setEnvoi(true); setResultat(await enregistrer({ referentiel: choix })); setEnvoi(false)
    }}>
      <label htmlFor={uid} className="label">{u.referentielSuivi}</label>
      <select id={uid} className="input min-h-11" value={choix} aria-describedby={`${uid}-aide`} onChange={e => { setChoix(e.target.value); setResultat(null) }}>
        {options.map(r => <option key={r.code} value={r.code}>{r.nom}</option>)}
      </select>
      <p id={`${uid}-aide`} className="text-sm text-gray-600">{u.referentielAide}</p>
      <Retour resultat={resultat} />
      <button type="submit" aria-disabled={envoi} className="btn-secondary min-h-11">{u.enregistrer}</button>
    </form>
  )
}
