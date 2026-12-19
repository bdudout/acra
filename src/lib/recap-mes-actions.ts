// ─── Récapitulatif périodique « Mes actions » (lot G5b) — PUR ────────────────────────────────────────────────────────
// Spec : docs/specs/puits-donnees-golden-reporting.md §6.2-6.3. Un e-mail par personne, une section par organisation :
// actions dont elle est porteuse en retard ou à échéance dans l'horizon, puis demandes de validation qui lui reviennent ;
// plafond d'éléments listés + « et N autres » ; lien authentifié vers /actions?mine=1 (aucun jeton, aucune pièce jointe).
// Fréquence : entrée 'MES-ACTIONS' du catalogue (lib/rapport-catalogue, HEBDOMADAIRE par défaut, réglable par l'ADMIN).
// Réglages de l'organisation : option golden `recapActions` (lib/options-golden). Préférence de la personne :
// User.recapActionsActif. Libellés des e-mails dans les 5 langues (convention des e-mails hors session, lib/email-i18n).
import { effectiveStatut } from './risk-action'
import { prochaineEcheance, type FrequenceRapport } from './rapport-catalogue'
import { emailLayout, type EmailItem } from './email-html'
import { emailLocale, type BuiltEmail, type EmailLocale } from './email-i18n'
import { joursDeRetard, type ValidationAFaire } from './mes-actions'

/** Page de destination du lien de l'e-mail (la session de la personne fait foi : aucun jeton dans l'URL). */
export const LIEN_RECAP_MES_ACTIONS = '/actions?mine=1'
/** Code du rapport dans le catalogue (fréquence). */
export const CODE_RAPPORT_RECAP = 'MES-ACTIONS'

// Réglages de l'organisation (option golden `recapActions`) : définis dans lib/options-golden, réexportés ici.
export { RECAP_ACTIONS_DEFAUT, BORNES_RECAP, lireRecapActions, type RecapActionsOptions } from './options-golden'

// ─── Échéance d'envoi ───
const PERIODIQUES: FrequenceRapport[] = ['HEBDOMADAIRE', 'MENSUEL', 'TRIMESTRIEL', 'ANNUEL']
/** Tolérance sur l'heure du passage quotidien (un passage plus tôt de quelques minutes ne décale pas d'un jour). */
const TOLERANCE_MS = 6 * 3_600_000

/** Vrai si un récapitulatif est dû : fréquence périodique et prochaine échéance atteinte ; jamais sinon. */
export function recapEstDu(frequence: FrequenceRapport | null | undefined, dernierEnvoi: Date | null, maintenant: Date): boolean {
  if (!frequence || !PERIODIQUES.includes(frequence)) return false
  const ech = prochaineEcheance(frequence, dernierEnvoi, maintenant)
  return !!ech && ech.getTime() - TOLERANCE_MS <= maintenant.getTime()
}

/** Fréquence d'envoi d'une personne membre de plusieurs organisations : la plus rapprochée des fréquences périodiques. */
export function frequenceRecap(frequences: (FrequenceRapport | null | undefined)[]): FrequenceRapport | null {
  return PERIODIQUES.find(f => frequences.includes(f)) ?? null
}

// ─── Sélection ───
export interface ActionRecapable { titre: string; echeance: Date | null; statut: string; lien: string | null }
export interface LigneActionRecap { titre: string; echeance: Date; joursRetard: number; lien: string | null }
export interface ContenuRecap {
  actions: LigneActionRecap[]
  validations: { libelle: string; type: string }[]
  /** Actions en retard retenues (avant plafond). */
  enRetard: number
  /** Éléments retenus (avant plafond) et éléments non listés. */
  total: number
  autres: number
}

/**
 * Actions non faites en retard ou à échéance dans `horizonJours`, triées retard d'abord (le plus ancien en tête) puis par
 * échéance ; puis demandes de validation. `plafond` éléments listés au plus. null s'il n'y a rien à dire.
 */
export function contenuRecap(items: ActionRecapable[], validations: ValidationAFaire[], plafond: number, horizonJours: number, maintenant: Date): ContenuRecap | null {
  const limite = maintenant.getTime() + horizonJours * 86_400_000
  const retenues = items
    .filter(i => i.echeance && effectiveStatut(i, maintenant) !== 'FAIT' && new Date(i.echeance).getTime() <= limite)
    .map(i => ({ titre: i.titre, echeance: new Date(i.echeance!), joursRetard: joursDeRetard({ echeance: new Date(i.echeance!), statut: i.statut }, maintenant), lien: i.lien }))
    .sort((a, b) => a.echeance.getTime() - b.echeance.getTime())
  const total = retenues.length + validations.length
  if (!total) return null
  const n = Math.max(0, plafond)
  const actions = retenues.slice(0, n)
  const vals = validations.slice(0, Math.max(0, n - actions.length)).map(v => ({ libelle: v.libelle, type: v.type }))
  return { actions, validations: vals, enRetard: retenues.filter(a => a.joursRetard > 0).length, total, autres: total - actions.length - vals.length }
}

// ─── Rendu ───
interface Libelles {
  subject: (n: number) => string; heading: string; intro: string; action: string
  actionsTitre: string; validationsTitre: string; retard: (n: number, d: string) => string; echeance: (d: string) => string
  validation: string; autres: (n: number) => string; desinscription: string
}
const LIBELLES: Record<EmailLocale, Libelles> = {
  fr: {
    subject: n => `[ACRA] Mes actions : ${n} élément(s) à suivre`, heading: 'Mes actions', intro: 'Actions dont vous êtes porteur, en retard ou à échéance proche, et validations qui vous attendent.',
    action: 'Ouvrir mes actions', actionsTitre: 'Actions', validationsTitre: 'Validations à faire',
    retard: (n, d) => `${n} j de retard (échéance le ${d})`, echeance: d => `échéance le ${d}`, validation: 'À valider',
    autres: n => `… et ${n} autres`, desinscription: 'Vous pouvez désactiver ce récapitulatif depuis votre profil.',
  },
  en: {
    subject: n => `[ACRA] My actions: ${n} item(s) to follow up`, heading: 'My actions', intro: 'Actions you own that are overdue or due soon, and approvals awaiting you.',
    action: 'Open my actions', actionsTitre: 'Actions', validationsTitre: 'Approvals to do',
    retard: (n, d) => `${n} day(s) overdue (due ${d})`, echeance: d => `due ${d}`, validation: 'To approve',
    autres: n => `… and ${n} more`, desinscription: 'You can turn off this summary from your profile.',
  },
  de: {
    subject: n => `[ACRA] Meine Maßnahmen: ${n} Punkt(e) zu verfolgen`, heading: 'Meine Maßnahmen', intro: 'Maßnahmen in Ihrer Verantwortung, die überfällig oder bald fällig sind, und Freigaben, die auf Sie warten.',
    action: 'Meine Maßnahmen öffnen', actionsTitre: 'Maßnahmen', validationsTitre: 'Ausstehende Freigaben',
    retard: (n, d) => `${n} Tag(e) überfällig (fällig am ${d})`, echeance: d => `fällig am ${d}`, validation: 'Freizugeben',
    autres: n => `… und ${n} weitere`, desinscription: 'Sie können diese Zusammenfassung in Ihrem Profil deaktivieren.',
  },
  es: {
    subject: n => `[ACRA] Mis acciones: ${n} elemento(s) a seguir`, heading: 'Mis acciones', intro: 'Acciones de las que es responsable, vencidas o próximas a vencer, y validaciones pendientes.',
    action: 'Abrir mis acciones', actionsTitre: 'Acciones', validationsTitre: 'Validaciones pendientes',
    retard: (n, d) => `${n} día(s) de retraso (vencimiento el ${d})`, echeance: d => `vence el ${d}`, validation: 'Por validar',
    autres: n => `… y ${n} más`, desinscription: 'Puede desactivar este resumen desde su perfil.',
  },
  it: {
    subject: n => `[ACRA] Le mie azioni: ${n} elemento/i da seguire`, heading: 'Le mie azioni', intro: 'Azioni di cui è responsabile, scadute o in scadenza, e validazioni in attesa.',
    action: 'Apri le mie azioni', actionsTitre: 'Azioni', validationsTitre: 'Validazioni da fare',
    retard: (n, d) => `${n} giorno/i di ritardo (scadenza il ${d})`, echeance: d => `scadenza il ${d}`, validation: 'Da validare',
    autres: n => `… e altri ${n}`, desinscription: 'Può disattivare questo riepilogo dal suo profilo.',
  },
}

export interface RecapEmailParams { sections: { organisation: string; contenu: ContenuRecap }[]; url: string | null }

/** E-mail du récapitulatif dans la langue de la personne (repli fr). Données métier échappées par le gabarit HTML. */
export function recapEmail(locale: string | null | undefined, p: RecapEmailParams): BuiltEmail {
  const loc = emailLocale(locale)
  const L = LIBELLES[loc]
  const date = new Intl.DateTimeFormat(loc, { dateStyle: 'medium', timeZone: 'UTC' })
  const lignes = (c: ContenuRecap): EmailItem[] => [
    ...c.actions.map(a => ({ label: a.titre, detail: a.joursRetard > 0 ? L.retard(a.joursRetard, date.format(a.echeance)) : L.echeance(date.format(a.echeance)), tone: a.joursRetard > 0 ? 'danger' as const : 'warning' as const })),
    ...c.validations.map(v => ({ label: `${L.validation} — ${v.libelle}`, tone: 'neutral' as const })),
    ...(c.autres > 0 ? [{ label: L.autres(c.autres) }] : []),
  ]
  const total = p.sections.reduce((s, x) => s + x.contenu.total, 0)
  const text = [
    L.heading, '', L.intro,
    ...p.sections.flatMap(s => ['', `■ ${s.organisation}`, ...lignes(s.contenu).map(l => `  • ${l.label}${l.detail ? ` : ${l.detail}` : ''}`)]),
    ...(p.url ? ['', `${L.action} : ${p.url}`] : []),
    '', L.desinscription,
  ].join('\n') + '\n'
  const html = emailLayout({
    heading: L.heading, paragraphs: [L.intro],
    sections: p.sections.map(s => ({ heading: s.organisation, items: lignes(s.contenu) })),
    tone: p.sections.some(s => s.contenu.enRetard > 0) ? 'danger' : 'neutral',
    ...(p.url ? { action: { label: L.action, url: p.url } } : {}),
    footer: `ACRA — ${L.desinscription}`,
  })
  return { subject: L.subject(total), text, html }
}
