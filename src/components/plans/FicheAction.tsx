'use client'

// ─── Fiche d'une action (docs/specs/plan-action-unique.md, R2, R4, R5) ───────
// Tout ce qu'on demande au responsable, au même endroit : pourquoi (origines), ajustements, suivi externe.
// Les boutons suivent `droits`, calculés par le serveur. À l'ouverture par le responsable, POST
// …/vu ; les ajustements gardent leur mention « Nouveau » jusqu'à la fermeture.
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import VoletSaisie from '@/components/VoletSaisie'
import IdentifiantsEditor, { identifiantsPourApi, type IdentifiantsSaisie } from '@/components/strategie/IdentifiantsEditor'
import PlanActionEditor from '@/components/PlanActionEditor'
import { useTranslation } from '@/lib/i18n/context'
import { isApiErrorCode } from '@/lib/api-error'
import { isLienType } from '@/lib/plan-action'
import type { AjustementStatut } from '@/lib/plan-action-ajustement'
import { effectiveStatut, RISK_ACTION_STATUTS } from '@/lib/risk-action'
import { ORIGINE_DU_LIEN, type AjustementVue, type FicheReponse, type PlanVue } from './plan-unique'

const LIEN = 'inline-flex min-h-6 items-center gap-1 text-sm font-medium text-ebios-700 hover:underline disabled:opacity-50 pointer-coarse:min-h-11'
const CHAMP = 'input min-h-11 bg-white text-base font-normal text-gray-900'
const ETIQUETTE = 'flex flex-col gap-1 text-sm font-medium text-gray-700'

const estHttps = (v: string) => { try { return new URL(v).protocol === 'https:' } catch { return false } }
type Edition = { type: 'action' | 'ajout' | 'suivi' } | { type: 'refus'; id: string } | null

export default function FicheAction({ orgId, planId, onClose, onChange }: {
  orgId: string
  planId: string
  onClose: () => void
  /** La liste doit être relue (appelé à la fermeture si quelque chose a pu changer). */
  onChange: () => void
}) {
  const { t, locale } = useTranslation()
  const pa = t.plansActions, f = pa.fiche
  const base = `/api/organizations/${orgId}/plans-actions/${planId}`
  const [fiche, setFiche] = useState<FicheReponse | null>(null)
  const [echec, setEchec] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [edition, setEdition] = useState<Edition>(null)
  const [saisie, setSaisie] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const aRelire = useRef(false)
  const titreAjustements = useRef<HTMLHeadingElement>(null)
  const uid = useId()

  const charger = useCallback(async () => {
    const res = await fetch(base).catch(() => null)
    const d = res?.ok ? ((await res.json().catch(() => null)) as FicheReponse | null) : null
    if (d?.plan) { setFiche(d); setEchec(false) } else setEchec(true)
    return d
  }, [base])

  useEffect(() => {
    let annule = false
    void charger().then(d => {
      if (annule || !d?.estResponsable || !d.plan.ajustements.some(a => a.nouveau)) return
      aRelire.current = true
      void fetch(`${base}/vu`, { method: 'POST' }).catch(() => null)
    })
    return () => { annule = true }
  }, [charger, base])

  const fermer = () => { if (aRelire.current) onChange(); onClose() }
  const editer = (e: Edition) => { setEdition(e); setSaisie(false); setErreur(null) }

  async function ecrire(url: string, method: 'POST' | 'PATCH', corps: unknown, garderFocus = false): Promise<void> {
    setEnvoi(true); setErreur(null)
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }).catch(() => null)
    if (res?.ok) {
      aRelire.current = true
      await charger()
      editer(null)
      if (!garderFocus) titreAjustements.current?.focus()
    } else {
      const d = (await res?.json().catch(() => null)) as { error?: string } | null
      setErreur(isApiErrorCode(d?.error) ? t.apiErrors[d.error] : d?.error === 'identifiants_invalides' ? t.strategie.erreurs.identifiants_invalides : f.erreur)
    }
    setEnvoi(false)
  }
  const repondre = (id: string, statut: AjustementStatut, motifRefus?: string) => void ecrire(`${base}/ajustements/${id}`, 'PATCH', { statut, ...(motifRefus ? { motifRefus } : {}) })

  const date = (d: string) => new Date(d).toLocaleDateString(locale, { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' })
  const nom = (action: string, titre: string) => f.actionNom.replace('{action}', action).replace('{titre}', titre)

  if (!fiche) return (
    <VoletSaisie titre={pa.colTitre} modifie={false} onClose={fermer}>
      {echec ? <p role="alert" className="text-base text-red-700">{f.erreurChargement}</p> : <p role="status" className="text-base text-gray-600">{t.loading}</p>}
    </VoletSaisie>
  )

  const { plan, droits } = fiche
  const statut = effectiveStatut({ statut: plan.statut, echeance: plan.echeance ? new Date(plan.echeance) : null }, new Date())
  const suivis = plan.ajustements.filter(a => a.statut === 'RETENU' || a.statut === 'FAIT')
  const faits = suivis.filter(a => a.statut === 'FAIT').length

  return (
    <VoletSaisie titre={plan.titre} modifie={edition !== null && saisie} onClose={fermer}>
      <div className="space-y-8" onInput={() => setSaisie(true)}>
        {erreur && <p role="alert" className="text-sm text-red-700">{erreur}</p>}

        <section>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
            <Info nom={f.responsable}>{plan.porteur ?? pa.sansPorteur}</Info>
            <Info nom={pa.colEcheance}>{plan.echeance ? date(plan.echeance) : pa.sansEcheance}</Info>
            <Info nom={f.avancement}>
              {(pa.statuts as Record<string, string>)[statut] ?? statut}
              {suivis.length > 0 && <span className="block text-sm font-normal text-gray-600">{f.faits.replace('{faits}', String(faits)).replace('{total}', String(suivis.length))}</span>}
            </Info>
          </dl>
          {droits.avancer && !droits.modifier && (
            <div role="group" aria-labelledby={`${uid}-av`} className="mt-4">
              <p id={`${uid}-av`} className="mb-1.5 text-sm font-medium text-gray-700">{f.indiquerAvancement}</p>
              <div className="flex flex-wrap gap-2">
                {RISK_ACTION_STATUTS.map(s => (
                  <button key={s} type="button" aria-pressed={plan.statut === s}
                    onClick={() => { if (!envoi && plan.statut !== s) void ecrire(`${base}/avancement`, 'PATCH', { statut: s }, true) }}
                    className={`${plan.statut === s ? 'btn-primary' : 'btn-secondary'} min-h-11 text-sm`}>{pa.statuts[s]}</button>
                ))}
              </div>
            </div>
          )}
          {droits.modifier && (edition?.type === 'action'
            ? <PlanActionEditor orgId={orgId} action={plan} onCancel={() => editer(null)} onSaved={() => { aRelire.current = true; editer(null); void charger() }} />
            : <button type="button" onClick={() => editer({ type: 'action' })} className={`${LIEN} mt-2`}>{f.modifier}</button>)}
        </section>

        <section aria-labelledby={`${uid}-p`}>
          <Titre id={`${uid}-p`}>{f.pourquoi}</Titre>
          {plan.description && <p className="mb-2 whitespace-pre-line text-base text-gray-700 wrap-break-word">{plan.description}</p>}
          {plan.liens.length === 0 ? <p className="text-sm text-gray-600">{f.sansOrigine}</p> : (
            <ul className="space-y-1 text-base">
              {plan.liens.map(l => <li key={l.id} className="text-gray-900 wrap-break-word"><Origine type={l.type} label={l.label} href={l.href} /></li>)}
            </ul>
          )}
        </section>

        <section aria-labelledby={`${uid}-a`}>
          <Titre id={`${uid}-a`} refTitre={titreAjustements}>{f.ajustements}</Titre>
          {plan.ajustements.length === 0 ? <p className="text-sm text-gray-600">{f.sansAjustement}</p> : (
            <ul className="divide-y divide-gray-200 border-y border-gray-200">
              {plan.ajustements.map(a => (
                <li key={a.id} className="py-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 font-medium text-gray-900 wrap-break-word">{a.intitule}</p>
                    <p className="flex shrink-0 flex-wrap justify-end gap-1 text-sm">
                      {a.nouveau && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-blue-800">{f.nouveau}</span>}
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-gray-700">{f.statuts[a.statut] ?? a.statut}</span>
                    </p>
                  </div>
                  {a.motif && <p className="mt-0.5 whitespace-pre-line text-sm text-gray-700 wrap-break-word">{a.motif}</p>}
                  {a.lienType && <p className="mt-0.5 text-sm text-gray-900 wrap-break-word"><Origine type={a.lienType} label={a.lienLabel} href={a.lienHref} /></p>}
                  <p className="mt-0.5 text-sm text-gray-600 wrap-break-word">
                    {[a.demandeurNom && f.demandePar.replace('{nom}', a.demandeurNom), a.echeanceSouhaitee && f.souhaite.replace('{date}', date(a.echeanceSouhaitee))].filter(Boolean).join(' · ')}
                  </p>
                  {a.motifRefus && <p className="mt-0.5 text-sm text-gray-700 wrap-break-word">{f.motifRefus.replace('{motif}', a.motifRefus)}</p>}
                  {edition?.type === 'refus' && edition.id === a.id
                    ? <FormRefus envoi={envoi} onAnnuler={() => editer(null)} onRefus={m => repondre(a.id, 'REFUSE', m)} />
                    : <Reponses a={a} droits={droits} envoi={envoi} nom={nom} onStatut={s => repondre(a.id, s)} onRefuser={() => editer({ type: 'refus', id: a.id })} />}
                </li>
              ))}
            </ul>
          )}
          {droits.modifier && (edition?.type === 'ajout'
            ? <FormAjout envoi={envoi} onAnnuler={() => editer(null)} onAjout={corps => void ecrire(`${base}/ajustements`, 'POST', corps)} />
            : <button type="button" onClick={() => editer({ type: 'ajout' })} className={`${LIEN} mt-2`}>{f.ajouter}</button>)}
        </section>

        <section aria-labelledby={`${uid}-s`}>
          <Titre id={`${uid}-s`}>{f.suivi}</Titre>
          {edition?.type === 'suivi'
            ? <FormSuivi plan={plan} envoi={envoi} onAnnuler={() => editer(null)} onEnregistrer={corps => void ecrire(base, 'PATCH', corps)} />
            : <>
                <Suivi plan={plan} />
                {droits.modifier && <button type="button" aria-label={nom(f.modifier, f.suivi)} onClick={() => editer({ type: 'suivi' })} className={`${LIEN} mt-2`}>{f.modifier}</button>}
              </>}
        </section>
      </div>
    </VoletSaisie>
  )
}

function Titre({ id, refTitre, children }: { id: string; refTitre?: React.Ref<HTMLHeadingElement>; children: ReactNode }) {
  return <h3 id={id} ref={refTitre} tabIndex={-1} className="mb-2 text-base font-semibold text-gray-900">{children}</h3>
}

function Info({ nom, children }: { nom: string; children: ReactNode }) {
  return <div className="min-w-0"><dt className="text-sm text-gray-600">{nom}</dt><dd className="text-base font-medium text-gray-900 wrap-break-word">{children}</dd></div>
}

function Reponses({ a, droits, envoi, nom, onStatut, onRefuser }: {
  a: AjustementVue; droits: FicheReponse['droits']; envoi: boolean; nom: (action: string, titre: string) => string
  onStatut: (s: AjustementStatut) => void; onRefuser: () => void
}) {
  const { t } = useTranslation()
  const f = t.plansActions.fiche
  const bouton = (libelle: string, onClick: () => void) => <button type="button" disabled={envoi} aria-label={nom(libelle, a.intitule)} onClick={onClick} className={LIEN}>{libelle}</button>
  if (a.statut === 'PROPOSE' && droits.repondre) return <div className="mt-1 flex flex-wrap gap-x-5">{bouton(f.accepter, () => onStatut('RETENU'))}{bouton(f.refuser, onRefuser)}</div>
  if (a.statut === 'RETENU' && (droits.modifier || droits.repondre)) return <div className="mt-1">{bouton(f.marquerFait, () => onStatut('FAIT'))}</div>
  return null
}

function Boutons({ libelle, inactif, onAnnuler }: { libelle: string; inactif: boolean; onAnnuler: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap gap-2">
      <button type="submit" disabled={inactif} className="btn-primary min-h-11 text-sm">{libelle}</button>
      <button type="button" onClick={onAnnuler} className="btn-secondary min-h-11 text-sm">{t.plansActions.fiche.annuler}</button>
    </div>
  )
}
const soumettre = (agir: () => void) => (e: FormEvent) => { e.preventDefault(); agir() }

/** « Risque — Rançongiciel », avec un lien quand la personne peut ouvrir l'objet. */
function Origine({ type, label, href }: { type: string; label?: string | null; href?: string | null }) {
  const { t } = useTranslation()
  const origine = isLienType(type) ? t.plansActions.origines[ORIGINE_DU_LIEN[type]] : type
  const texte = label || origine
  return <>{label && <span className="text-gray-600">{origine} — </span>}{href ? <Link href={href} className="font-medium text-ebios-700 hover:underline">{texte}</Link> : texte}</>
}

function FormRefus({ envoi, onRefus, onAnnuler }: { envoi: boolean; onRefus: (motif: string) => void; onAnnuler: () => void }) {
  const { t } = useTranslation()
  const f = t.plansActions.fiche
  const [motif, setMotif] = useState('')
  return (
    <form className="mt-2 space-y-3" onSubmit={soumettre(() => onRefus(motif.trim()))}>
      <label className={ETIQUETTE}>{f.motif}<textarea autoFocus required rows={2} maxLength={2000} value={motif} onChange={e => setMotif(e.target.value)} className={CHAMP} /></label>
      <Boutons libelle={f.confirmerRefus} inactif={envoi || !motif.trim()} onAnnuler={onAnnuler} />
    </form>
  )
}

function FormAjout({ envoi, onAjout, onAnnuler }: { envoi: boolean; onAjout: (corps: { intitule: string; motif?: string; echeanceSouhaitee?: string }) => void; onAnnuler: () => void }) {
  const { t } = useTranslation()
  const f = t.plansActions.fiche
  const aideId = useId()
  const [intitule, setIntitule] = useState('')
  const [motif, setMotif] = useState('')
  const [echeance, setEcheance] = useState('')
  return (
    <form className="mt-3 space-y-3" onSubmit={soumettre(() => onAjout({ intitule: intitule.trim(), ...(motif.trim() ? { motif: motif.trim() } : {}), ...(echeance ? { echeanceSouhaitee: echeance } : {}) }))}>
      <label className={ETIQUETTE}>{f.intitule}<input autoFocus required maxLength={200} value={intitule} onChange={e => setIntitule(e.target.value)} aria-describedby={aideId} className={CHAMP} /></label>
      <p id={aideId} className="text-sm text-gray-600">{t.plansActions.proches.intituleVisible}</p>
      <label className={ETIQUETTE}>{f.raison}<textarea rows={2} maxLength={2000} value={motif} onChange={e => setMotif(e.target.value)} className={CHAMP} /></label>
      <label className={`${ETIQUETTE} sm:max-w-56`}>{f.dateSouhaitee}<input type="date" value={echeance} onChange={e => setEcheance(e.target.value)} className={CHAMP} /></label>
      <Boutons libelle={f.ajouterBouton} inactif={envoi || !intitule.trim()} onAnnuler={onAnnuler} />
    </form>
  )
}

function Suivi({ plan }: { plan: PlanVue }) {
  const { t } = useTranslation()
  const f = t.plansActions.fiche
  const ids = plan.identifiantsExternes ?? []
  const lien = plan.lienExterne && estHttps(plan.lienExterne) ? plan.lienExterne : null
  if (!plan.referenceInterne && ids.length === 0 && !lien) return <p className="text-sm text-gray-600">{f.sansSuivi}</p>
  return (
    <>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {plan.referenceInterne && <Info nom={t.strategie.ui.referenceInterne}>{plan.referenceInterne}</Info>}
        {ids.map(i => <Info key={i.systeme} nom={i.systeme}>{i.valeur}</Info>)}
      </dl>
      {lien && <a href={lien} target="_blank" rel="noopener noreferrer" className={`${LIEN} mt-2`}>{f.ouvrirLien}<ExternalLink size={14} aria-hidden="true" /></a>}
    </>
  )
}

type CorpsSuivi = ReturnType<typeof identifiantsPourApi> & { lienExterne: string | null }
function FormSuivi({ plan, envoi, onEnregistrer, onAnnuler }: { plan: PlanVue; envoi: boolean; onEnregistrer: (corps: CorpsSuivi) => void; onAnnuler: () => void }) {
  const { t } = useTranslation()
  const f = t.plansActions.fiche
  const [ids, setIds] = useState<IdentifiantsSaisie>({ referenceInterne: plan.referenceInterne ?? '', identifiantsExternes: plan.identifiantsExternes ?? [] })
  const [lien, setLien] = useState(plan.lienExterne ?? '')
  const aideId = useId()
  const lienValide = !lien.trim() || estHttps(lien.trim())
  return (
    <form className="space-y-3" onSubmit={soumettre(() => onEnregistrer({ ...identifiantsPourApi(ids), lienExterne: lien.trim() || null }))}>
      <IdentifiantsEditor value={ids} onChange={setIds} />
      <div>
        <label className={ETIQUETTE}>{f.lienExterne}<input type="url" maxLength={500} value={lien} onChange={e => setLien(e.target.value)} aria-invalid={!lienValide} aria-describedby={aideId} className={CHAMP} /></label>
        <p id={aideId} className={`mt-1 text-sm ${lienValide ? 'text-gray-600' : 'text-red-700'}`}>{f.lienAide}</p>
      </div>
      <Boutons libelle={f.enregistrer} inactif={envoi || !lienValide} onAnnuler={onAnnuler} />
    </form>
  )
}
