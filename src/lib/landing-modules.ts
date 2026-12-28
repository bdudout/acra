/**
 * landing-modules.ts — catalogue des modules présentés sur la page d'accueil publique.
 *
 * Module pur, importé côté client : il ne charge pas `org-config` (lourd). Le test
 * `landing-modules.test.ts` vérifie que `aActiver` correspond à `DEFAULT_ORG_CONFIG`.
 * Textes : i18n `landing.modules.items[id]`. Audit interne, contrôle permanent, campagnes RCSA et
 * questionnaires existent dans le produit mais ne sont pas présentés ici (décision du propriétaire).
 */
import type { OrgConfigResolved } from '@/lib/org-config'
import type { RiskMethod } from '@/lib/methodes'

export const LANDING_GROUPES = ['evaluer', 'traiter', 'conformite'] as const
export type LandingGroupe = (typeof LANDING_GROUPES)[number]

export type LandingModuleId =
  | 'analyses' | 'projets' | 'tiers' | 'registre' | 'maturite' | 'appetence'
  | 'plans' | 'strategie' | 'incidents' | 'derogations' | 'kri' | 'rapports'
  | 'conformite' | 'referentiels' | 'rgpd' | 'homologations' | 'dora' | 'registreIa'

export interface LandingModule {
  id: LandingModuleId
  groupe: LandingGroupe
  /** Drapeau d'organisation qui active le module ; absent = toujours disponible. */
  config?: keyof OrgConfigResolved
  /** Inactif par défaut : l'administrateur doit l'activer. */
  aActiver: boolean
}

export const LANDING_MODULES: readonly LandingModule[] = [
  { id: 'analyses',      groupe: 'evaluer',    aActiver: false },
  { id: 'tiers',         groupe: 'evaluer',    aActiver: false },
  { id: 'projets',       groupe: 'evaluer',    config: 'projets360Active',           aActiver: false },
  { id: 'registre',      groupe: 'evaluer',    config: 'registreRisquesActive',      aActiver: true },
  { id: 'maturite',      groupe: 'evaluer',    config: 'profilsOperationnelsActive', aActiver: true },
  { id: 'appetence',     groupe: 'evaluer',    config: 'appetenceActive',            aActiver: true },
  { id: 'plans',         groupe: 'traiter',    aActiver: false },
  { id: 'strategie',     groupe: 'traiter',    config: 'strategieActive',            aActiver: false },
  { id: 'incidents',     groupe: 'traiter',    config: 'incidentsActive',            aActiver: true },
  { id: 'derogations',   groupe: 'traiter',    config: 'derogationsActive',          aActiver: true },
  { id: 'kri',           groupe: 'traiter',    config: 'kriActive',                  aActiver: true },
  { id: 'rapports',      groupe: 'traiter',    config: 'rapportsGrcActive',          aActiver: true },
  { id: 'conformite',    groupe: 'conformite', config: 'conformiteActive',           aActiver: false },
  { id: 'referentiels',  groupe: 'conformite', aActiver: false },
  { id: 'rgpd',          groupe: 'conformite', aActiver: false },
  { id: 'homologations', groupe: 'conformite', config: 'homologationsActive',        aActiver: true },
  { id: 'dora',          groupe: 'conformite', config: 'reglementaireActive',        aActiver: true },
  { id: 'registreIa',    groupe: 'conformite', config: 'registreIaActive',           aActiver: true },
]

/** Modules de la démonstration automatique, trois secondes chacun, dans l'ordre des scènes. */
export const LANDING_BOUCLE = ['tiers', 'analyses', 'incidents', 'derogations', 'conformite'] as const satisfies readonly LandingModuleId[]
export const LANDING_SECONDES_PAR_SCENE = 3

/** Ordre de la démonstration : la boucle, puis les autres modules. */
export const LANDING_ORDRE_DEMO: readonly LandingModuleId[] = [
  ...LANDING_BOUCLE,
  'registre', 'projets', 'maturite', 'appetence', 'plans', 'strategie', 'kri', 'rapports', 'referentiels', 'rgpd', 'homologations', 'dora', 'registreIa',
]

/** Scène (`components/landing/scenes.ts`) de chaque module : cinq familles graphiques. */
export const LANDING_SCENES: Record<LandingModuleId, 0 | 1 | 2 | 3 | 4> = {
  tiers: 0, analyses: 1, incidents: 2, derogations: 3, conformite: 4, registre: 1, projets: 2, maturite: 4, appetence: 1,
  plans: 3, strategie: 2, kri: 4, rapports: 3, referentiels: 3, rgpd: 3, homologations: 3, dora: 0, registreIa: 0,
}

/** Méthodes livrées en plus d'EBIOS RM, dans l'ordre d'affichage. */
export const LANDING_METHODES = ['ISO_27005', 'NIST_800_30', 'ISO_31000', 'PROJET_360'] as const satisfies readonly RiskMethod[]

/** Dessin de chaque méthode. */
export const LANDING_METHODES_ILLUSTRATIONS = { ISO_27005: 'R1', NIST_800_30: 'R2', ISO_31000: 'R3', PROJET_360: 'R4' } as const satisfies Record<(typeof LANDING_METHODES)[number], string>

/**
 * Référentiels livrés, avec leur version. Recopiés ici car `frameworks-data` pèse plus de 250 Ko ; le test
 * `landing-modules.test.ts` vérifie qu'ils correspondent au catalogue. Les textes de l'UE et le ReCyF, dont
 * l'intitulé change selon la langue, sont dans l'i18n (`landing.referentiels.officiels`).
 */
export const LANDING_REFERENTIELS = {
  ISO27001: 'ISO/IEC 27001:2022',
  NIST_CSF: 'NIST CSF 2.0',
  NIST_800_53: 'NIST SP 800-53 Rev. 5',
  CIS_V8: 'CIS Controls v8',
  ANSSI_HYG: 'ANSSI Guide d’hygiène v2',
  HDS: 'HDS 2024',
  PCI_DSS: 'PCI-DSS v4.0.1',
  IEC_62443: 'IEC 62443 + ANSSI-PA-107',
  SOC2: 'SOC 2 Type II, TSC 2017 (rev. 2022)',
  NIST_SSDF: 'NIST SSDF, SP 800-218',
  RGS: 'RGS v2.0',
  TISAX: 'TISAX / VDA-ISA v6',
  NCSC_CAF: 'NCSC Cyber Assessment Framework v4.0',
} as const

export type LandingReferentiel = keyof typeof LANDING_REFERENTIELS | 'RECYF' | 'DORA' | 'EIDAS' | 'RGPD'

/** Familles de référentiels, NIS 2 en premier. */
export const LANDING_FAMILLES = [
  { id: 'nis2',      illustration: 'N2', referentiels: ['RECYF', 'NCSC_CAF'] },
  { id: 'securite',  illustration: 'N1', referentiels: ['ISO27001', 'NIST_CSF', 'NIST_800_53', 'CIS_V8', 'ANSSI_HYG'] },
  { id: 'finance',   illustration: 'N3', referentiels: ['DORA', 'PCI_DSS'] },
  { id: 'sante',     illustration: 'N4', referentiels: ['HDS'] },
  { id: 'public',    illustration: 'N5', referentiels: ['RGS', 'EIDAS'] },
  { id: 'industrie', illustration: 'N6', referentiels: ['IEC_62443', 'TISAX'] },
  { id: 'logiciel',  illustration: 'N7', referentiels: ['SOC2', 'NIST_SSDF'] },
  { id: 'donnees',   illustration: 'N8', referentiels: ['RGPD'] },
] as const satisfies readonly { id: string; illustration: string; referentiels: readonly LandingReferentiel[] }[]
