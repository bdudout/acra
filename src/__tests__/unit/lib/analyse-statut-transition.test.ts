// Recette 2026-12-16 (KO-2, KO-4) : cycle EN_COURS → SOUMIS → APPROUVE/REJETE → TERMINE.
// La fin d'atelier ne contourne pas l'approbation ; l'annulation d'une approbation est réservée aux approbateurs.
import { describe, it, expect } from 'vitest'
import { transitionStatutPatch, peutSoumettreDepuis, peutRetirerSoumission } from '@/lib/analyse-statut-transition'

const editeur = { peutApprouver: false, approuvee: false }
const approbateur = { peutApprouver: true, approuvee: false }

describe('transitionStatutPatch — TERMINE', () => {
  it('KO-2 : EN_COURS → TERMINE est refusé (il faut passer par la soumission)', () => {
    expect(transitionStatutPatch('EN_COURS', 'TERMINE', editeur)).toMatchObject({ ok: false, status: 400 })
    expect(transitionStatutPatch('EN_COURS', 'TERMINE', approbateur)).toMatchObject({ ok: false, status: 400 })
  })
  it('KO-4 : SOUMIS → TERMINE (sans approbation) est refusé', () => {
    expect(transitionStatutPatch('SOUMIS', 'TERMINE', approbateur)).toMatchObject({ ok: false, status: 400 })
  })
  it('REJETE → TERMINE est refusé', () => {
    expect(transitionStatutPatch('REJETE', 'TERMINE', editeur)).toMatchObject({ ok: false, status: 400 })
  })
  it('BAL-OBS-1 : APPROUVE → TERMINE est réservé à qui peut approuver (403 statut_approuvee_reserve)', () => {
    expect(transitionStatutPatch('APPROUVE', 'TERMINE', { peutApprouver: false, approuvee: true })).toEqual({ ok: false, status: 403, code: 'statut_approuvee_reserve' })
  })
  it('APPROUVE → TERMINE est permis à un approbateur et journalisé', () => {
    expect(transitionStatutPatch('APPROUVE', 'TERMINE', { peutApprouver: true, approuvee: true })).toEqual({ ok: true, changement: true, annuleApprobation: false, audit: 'ANALYSE_STATUS_CHANGED' })
  })
})

describe('transitionStatutPatch — retour EN_COURS (annulation d\'approbation)', () => {
  it('KO-4 : APPROUVE → EN_COURS refusé à un simple éditeur (403)', () => {
    expect(transitionStatutPatch('APPROUVE', 'EN_COURS', editeur)).toMatchObject({ ok: false, status: 403, code: 'annulation_approbation_reservee' })
  })
  it('KO-4 : TERMINE (approuvée) → EN_COURS refusé à un simple éditeur (403)', () => {
    expect(transitionStatutPatch('TERMINE', 'EN_COURS', { peutApprouver: false, approuvee: true })).toMatchObject({ ok: false, status: 403 })
  })
  it('TERMINE jamais approuvée (données antérieures) → EN_COURS : simple retour, permis à l\'éditeur', () => {
    expect(transitionStatutPatch('TERMINE', 'EN_COURS', editeur)).toMatchObject({ ok: true, audit: 'ANALYSE_STATUS_CHANGED' })
  })
  it('APPROUVE → EN_COURS permis à un approbateur, approbation effacée et journalisée comme annulation', () => {
    expect(transitionStatutPatch('APPROUVE', 'EN_COURS', approbateur)).toEqual({ ok: true, changement: true, annuleApprobation: true, audit: 'ANALYSE_APPROVAL_REVOKED' })
    expect(transitionStatutPatch('TERMINE', 'EN_COURS', { peutApprouver: true, approuvee: true })).toMatchObject({ ok: true, audit: 'ANALYSE_APPROVAL_REVOKED' })
  })
  it('SOUMIS ou REJETE → EN_COURS (retrait) : permis à l\'éditeur, journalisé', () => {
    expect(transitionStatutPatch('SOUMIS', 'EN_COURS', editeur)).toEqual({ ok: true, changement: true, annuleApprobation: true, audit: 'ANALYSE_STATUS_CHANGED' })
    expect(transitionStatutPatch('REJETE', 'EN_COURS', editeur)).toMatchObject({ ok: true, audit: 'ANALYSE_STATUS_CHANGED' })
  })
  it('ARCHIVE → EN_COURS : approbateur requis si l\'analyse archivée avait été approuvée', () => {
    expect(transitionStatutPatch('ARCHIVE', 'EN_COURS', { peutApprouver: false, approuvee: true })).toMatchObject({ ok: false, status: 403 })
    expect(transitionStatutPatch('ARCHIVE', 'EN_COURS', { peutApprouver: true, approuvee: true })).toMatchObject({ ok: true, audit: 'ANALYSE_APPROVAL_REVOKED' })
    expect(transitionStatutPatch('ARCHIVE', 'EN_COURS', editeur)).toMatchObject({ ok: true, audit: 'ANALYSE_STATUS_CHANGED' })
  })
})

describe('transitionStatutPatch — divers', () => {
  it('même statut : aucun changement, rien à journaliser', () => {
    expect(transitionStatutPatch('EN_COURS', 'EN_COURS', editeur)).toEqual({ ok: true, changement: false, annuleApprobation: false, audit: null })
    expect(transitionStatutPatch('APPROUVE', 'APPROUVE', editeur)).toMatchObject({ ok: true, changement: false })
  })
  it('archivage d\'une analyse non approuvée : permis à l\'éditeur, journalisé', () => {
    for (const de of ['EN_COURS', 'SOUMIS', 'REJETE', 'TERMINE']) {
      expect(transitionStatutPatch(de, 'ARCHIVE', editeur)).toMatchObject({ ok: true, changement: true, annuleApprobation: false, audit: 'ANALYSE_STATUS_CHANGED' })
    }
  })
  it('N-1 : archiver une analyse approuvée (APPROUVE, ou TERMINE approuvée) est réservé à qui peut approuver (403)', () => {
    expect(transitionStatutPatch('APPROUVE', 'ARCHIVE', { peutApprouver: false, approuvee: true })).toMatchObject({ ok: false, status: 403, code: 'statut_approuvee_reserve' })
    expect(transitionStatutPatch('APPROUVE', 'ARCHIVE', editeur)).toMatchObject({ ok: false, status: 403 })
    expect(transitionStatutPatch('TERMINE', 'ARCHIVE', { peutApprouver: false, approuvee: true })).toMatchObject({ ok: false, status: 403, code: 'statut_approuvee_reserve' })
  })
  it('N-1 : l\'approbateur (ou l\'ADMIN, couvert par canApproveAnalyse) archive une analyse approuvée, journalisé', () => {
    expect(transitionStatutPatch('APPROUVE', 'ARCHIVE', { peutApprouver: true, approuvee: true })).toEqual({ ok: true, changement: true, annuleApprobation: false, audit: 'ANALYSE_STATUS_CHANGED' })
    expect(transitionStatutPatch('TERMINE', 'ARCHIVE', { peutApprouver: true, approuvee: true })).toMatchObject({ ok: true, changement: true })
  })
  it('N-1 : désarchiver une analyse approuvée (ARCHIVE → TERMINE) reste interdit, ARCHIVE → EN_COURS réservé', () => {
    expect(transitionStatutPatch('ARCHIVE', 'TERMINE', { peutApprouver: true, approuvee: true })).toMatchObject({ ok: false, status: 400 })
    expect(transitionStatutPatch('ARCHIVE', 'EN_COURS', { peutApprouver: false, approuvee: true })).toMatchObject({ ok: false, status: 403 })
  })
  it('les statuts du circuit d\'approbation ne passent jamais par le PATCH', () => {
    for (const vers of ['SOUMIS', 'APPROUVE', 'REJETE', 'BIDON']) {
      expect(transitionStatutPatch('EN_COURS', vers, approbateur)).toMatchObject({ ok: false, status: 400 })
    }
  })
})

describe('peutSoumettreDepuis', () => {
  it('EN_COURS et REJETE sont soumissibles', () => {
    expect(peutSoumettreDepuis('EN_COURS', null)).toBe(true)
    expect(peutSoumettreDepuis('REJETE', '2026-12-01')).toBe(true)
  })
  it('KO-2 (données existantes) : une analyse TERMINE jamais approuvée reste soumissible', () => {
    expect(peutSoumettreDepuis('TERMINE', null)).toBe(true)
    expect(peutSoumettreDepuis('TERMINE', undefined)).toBe(true)
  })
  it('TERMINE approuvée, SOUMIS, APPROUVE, ARCHIVE : non soumissibles', () => {
    expect(peutSoumettreDepuis('TERMINE', '2026-12-01')).toBe(false)
    expect(peutSoumettreDepuis('SOUMIS', null)).toBe(false)
    expect(peutSoumettreDepuis('APPROUVE', new Date())).toBe(false)
    expect(peutSoumettreDepuis('ARCHIVE', null)).toBe(false)
  })
})

// ─── Recette 2026-12-16 : KO-3 (SOUMIS modifiable), KO-7 (nouvelle version), KO-8 (APPROUVE en lecture seule) ─────
import { verrouStatut, patchBloqueParStatut, reouvertureNouvelleVersion, nouvelleVersionPermise } from '@/lib/analyse-statut-transition'

describe('verrouStatut (contenu figé par le statut)', () => {
  const non = { approuvee: false }
  const oui = { approuvee: true }
  it('SOUMIS : figé pour tous (le retrait de la soumission rouvre l\'analyse)', () => {
    expect(verrouStatut('SOUMIS', 'ANALYSTE', non)).toBe('ANALYSE_SOUMISE')
    expect(verrouStatut('SOUMIS', 'ADMIN', non)).toBe('ANALYSE_SOUMISE')
  })
  it('APPROUVE : figé sauf pour l\'ADMIN d\'instance (règle existante)', () => {
    expect(verrouStatut('APPROUVE', 'ANALYSTE', oui)).toBe('ANALYSE_APPROUVEE')
    expect(verrouStatut('APPROUVE', 'RSSI', oui)).toBe('ANALYSE_APPROUVEE')
    expect(verrouStatut('APPROUVE', 'ADMIN', oui)).toBeNull()
  })
  it('EN_COURS, REJETE, TERMINE ou ARCHIVE jamais approuvées : modifiables', () => {
    for (const s of ['EN_COURS', 'REJETE', 'TERMINE', 'ARCHIVE']) expect(verrouStatut(s, 'ANALYSTE', non)).toBeNull()
  })
  // KO-A (recette v2 2026-12-16, bloquant) : TERMINE / ARCHIVE issues d'une approbation restent figées pour l'auteur.
  it('KO-A : TERMINE ou ARCHIVE approuvée → ANALYSE_APPROUVEE (seule une nouvelle version rouvre)', () => {
    for (const s of ['TERMINE', 'ARCHIVE']) {
      for (const r of ['ANALYSTE', 'RISK_MANAGER', 'RSSI', 'METIER']) expect(verrouStatut(s, r, oui)).toBe('ANALYSE_APPROUVEE')
      expect(verrouStatut(s, 'ADMIN', oui)).toBeNull()
    }
  })
  it('tableau complet des statuts × approbation (rôle ANALYSTE)', () => {
    const attendu: Record<string, [string | null, string | null]> = {
      EN_COURS: [null, null], SOUMIS: ['ANALYSE_SOUMISE', 'ANALYSE_SOUMISE'], APPROUVE: ['ANALYSE_APPROUVEE', 'ANALYSE_APPROUVEE'],
      REJETE: [null, null], TERMINE: [null, 'ANALYSE_APPROUVEE'], ARCHIVE: [null, 'ANALYSE_APPROUVEE'],
    }
    for (const [s, [sans, avec]] of Object.entries(attendu)) {
      expect(verrouStatut(s, 'ANALYSTE', non)).toBe(s === 'APPROUVE' ? 'ANALYSE_APPROUVEE' : sans)
      expect(verrouStatut(s, 'ANALYSTE', oui)).toBe(avec)
    }
  })
})

describe('patchBloqueParStatut', () => {
  const non = { approuvee: false }
  const oui = { approuvee: true }
  it('SOUMIS ou APPROUVE : le nom et les métadonnées sont refusés', () => {
    expect(patchBloqueParStatut('SOUMIS', 'ANALYSTE', { nom: 'x' }, non)).toBe('ANALYSE_SOUMISE')
    expect(patchBloqueParStatut('APPROUVE', 'ANALYSTE', { nom: 'x' }, oui)).toBe('ANALYSE_APPROUVEE')
    expect(patchBloqueParStatut('APPROUVE', 'ANALYSTE', { statut: 'EN_COURS', description: 'x' }, oui)).toBe('ANALYSE_APPROUVEE')
  })
  it('KO-A : TERMINE approuvée, renommage refusé ; non approuvée, permis', () => {
    expect(patchBloqueParStatut('TERMINE', 'ANALYSTE', { nom: 'x' }, oui)).toBe('ANALYSE_APPROUVEE')
    expect(patchBloqueParStatut('ARCHIVE', 'ANALYSTE', { nom: 'x' }, oui)).toBe('ANALYSE_APPROUVEE')
    expect(patchBloqueParStatut('TERMINE', 'ANALYSTE', { nom: 'x' }, non)).toBeNull()
  })
  it('le changement de statut seul (retrait, annulation, archivage) passe : il relève du tableau de transitions', () => {
    expect(patchBloqueParStatut('SOUMIS', 'ANALYSTE', { statut: 'EN_COURS' }, non)).toBeNull()
    expect(patchBloqueParStatut('APPROUVE', 'RSSI', { statut: 'TERMINE' }, oui)).toBeNull()
    expect(patchBloqueParStatut('TERMINE', 'RSSI', { statut: 'ARCHIVE' }, oui)).toBeNull()
  })
  it('analyse modifiable : rien n\'est bloqué', () => {
    expect(patchBloqueParStatut('EN_COURS', 'ANALYSTE', { nom: 'x' }, non)).toBeNull()
  })
})

describe('reouvertureNouvelleVersion', () => {
  it('analyse approuvée (APPROUVE, ou TERMINE / ARCHIVE approuvée) : la nouvelle version repasse EN_COURS, approbation remise à zéro', () => {
    for (const s of ['APPROUVE', 'TERMINE', 'ARCHIVE']) {
      expect(reouvertureNouvelleVersion(s, '2026-12-16')).toEqual({ statut: 'EN_COURS', approbateurId: null, approuveLe: null, commentaireApprobation: null, approbations: [] })
    }
  })
  it('analyse non approuvée ou en circuit (SOUMIS) : statut inchangé', () => {
    expect(reouvertureNouvelleVersion('EN_COURS', null)).toBeNull()
    expect(reouvertureNouvelleVersion('REJETE', null)).toBeNull()
    expect(reouvertureNouvelleVersion('TERMINE', null)).toBeNull()
    expect(reouvertureNouvelleVersion('SOUMIS', null)).toBeNull()
  })
})

describe('nouvelleVersionPermise (recette 2026-12-16, suite N-1)', () => {
  const ctx = (o: Partial<{ editable: boolean; peutApprouver: boolean }>) => ({ editable: true, peutApprouver: false, ...o })
  it('analyse approuvée (APPROUVE, TERMINE / ARCHIVE approuvée) : réservée à qui peut approuver', () => {
    for (const s of ['APPROUVE', 'TERMINE', 'ARCHIVE']) {
      expect(nouvelleVersionPermise(s, '2026-12-16', ctx({}))).toBe(false)
      expect(nouvelleVersionPermise(s, '2026-12-16', ctx({ peutApprouver: true }))).toBe(true)
    }
  })
  it('l\'approbateur sans droit d\'édition (RSSI en lecture globale) peut rouvrir une analyse approuvée', () => {
    expect(nouvelleVersionPermise('APPROUVE', new Date(), ctx({ editable: false, peutApprouver: true }))).toBe(true)
  })
  it('analyse non approuvée (EN_COURS, REJETE, TERMINE sans approbation, ex. seulement gelée) : ouverte aux éditeurs', () => {
    for (const s of ['EN_COURS', 'REJETE', 'TERMINE']) {
      expect(nouvelleVersionPermise(s, null, ctx({}))).toBe(true)
      expect(nouvelleVersionPermise(s, null, ctx({ editable: false }))).toBe(false)
    }
  })
  it('analyse soumise : non approuvée, la règle d\'édition s\'applique (l\'écran masque le bouton pendant la soumission)', () => {
    expect(nouvelleVersionPermise('SOUMIS', null, ctx({}))).toBe(true)
    expect(nouvelleVersionPermise('SOUMIS', null, ctx({ editable: false, peutApprouver: true }))).toBe(false)
  })
})

// FIN-KO-2 (rejeu final 2026-12-16) : l'interface décide l'affichage de « Retirer la soumission » avec la règle du PATCH.
describe('peutRetirerSoumission', () => {
  it('éditeur sur une analyse SOUMISE : oui, qu\'il puisse approuver ou non', () => {
    expect(peutRetirerSoumission('SOUMIS', { editable: true, peutApprouver: false, approuvee: false })).toBe(true)
    expect(peutRetirerSoumission('SOUMIS', { editable: true, peutApprouver: true, approuvee: false })).toBe(true)
  })
  it('non éditeur : non', () => {
    expect(peutRetirerSoumission('SOUMIS', { editable: false, peutApprouver: true, approuvee: false })).toBe(false)
  })
  it('autre statut : non', () => {
    for (const s of ['EN_COURS', 'APPROUVE', 'REJETE', 'TERMINE', 'ARCHIVE']) {
      expect(peutRetirerSoumission(s, { editable: true, peutApprouver: true, approuvee: false })).toBe(false)
    }
  })
})

// KO-B (recette v2 2026-12-16) : « Rouvrir en nouvelle version » (panneau des risques résiduels) et « Nouvelle révision »
// s'affichent selon la même règle que POST /revisions ; jamais pendant la soumission.
import { peutOuvrirNouvelleVersion } from '@/lib/analyse-statut-transition'

describe('peutOuvrirNouvelleVersion', () => {
  it('auteur éditeur sur une analyse approuvée (APPROUVE, TERMINE / ARCHIVE approuvée) : bouton masqué', () => {
    for (const s of ['APPROUVE', 'TERMINE', 'ARCHIVE']) {
      expect(peutOuvrirNouvelleVersion(s, '2026-12-15', { editable: true, peutApprouver: false })).toBe(false)
      expect(peutOuvrirNouvelleVersion(s, '2026-12-15', { editable: false, peutApprouver: true })).toBe(true)
    }
  })
  it('analyse soumise : jamais', () => {
    expect(peutOuvrirNouvelleVersion('SOUMIS', null, { editable: true, peutApprouver: true })).toBe(false)
  })
  it('analyse non approuvée (gelée seulement) : éditeur', () => {
    expect(peutOuvrirNouvelleVersion('TERMINE', null, { editable: true, peutApprouver: false })).toBe(true)
    expect(peutOuvrirNouvelleVersion('EN_COURS', null, { editable: false, peutApprouver: true })).toBe(false)
  })
})

// A3 (rejeu v2-2, 2026-12-16) : bouton « Marquer comme terminée » sur la fiche. Même règle que PATCH {statut:'TERMINE'} :
// droit d'édition (withAccess write, rôle effectif), analyse non gelée (ANALYSE_GELEE) et transition APPROUVE → TERMINE
// réservée à qui peut approuver (`transitionStatutPatch`). Aucun droit n'est élargi.
import { peutMarquerTerminee } from '@/lib/analyse-statut-transition'
describe('peutMarquerTerminee (A3)', () => {
  const ok = { editable: true, peutApprouver: true, gelee: false }
  it('approbateur éditeur d\'une analyse APPROUVE : oui', () => {
    expect(peutMarquerTerminee('APPROUVE', ok)).toBe(true)
  })
  it('non approbateur (auteur ANALYSTE) : non', () => {
    expect(peutMarquerTerminee('APPROUVE', { ...ok, peutApprouver: false })).toBe(false)
  })
  it('analyse gelée : non (le serveur répond ANALYSE_GELEE)', () => {
    expect(peutMarquerTerminee('APPROUVE', { ...ok, gelee: true })).toBe(false)
  })
  it('autres statuts : non', () => {
    for (const s of ['EN_COURS', 'SOUMIS', 'REJETE', 'TERMINE', 'ARCHIVE']) expect(peutMarquerTerminee(s, ok)).toBe(false)
  })
  it('cohérent avec transitionStatutPatch', () => {
    expect(transitionStatutPatch('APPROUVE', 'TERMINE', { peutApprouver: true, approuvee: true }).ok).toBe(true)
    expect(transitionStatutPatch('APPROUVE', 'TERMINE', { peutApprouver: false, approuvee: true }).ok).toBe(false)
  })
})

import { termineeBloqueeParGel } from '@/lib/analyse-statut-transition'
describe('termineeBloqueeParGel (A5)', () => {
  const ok = { editable: true, peutApprouver: true, gelee: true }
  it('qui verrait le bouton sans le gel : note affichée', () => {
    expect(termineeBloqueeParGel('APPROUVE', ok)).toBe(true)
  })
  it('analyse non gelée : pas de note (le bouton est là)', () => {
    expect(termineeBloqueeParGel('APPROUVE', { ...ok, gelee: false })).toBe(false)
  })
  it('gelée mais sans droit (non approbateur) : pas de note', () => {
    expect(termineeBloqueeParGel('APPROUVE', { ...ok, peutApprouver: false })).toBe(false)
  })
  it('autres statuts : pas de note', () => {
    for (const s of ['EN_COURS', 'SOUMIS', 'REJETE', 'TERMINE', 'ARCHIVE']) expect(termineeBloqueeParGel(s, ok)).toBe(false)
  })
})

// ─── A7 (arbitrage 1.0.6) : l'approbateur peut aussi marquer terminée, annuler ou archiver ─────────────
import { peutApprouverAnalyse, decisionStatutPatch } from '@/lib/analyse-statut-transition'
describe('peutApprouverAnalyse (règle unique de la route d\'approbation)', () => {
  const analyse = { userId: 'auteur', accesUtilisateurs: [] as { userId: string; permission: 'LECTURE' | 'EDITION' | 'APPROBATION' }[] }
  it('RISK_MANAGER et RSSI sans partage : oui', () => {
    expect(peutApprouverAnalyse({ id: 'rm', role: 'RISK_MANAGER' }, analyse, {})).toBe(true)
    expect(peutApprouverAnalyse({ id: 'rssi', role: 'RSSI' }, analyse, {})).toBe(true)
  })
  it('RSSI avec un partage restrictif (LECTURE) : non', () => {
    expect(peutApprouverAnalyse({ id: 'rssi', role: 'RSSI' }, { ...analyse, accesUtilisateurs: [{ userId: 'rssi', permission: 'LECTURE' }] }, {})).toBe(false)
  })
  it('LECTEUR, ANALYSTE, AUDITEUR, CONTROLEUR, DPO : non', () => {
    for (const role of ['LECTEUR', 'ANALYSTE', 'AUDITEUR', 'CONTROLEUR', 'DPO', 'CONFORMITE'] as const) {
      expect(peutApprouverAnalyse({ id: 'x', role }, { ...analyse, accesUtilisateurs: [{ userId: 'x', permission: 'APPROBATION' }] }, {})).toBe(false)
    }
  })
  it('ADMIN auteur : non si l\'auto-approbation est interdite (défaut), oui sinon ou en petite structure', () => {
    const adm = { id: 'auteur', role: 'ADMIN' as const }
    expect(peutApprouverAnalyse(adm, analyse, { interdireAutoApprobation: true })).toBe(false)
    expect(peutApprouverAnalyse(adm, analyse, { interdireAutoApprobation: false })).toBe(true)
    expect(peutApprouverAnalyse(adm, analyse, { interdireAutoApprobation: true, petiteStructure: true })).toBe(true)
  })
  it('ADMIN non auteur : oui', () => {
    expect(peutApprouverAnalyse({ id: 'adm', role: 'ADMIN' }, analyse, { interdireAutoApprobation: true })).toBe(true)
  })
})

describe('decisionStatutPatch (A7 : droit d\'approbation OU droit d\'édition selon la transition)', () => {
  const rmSansPartage = { peutApprouver: true, editable: false, approuvee: true }
  it('approbateur sans droit d\'édition : TERMINE, ARCHIVE et annulation permises sur une analyse approuvée', () => {
    expect(decisionStatutPatch('APPROUVE', 'TERMINE', rmSansPartage)).toMatchObject({ ok: true, audit: 'ANALYSE_STATUS_CHANGED' })
    expect(decisionStatutPatch('APPROUVE', 'ARCHIVE', rmSansPartage)).toMatchObject({ ok: true })
    expect(decisionStatutPatch('TERMINE', 'ARCHIVE', rmSansPartage)).toMatchObject({ ok: true })
    expect(decisionStatutPatch('APPROUVE', 'EN_COURS', rmSansPartage)).toMatchObject({ ok: true, audit: 'ANALYSE_APPROVAL_REVOKED' })
  })
  it('approbateur sans droit d\'édition : rien sur une analyse non approuvée (retrait, archivage) → 403 forbidden', () => {
    const ctx = { ...rmSansPartage, approuvee: false }
    expect(decisionStatutPatch('EN_COURS', 'ARCHIVE', ctx)).toMatchObject({ ok: false, status: 403, code: 'forbidden' })
    expect(decisionStatutPatch('SOUMIS', 'EN_COURS', ctx)).toMatchObject({ ok: false, status: 403, code: 'forbidden' })
    expect(decisionStatutPatch('EN_COURS', 'EN_COURS', ctx)).toMatchObject({ ok: false, status: 403, code: 'forbidden' })
  })
  it('éditeur non approbateur : inchangé (réservé sur une analyse approuvée, ouvert sinon)', () => {
    const ed = { peutApprouver: false, editable: true, approuvee: true }
    expect(decisionStatutPatch('APPROUVE', 'TERMINE', ed)).toMatchObject({ ok: false, code: 'statut_approuvee_reserve' })
    expect(decisionStatutPatch('APPROUVE', 'EN_COURS', ed)).toMatchObject({ ok: false, code: 'annulation_approbation_reservee' })
    expect(decisionStatutPatch('EN_COURS', 'ARCHIVE', { ...ed, approuvee: false })).toMatchObject({ ok: true })
  })
  it('ni éditeur ni approbateur : refus partout', () => {
    const rien = { peutApprouver: false, editable: false, approuvee: true }
    for (const [de, vers] of [['APPROUVE', 'TERMINE'], ['APPROUVE', 'ARCHIVE'], ['APPROUVE', 'EN_COURS'], ['EN_COURS', 'ARCHIVE']]) {
      expect(decisionStatutPatch(de, vers, rien).ok).toBe(false)
    }
  })
  it('EN_COURS → TERMINE reste interdit (400) même pour un approbateur', () => {
    expect(decisionStatutPatch('EN_COURS', 'TERMINE', { peutApprouver: true, editable: true, approuvee: false })).toMatchObject({ ok: false, status: 400 })
  })
})

describe('peutMarquerTerminee (A7) : le droit d\'approbation suffit', () => {
  it('approbateur sans droit d\'édition (RM sans partage) : oui, comme le serveur', () => {
    expect(peutMarquerTerminee('APPROUVE', { editable: false, peutApprouver: true, gelee: false })).toBe(true)
  })
})
