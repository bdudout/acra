// ─── Anciennes exigences des référentiels livrés (PUR) ───────────────────────
// Quand un référentiel livré change de contenu, ses anciennes références ne sont ni réaffectées ni migrées : les
// évaluations, maturités, contrôles et liens déjà enregistrés gardent leur référence d'origine. Ce module en conserve le
// libellé, et l'ajoute à la liste des exigences SEULEMENT là où une donnée existante s'en sert, avec la mention
// « ancienne version ». Une installation neuve ne les voit jamais.
import type { FrameworkControl } from '@/lib/frameworks-data'

const ANCIENNE = 'ANCIENNE'

/** Mention affichée, par langue (repli sur le français). */
const MENTION: Record<string, string> = {
  fr: 'ancienne version', en: 'previous version', de: 'frühere Fassung', es: 'versión anterior', it: 'versione precedente',
}

export const ANCIENNES_EXIGENCES: Record<string, FrameworkControl[]> = {
  // ReCyF : liste livrée avant l'alignement sur la version 2.5 de l'ANSSI (figée, ne plus modifier).
  RECYF: [
    { ref:'RECYF-1',  type:'ORGANISATIONNELLE', categorie:ANCIENNE, nom:'Gouvernance de la cybersécurité', description:'Définir une gouvernance cyber : responsabilités de la direction, désignation d\'un responsable sécurité (RSSI) et pilotage documenté (NIS2 art. 20-21).' },
    { ref:'RECYF-2',  type:'ORGANISATIONNELLE', categorie:ANCIENNE, nom:'Enregistrement et obligations NIS2', description:'S\'enregistrer auprès de l\'ANSSI/l\'autorité sectorielle et tenir à jour les informations de l\'entité (MonEspaceNIS2).' },
    { ref:'RECYF-3',  type:'ORGANISATIONNELLE', categorie:ANCIENNE, nom:'Politique de sécurité des systèmes d\'information', description:'Formaliser, approuver et diffuser une politique de sécurité des SI couvrant le périmètre régulé (art. 21 §2-a).' },
    { ref:'RECYF-4',  type:'ORGANISATIONNELLE', categorie:ANCIENNE, nom:'Analyse de risques', description:'Conduire et maintenir à jour une analyse de risques (EBIOS RM) sur les systèmes essentiels (art. 21 §2-a).' },
    { ref:'RECYF-5',  type:'ORGANISATIONNELLE', categorie:ANCIENNE, nom:'Cartographie des actifs et des systèmes', description:'Établir et maintenir la cartographie des actifs, systèmes et dépendances essentielles au service.' },
    { ref:'RECYF-6',  type:'ORGANISATIONNELLE', categorie:ANCIENNE, nom:'Évaluation de l\'efficacité des mesures', description:'Définir des politiques et procédures pour évaluer l\'efficacité des mesures de gestion des risques (art. 21 §2-f).' },
    { ref:'RECYF-7',  type:'TECHNOLOGIQUE', categorie:ANCIENNE, nom:'Gestion des identités et des accès', description:'Mettre en œuvre le moindre privilège, la gestion du cycle de vie des comptes et le contrôle des accès (art. 21 §2-i).' },
    { ref:'RECYF-8',  type:'TECHNOLOGIQUE', categorie:ANCIENNE, nom:'Authentification multifacteur (MFA)', description:'Imposer l\'authentification multifacteur pour les accès distants, à privilèges et aux ressources sensibles (art. 21 §2-j).' },
    { ref:'RECYF-9',  type:'TECHNOLOGIQUE', categorie:ANCIENNE, nom:'Sécurisation de l\'administration', description:'Cloisonner et durcir les moyens d\'administration (postes dédiés, réseau d\'administration, bastion).' },
    { ref:'RECYF-10', type:'TECHNOLOGIQUE', categorie:ANCIENNE, nom:'Chiffrement des données et des flux', description:'Définir et appliquer une politique de chiffrement des données sensibles et des communications (art. 21 §2-h/j).' },
    { ref:'RECYF-11', type:'TECHNOLOGIQUE', categorie:ANCIENNE, nom:'Sécurité du développement et gestion des vulnérabilités', description:'Sécuriser l\'acquisition, le développement et la maintenance ; identifier, corriger et divulguer les vulnérabilités (art. 21 §2-e).' },
    { ref:'RECYF-12', type:'TECHNOLOGIQUE', categorie:ANCIENNE, nom:'Sauvegardes protégées et testées', description:'Réaliser des sauvegardes régulières, isolées (hors-ligne/immuables) et en tester la restauration (art. 21 §2-c).' },
    { ref:'RECYF-13', type:'HUMAINE', categorie:ANCIENNE, nom:'Hygiène cyber et sensibilisation', description:'Assurer la sensibilisation et la formation à la cybersécurité de l\'ensemble du personnel (art. 21 §2-g).' },
    { ref:'RECYF-14', type:'TECHNOLOGIQUE', categorie:ANCIENNE, nom:'Journalisation et détection des incidents', description:'Journaliser les événements de sécurité et détecter les incidents (supervision, corrélation, alertes).' },
    { ref:'RECYF-15', type:'ORGANISATIONNELLE', categorie:ANCIENNE, nom:'Traitement et notification des incidents', description:'Gérer les incidents et notifier l\'autorité compétente dans les délais NIS2 (alerte précoce 24h, notification 72h) (art. 21 §2-b, art. 23).' },
    { ref:'RECYF-16', type:'ORGANISATIONNELLE', categorie:ANCIENNE, nom:'Continuité d\'activité et gestion de crise', description:'Disposer d\'un plan de continuité/reprise et d\'un dispositif de gestion de crise cyber (art. 21 §2-c).' },
    { ref:'RECYF-17', type:'ORGANISATIONNELLE', categorie:ANCIENNE, nom:'Sécurité de la chaîne d\'approvisionnement', description:'Prendre en compte la sécurité des fournisseurs et prestataires (exigences contractuelles, évaluation) (art. 21 §2-d).' },
    { ref:'RECYF-18', type:'PHYSIQUE', categorie:ANCIENNE, nom:'Sécurité physique et environnementale', description:'Protéger physiquement les installations et les composants supportant les services essentiels (EE).' },
    { ref:'RECYF-19', type:'TECHNOLOGIQUE', categorie:ANCIENNE, nom:'Communications d\'urgence sécurisées', description:'Disposer de moyens de communication d\'urgence sécurisés au sein de l\'entité en cas de crise (EE ; art. 21 §2-j).' },
    { ref:'RECYF-20', type:'ORGANISATIONNELLE', categorie:ANCIENNE, nom:'Exercices de crise cyber', description:'Réaliser périodiquement des exercices de gestion de crise cyber pour éprouver les dispositifs (EE).' },
  ],
}

/**
 * Exigences à afficher : celles du référentiel actuel, plus les anciennes figurant dans `refsUtilisees`.
 * Renvoie la liste reçue telle quelle si aucune ancienne référence n'est utilisée.
 */
export function avecAnciennesExigences<T extends { ref: string; nom: string }>(
  code: string | null | undefined, exigences: T[], refsUtilisees: Iterable<string>, locale: string,
): (T | FrameworkControl)[] {
  const anciennes = code ? ANCIENNES_EXIGENCES[code] : undefined
  if (!anciennes) return exigences
  const utilisees = new Set(refsUtilisees)
  const presentes = new Set(exigences.map(e => e.ref))
  const mention = MENTION[locale] ?? MENTION.fr
  const ajout = anciennes
    .filter(a => utilisees.has(a.ref) && !presentes.has(a.ref))
    .map(a => ({ ...a, nom: `${a.nom} (${mention})`, categorie: mention.charAt(0).toUpperCase() + mention.slice(1) }))
  return ajout.length ? [...exigences, ...ajout] : exigences
}
