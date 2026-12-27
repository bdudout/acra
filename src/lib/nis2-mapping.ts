/**
 * nis2-mapping.ts — Couverture des 10 mesures NIS2 (Art. 21 §2 a→j) par un
 * référentiel de mesures.
 *
 * NIS2 (directive (UE) 2022/2555) impose 10 mesures minimales de
 * gestion des risques. Pour ReCyF, la correspondance est celle publiée par l'ANSSI (`RECYF_NIS2`). Pour les autres
 * référentiels, ACRA rapproche les contrôles de ces mesures par mots-clés : résultat INDICATIF.
 * → affiche aux EEI/OSE quelles mesures Art. 21 sont couvertes. 100 % local.
 *
 * Module pur → testé unitairement (nis2-mapping.test.ts).
 */
import { getFrameworkControles } from '@/lib/frameworks-data'

/** Langues des libellés officiels (versions linguistiques publiées au JOUE). */
export type Nis2Langue = 'fr' | 'en' | 'de' | 'es' | 'it'

/** Mesure de gestion des risques NIS2 (Art. 21 §2, a→j) et son libellé officiel. */
export interface Nis2Measure {
  /** Lettre de l'Art. 21 §2 (a → j). */
  id: string
  /** Libellé officiel français (= labels.fr), conservé pour les appelants existants. */
  label: string
  /** Texte officiel du point, par langue — directive (UE) 2022/2555, art. 21, § 2. */
  labels: Record<Nis2Langue, string>
  /** Mots-clés (minuscules, sans accents) servant au recouvrement. */
  keywords: string[]
}

const officiel = (labels: Record<Nis2Langue, string>) => ({ label: labels.fr, labels })

// Libellés = texte officiel de la directive (UE) 2022/2555 (NIS 2), art. 21, § 2, points a) à j),
// repris mot pour mot (sans le point-virgule final) dans chaque version linguistique publiée au
// JOUE L 333 du 27.12.2022 — source : EUR-Lex, CELEX 32022L2555
// (publications.europa.eu/resource/celex/32022L2555, Accept-Language fra/eng/deu/spa/ita).
// Ne jamais les reformuler ni les traduire : seuls les mots-clés (heuristique) sont propres à ACRA.
export const NIS2_ART21_MEASURES: Nis2Measure[] = [
  { id: 'a', ...officiel({ fr: "les politiques relatives à l’analyse des risques et à la sécurité des systèmes d’information", en: "policies on risk analysis and information system security", de: "Konzepte in Bezug auf die Risikoanalyse und Sicherheit für Informationssysteme", es: "las políticas de seguridad de los sistemas de información y análisis de riesgos", it: "politiche di analisi dei rischi e di sicurezza dei sistemi informatici" }), keywords: ['risque', 'politique de securite', 'gouvernance', 'cadre de gestion', 'analyse de risque'] },
  { id: 'b', ...officiel({ fr: "la gestion des incidents", en: "incident handling", de: "Bewältigung von Sicherheitsvorfällen", es: "la gestión de incidentes", it: "gestione degli incidenti" }), keywords: ['incident', 'detection', 'notification', 'reponse aux incident', 'journalisation'] },
  { id: 'c', ...officiel({ fr: "la continuité des activités, par exemple la gestion des sauvegardes et la reprise des activités, et la gestion des crises", en: "business continuity, such as backup management and disaster recovery, and crisis management", de: "Aufrechterhaltung des Betriebs, wie Backup-Management und Wiederherstellung nach einem Notfall, und Krisenmanagement", es: "la continuidad de las actividades, como la gestión de copias de seguridad y la recuperación en caso de catástrofe, y la gestión de crisis", it: "continuità operativa, come la gestione del backup e il ripristino in caso di disastro, e gestione delle crisi" }), keywords: ['continuite', 'sauvegarde', 'reprise', 'restauration', 'crise', 'rto', 'rpo', 'pca', 'pra'] },
  { id: 'd', ...officiel({ fr: "la sécurité de la chaîne d’approvisionnement, y compris les aspects liés à la sécurité concernant les relations entre chaque entité et ses fournisseurs ou prestataires de services directs", en: "supply chain security, including security-related aspects concerning the relationships between each entity and its direct suppliers or service providers", de: "Sicherheit der Lieferkette einschließlich sicherheitsbezogener Aspekte der Beziehungen zwischen den einzelnen Einrichtungen und ihren unmittelbaren Anbietern oder Diensteanbietern", es: "la seguridad de la cadena de suministro, incluidos los aspectos de seguridad relativos a las relaciones entre cada entidad y sus proveedores o prestadores de servicios directos", it: "sicurezza della catena di approvvigionamento, compresi aspetti relativi alla sicurezza riguardanti i rapporti tra ciascun soggetto e i suoi diretti fornitori o fornitori di servizi" }), keywords: ['chaine d', 'fournisseur', 'prestataire', 'sous-traitant', 'supply chain', 'tiers', 'approvisionnement'] },
  { id: 'e', ...officiel({ fr: "la sécurité de l’acquisition, du développement et de la maintenance des réseaux et des systèmes d’information, y compris le traitement et la divulgation des vulnérabilités", en: "security in network and information systems acquisition, development and maintenance, including vulnerability handling and disclosure", de: "Sicherheitsmaßnahmen bei Erwerb, Entwicklung und Wartung von Netz- und Informationssystemen, einschließlich Management und Offenlegung von Schwachstellen", es: "la seguridad en la adquisición, el desarrollo y el mantenimiento de sistemas de redes y de información, incluida la gestión y divulgación de las vulnerabilidades", it: "sicurezza dell'acquisizione, dello sviluppo e della manutenzione dei sistemi informatici e di rete, compresa la gestione e la divulgazione delle vulnerabilità" }), keywords: ['developpement', 'acquisition', 'maintenance', 'vulnerabilite', 'changement', 'correctif', 'patch'] },
  { id: 'f', ...officiel({ fr: "des politiques et des procédures pour évaluer l’efficacité des mesures de gestion des risques en matière de cybersécurité", en: "policies and procedures to assess the effectiveness of cybersecurity risk-management measures", de: "Konzepte und Verfahren zur Bewertung der Wirksamkeit von Risikomanagementmaßnahmen im Bereich der Cybersicherheit", es: "las políticas y los procedimientos para evaluar la eficacia de las medidas para la gestión de riesgos de ciberseguridad", it: "strategie e procedure per valutare l'efficacia delle misure di gestione dei rischi di cibersicurezza" }), keywords: ['efficacite', 'audit', 'evaluation', 'supervision', 'revue', 'controle', 'indicateur'] },
  { id: 'g', ...officiel({ fr: "les pratiques de base en matière de cyberhygiène et la formation à la cybersécurité", en: "basic cyber hygiene practices and cybersecurity training", de: "grundlegende Verfahren im Bereich der Cyberhygiene und Schulungen im Bereich der Cybersicherheit", es: "las prácticas básicas de ciberhigiene y formación en ciberseguridad", it: "pratiche di igiene informatica di base e formazione in materia di cibersicurezza" }), keywords: ['hygiene', 'sensibilisation', 'formation'] },
  { id: 'h', ...officiel({ fr: "des politiques et des procédures relatives à l’utilisation de la cryptographie et, le cas échéant, du chiffrement", en: "policies and procedures regarding the use of cryptography and, where appropriate, encryption", de: "Konzepte und Verfahren für den Einsatz von Kryptografie und gegebenenfalls Verschlüsselung", es: "las políticas y procedimientos relativos a la utilización de criptografía y, en su caso, de cifrado", it: "politiche e procedure relative all'uso della crittografia e, se del caso, della cifratura" }), keywords: ['chiffrement', 'cryptographie', 'crypto'] },
  { id: 'i', ...officiel({ fr: "la sécurité des ressources humaines, des politiques de contrôle d’accès et la gestion des actifs", en: "human resources security, access control policies and asset management", de: "Sicherheit des Personals, Konzepte für die Zugriffskontrolle und Management von Anlagen", es: "la seguridad de los recursos humanos, las políticas de control de acceso y la gestión de activos", it: "sicurezza delle risorse umane, strategie di controllo dell'accesso e gestione degli attivi" }), keywords: ['acces', 'habilitation', 'actif', 'inventaire', 'ressources humaines', 'privilege', 'identite'] },
  { id: 'j', ...officiel({ fr: "l’utilisation de solutions d’authentification à plusieurs facteurs ou d’authentification continue, de communications vocales, vidéo et textuelles sécurisées et de systèmes sécurisés de communication d’urgence au sein de l’entité, selon les besoins", en: "the use of multi-factor authentication or continuous authentication solutions, secured voice, video and text communications and secured emergency communication systems within the entity, where appropriate", de: "Verwendung von Lösungen zur Multi-Faktor-Authentifizierung oder kontinuierlichen Authentifizierung, gesicherte Sprach-, Video- und Textkommunikation sowie gegebenenfalls gesicherte Notfallkommunikationssysteme innerhalb der Einrichtung", es: "el uso de soluciones de autenticación multifactorial o de autenticación continua, comunicaciones de voz, vídeo y texto seguras y sistemas seguros de comunicaciones de emergencia en la entidad, cuando proceda", it: "uso di soluzioni di autenticazione a più fattori o di autenticazione continua, di comunicazioni vocali, video e testuali protette e di sistemi di comunicazione di emergenza protetti da parte del soggetto al proprio interno, se del caso" }), keywords: ['multifacteur', 'mfa', 'authentification forte', 'communication securisee', 'authentification a deux'] },
]

/**
 * Correspondance OFFICIELLE objectif ReCyF → mesures NIS 2 : ANSSI, ReCyF v2.5 du 17/03/2026 (version de travail),
 * « Correspondances mesures nationales – mesures NIS 2 ». Lettre = art. 21, § 2, point ; « 20 » = art. 20 ;
 * « 21.2 » = art. 21, § 2, phrase introductive. Ne pas compléter par interprétation.
 * Divergence dans le même document : le tableau inverse « Correspondance mesures NIS 2 – mesures nationales » rattache le
 * point e à l'objectif 17 et omet l'objectif 18, alors que le tableau repris ici donne 17 → f et 18 → e. À revoir à la
 * version définitive.
 */
export const RECYF_NIS2: Record<string, readonly string[]> = {
  'RECYF-OS1': ['i'], 'RECYF-OS2': ['20', 'a', 'f', 'h', 'i'], 'RECYF-OS3': ['d', 'i'], 'RECYF-OS4': ['g'],
  'RECYF-OS5': ['e', 'i'], 'RECYF-OS6': ['21.2'], 'RECYF-OS7': ['e', 'h'], 'RECYF-OS8': ['e', 'h', 'j'],
  'RECYF-OS9': ['e'], 'RECYF-OS10': ['e', 'i', 'j'], 'RECYF-OS11': ['e', 'i'], 'RECYF-OS12': ['b'],
  'RECYF-OS13': ['c'], 'RECYF-OS14': ['c', 'j'], 'RECYF-OS15': ['b', 'c', 'g'], 'RECYF-OS16': ['a'],
  'RECYF-OS17': ['f'], 'RECYF-OS18': ['e'], 'RECYF-OS19': ['e'], 'RECYF-OS20': ['b'],
}

function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/** Couverture d'une mesure NIS2 par les contrôles/référentiels de l'organisation. */
export interface Nis2Coverage {
  id: string
  /** Texte officiel français du point (art. 21, § 2). */
  label: string
  /** Texte officiel du point par langue (pour un affichage localisé). */
  labels: Record<Nis2Langue, string>
  covered: boolean
  /** Références des contrôles du référentiel qui couvrent la mesure. */
  controls: string[]
}

/**
 * Couverture des 10 mesures NIS2 Art. 21 par les contrôles d'un référentiel.
 * Une mesure est « couverte » dès qu'au moins un contrôle correspond.
 */
export function nis2CoverageForFramework(frameworkId: string): Nis2Coverage[] {
  const controles = getFrameworkControles(frameworkId)
  return NIS2_ART21_MEASURES.map(m => {
    const matched = controles.filter(c => {
      if (frameworkId === 'RECYF') return !!RECYF_NIS2[c.ref]?.includes(m.id)
      const hay = normalize(`${c.nom ?? ''} ${c.description ?? ''}`)
      return m.keywords.some(k => hay.includes(k))
    })
    return { id: m.id, label: m.label, labels: m.labels, covered: matched.length > 0, controls: matched.map(c => c.ref) }
  })
}

/** Nombre de mesures NIS2 Art. 21 couvertes (0..10) par un référentiel. */
export function nis2CoveredCount(frameworkId: string): number {
  return nis2CoverageForFramework(frameworkId).filter(m => m.covered).length
}

/** Libellé officiel d'une mesure dans la langue de l'interface (repli sur le français). */
export function nis2LabelFor(m: { label: string; labels: Record<Nis2Langue, string> }, locale: string): string {
  return m.labels[locale as Nis2Langue] ?? m.label
}
