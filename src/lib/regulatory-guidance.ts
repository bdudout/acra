/**
 * regulatory-guidance.ts — Obligations réglementaires différenciées selon le
 * statut de l'entité (issue #68).
 *
 * Le statut réglementaire (cf. lib/qualification.ts → Analyse.qualification) ne
 * doit pas rester décoratif : un OIV, une entité NIS2 (EEI) ou un OSE ont des
 * obligations concrètes (soumission à l'ANSSI, notification d'incident, exercice
 * de crise…). Cette fonction renvoie la liste des identifiants d'obligations à
 * afficher (libellés via i18n `workshop.a5.reg.<id>`). Module pur → testé.
 */
// Secteurs régulés (NIS2 haute criticité + régulations sectorielles FR) pour
// lesquels les modules Conformité/Qualification sont quasi-obligatoires.
const REGULATED_SECTOR_KEYWORDS = [
  'banque', 'finance', 'bancaire', 'assur', 'fintech', 'financ',
  'santé', 'sante', 'médico', 'medico', 'hospital', 'soin', 'health',
  'défense', 'defense', 'militaire', 'defence',
  'énergie', 'energie', 'utilities', 'energy', 'nucléaire', 'nucleaire',
  'eau', 'assainissement', 'water',
  'administration', 'public', 'collectivit', 'état', 'etat', 'government',
  'télécom', 'telecom', 'communication',
  'transport', 'logistique', 'logistics', 'aérien', 'aerien', 'ferroviaire',
  // Enseignement supérieur et recherche (ESR) — NIS2 Annexe II (recherche) — issue #101
  'recherche', 'research', 'université', 'universite', 'enseignement', 'esr',
]

/**
 * Faut-il suggérer d'activer les modules Conformité/Qualification (issue #73) ?
 * Vrai si un statut réglementaire est renseigné, ou si le secteur est régulé
 * (NIS2 haute criticité / régulations sectorielles). Pur, testé.
 */
export function suggestsComplianceModule(secteur?: string | null, statut?: string | null): boolean {
  if (statut && statut !== 'aucun') return true
  const s = (secteur ?? '').toLowerCase()
  if (!s) return false
  return REGULATED_SECTOR_KEYWORDS.some(k => s.includes(k))
}

/**
 * Notes d'usage du rapport (issues #70/#74) : opportunités réglementaires que le
 * rapport EBIOS RM peut couvrir. `doraArt8` si DORA est retenu (documentation du
 * risque ICT, art. 8 DORA) ; `homologationSSI` pour le secteur public (rapport
 * d'analyse de risques du dossier d'homologation SSI) ; `homologationII901` pour la
 * défense privée (BITD) opérant un SI Diffusion Restreinte — le rapport peut
 * constituer la pièce d'analyse de risques du dossier d'homologation II 901
 * (déclenché seulement si une valeur métier est classifiée IGI-1300 ≠ NP). Pur, testé.
 */
export function reportUsageNotes(frameworks?: string[] | null, secteur?: string | null, hasClassifiedVm?: boolean, sousSecteur?: string | null): string[] {
  const notes: string[] = []
  if ((frameworks ?? []).includes('DORA')) notes.push('doraArt8')
  if (/administration|public|collectivit|état|etat|government|établissement public/i.test(secteur ?? '')) notes.push('homologationSSI')
  // Défense privée (BITD) opérant un SI DR → homologation II 901 (issue #103)
  if (hasClassifiedVm && /défense|defense|militaire|defence|armement|bitd|dga/i.test(secteur ?? '')) notes.push('homologationII901')
  // Assurance : le rapport alimente l'évaluation ORSA (Solvabilité II art. 45) (issue #96).
  // « Assurance » est un SOUS-secteur (id `banque-assurance`) sous le secteur top-level
  // « Banque / Finance » → tester secteur ET sousSecteur, sinon la note n'atteint jamais
  // l'assureur en prod (`analyse.secteur` = 'Banque / Finance') (issue #128).
  if (/assur|mutuelle|insurance|réassur|reassur/i.test(`${secteur ?? ''} ${sousSecteur ?? ''}`)) notes.push('orsaSolva2')
  return notes
}

// NIS2 — directive (UE) 2022/2555 (CELEX 32022L2555) : annexe I « Secteurs hautement critiques » (→ entité
// essentielle) et annexe II « Autres secteurs critiques » (→ entité importante), intitulés de la version française
// officielle. La défense/sécurité nationale est EXCLUE du champ NIS2. Matching par mots-clés (secteur stocké localisé).
// Transports (annexe I, secteur 2) : aérien, ferroviaire, par eau et, pour la route, les seules autorités routières et
// exploitants de systèmes de transport intelligents — le fret routier pur n'est pas visé ; les services postaux et
// d'expédition relèvent de l'annexe II (secteur 1). « logistique » seul ne suffit donc pas à déduire « essentielle ».
// L'assurance ne figure dans aucune des deux annexes : aucun statut déduit, l'interface renvoie vers DORA.
const NIS2_ESSENTIELLE_KW = [
  'administration', 'public', 'collectivit', 'état', 'etat', 'government',
  'banque', 'bancaire', 'finance', 'financ', 'fintech',
  'énergie', 'energie', 'utilities', 'energy', 'assainissement', 'water', // « eau » : mot entier, cf. EAU_RE
  'santé', 'sante', 'médico', 'medico', 'hospital', 'health',
  'spatial', 'raumfahrt', 'espacial', 'spaziale', // annexe I, 11. Espace
  'télécom', 'telecom', 'communication',
  'transport',
  'informatique', 'numérique', 'numerique', 'digital', 'cloud', 'saas',
]
const NIS2_IMPORTANTE_KW = [
  'industrie', 'manufactur', 'usine', 'industry',
  'agro', 'agricol', 'aliment', 'food',
  'e-commerce', 'ecommerce', 'marketplace',
  'recherche', 'research', 'université', 'universite', 'enseignement', 'esr',
  // Annexe II, 1. Services postaux et d'expédition — intitulés officiels fr/en/de/es/it (« postaux », « Kurier »…).
  'poste', 'postal', 'postaux', 'postales', 'postali', 'kurier', 'courier', 'mensajer', 'corriere', 'déchet', 'dechet', 'waste', 'chimie', 'chemical',
]
// Types d'entités classés « importante » alors qu'un mot du libellé évoque l'annexe I (« communes », « électronique »…) :
// communautés de communes (loi n° 2026-1234, art. 11, 4°), facturation électronique (art. 9, II, 7°), services numériques
// de l'annexe II, 6 (places de marché, moteurs de recherche, réseaux sociaux).
const NIS2_IMPORTANTE_PRIORITAIRE_RE = /communaut[ée]s? de communes|facturation [ée]lectronique|places? de march[ée]|moteurs? de recherche|r[ée]seaux? socia/
/** « eau » en mot entier : « bureau » ou « réseau » ne sont pas des secteurs de l'eau. */
const EAU_RE = /(^|[^a-zà-ÿ])eaux?(?![a-zà-ÿ])/
// Secteurs explicitement HORS NIS2 (priment sur le matching par mots-clés).
const NIS2_EXCLUS_KW = ['défense', 'defense', 'militaire', 'defence', 'sécurité nationale', 'securite nationale', 'publicité', 'publicite']

/**
 * Statut NIS2 probable de l'entité selon son secteur (issues #85/#92) :
 * 'essentielle' (Annexe I), 'importante' (Annexe II) ou null (hors NIS2).
 * Pur, testé. Indicatif : le statut dépend aussi de la taille (en France : loi n° 2026-1234, art. 10 à 12 ; seuils affichés
 * à côté de la suggestion, `workshop.a1.nis2Seuils`), à confirmer par l'utilisateur.
 */
export function nis2Classification(secteur?: string | null, sousSecteurs?: readonly string[] | null): 'essentielle' | 'importante' | null {
  const s = (secteur ?? '').toLowerCase()
  // Sous-secteurs (pack postal, lot L1) : plus précis que le secteur.
  const ids = (sousSecteurs ?? []).map(x => x.toLowerCase())
  if (ids.some(x => x.startsWith('postal-'))) return 'importante' // annexe II, 1. Services postaux et d'expédition
  if (ids.includes('numerique-confiance')) return 'importante' // loi, art. 11, 3° ; essentielle seulement si qualifié (art. 10, 4°) : à confirmer par l'utilisateur
  if (ids.some(x => ['transport-ferroviaire', 'transport-aerien', 'transport-maritime'].includes(x))) return 'essentielle' // annexe I, 2. Transports
  const finance = ids.filter(x => x.startsWith('banque-'))
  if (finance.length > 0 && finance.every(x => x === 'banque-assurance')) return null // assurance seule : hors annexes, DORA
  if (ids.includes('transport-logistique')) return null // fret : à confirmer par l'utilisateur (route : autorités et STI seulement)
  if (!s) return null
  if (NIS2_EXCLUS_KW.some(k => s.includes(k))) return null
  if (NIS2_IMPORTANTE_PRIORITAIRE_RE.test(s)) return 'importante'
  if (EAU_RE.test(s) || NIS2_ESSENTIELLE_KW.some(k => s.includes(k))) return 'essentielle'
  if (NIS2_IMPORTANTE_KW.some(k => s.includes(k))) return 'importante'
  return null
}

/** DORA prime sur NIS2 (lex specialis) pour les entités financières (issue #84). */
export function doraPrevailsOverNis2(secteur?: string | null): boolean {
  const s = (secteur ?? '').toLowerCase()
  return ['banque', 'bancaire', 'finance', 'financ', 'assur', 'fintech'].some(k => s.includes(k))
}

/**
 * Couple de clés [enregistrement, notification d'incident] pour une entité NIS 2.
 * En France, l'ANSSI est destinataire pour TOUS les secteurs, services postaux compris (loi n° 2026-1234 du 23/12/2026,
 * art. 14 et 19). Seule exception : la finance, où DORA s'applique d'abord (art. 15 ; ACPR ou AMF).
 */
export function eeiAuthorityKeys(secteur?: string | null): [string, string] {
  if (/banqu|financ|bancaire|assurance(?! maladie)|assureur|fintech|mutuelle|bourse/i.test(secteur ?? '')) return ['eeiRegisterFinance', 'eeiIncidentFinance']
  return ['eeiRegister', 'eeiIncident']
}

/**
 * Obligations NIS 2 (entité essentielle ou importante). Une entité financière suit DORA à la place des articles 16
 * (direction), 17 (référentiel) et 19 (incidents) de la loi : ces rappels ne lui sont donc pas affichés.
 */
function obligationsNis2(secteur?: string | null): string[] {
  const cles = eeiAuthorityKeys(secteur)
  if (cles[0] === 'eeiRegisterFinance') return cles
  // Santé : déclaration au CERT Santé (décret n° 2022-715 du 27/04/2022), distincte de la notification à l'ANSSI.
  const sante = /sant[ée]|m[ée]dico|hospital|health|gesundheit|sanidad|salud|sanit/i.test(secteur ?? '') ? ['santeCertSante'] : []
  return [...cles, ...sante, 'nis2Direction', 'nis2Referentiel', 'nis2Sanctions']
}

/** Liste les obligations réglementaires applicables selon le statut (OIV/OSE…) et le secteur de l'organisation. */
export function regulatoryObligations(statut?: string | null, secteur?: string | null): string[] {
  switch (statut) {
    case 'OIV':
      // LPM / arrêtés SIIV : homologation soumise à l'ANSSI, guide PA sectoriel,
      // exercice de crise annuel. Un OIV est aussi entité essentielle, pour ses services essentiels (art. 10, 8° ; issue #98) :
      // enregistrement et notification d'incident s'ajoutent (art. 14 et 19 ; DORA d'abord pour la finance).
      return ['oivAnssiSubmit', 'oivSectorGuide', 'oivCrisisExercise', 'oivNis2Cumul', ...eeiAuthorityKeys(secteur)]
    case 'EEI':
      return obligationsNis2(secteur)
    case 'OSE':
      // Statut abrogé (art. 43, IV) : les OSE déjà désignés sont entités essentielles (art. 10, 9°).
      return ['oseEntiteEssentielle', ...obligationsNis2(secteur)]
    default:
      return []
  }
}
