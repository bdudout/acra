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
  it('SOUMIS : figé pour tous (le retrait de la soumission rouvre l\'analyse)', () => {
    expect(verrouStatut('SOUMIS', 'ANALYSTE')).toBe('ANALYSE_SOUMISE')
    expect(verrouStatut('SOUMIS', 'ADMIN')).toBe('ANALYSE_SOUMISE')
  })
  it('APPROUVE : figé sauf pour l\'ADMIN d\'instance (règle existante)', () => {
    expect(verrouStatut('APPROUVE', 'ANALYSTE')).toBe('ANALYSE_APPROUVEE')
    expect(verrouStatut('APPROUVE', 'RSSI')).toBe('ANALYSE_APPROUVEE')
    expect(verrouStatut('APPROUVE', 'ADMIN')).toBeNull()
  })
  it('EN_COURS, REJETE, TERMINE : modifiables', () => {
    for (const s of ['EN_COURS', 'REJETE', 'TERMINE']) expect(verrouStatut(s, 'ANALYSTE')).toBeNull()
  })
})

describe('patchBloqueParStatut', () => {
  it('SOUMIS ou APPROUVE : le nom et les métadonnées sont refusés', () => {
    expect(patchBloqueParStatut('SOUMIS', 'ANALYSTE', { nom: 'x' })).toBe('ANALYSE_SOUMISE')
    expect(patchBloqueParStatut('APPROUVE', 'ANALYSTE', { nom: 'x' })).toBe('ANALYSE_APPROUVEE')
    expect(patchBloqueParStatut('APPROUVE', 'ANALYSTE', { statut: 'EN_COURS', description: 'x' })).toBe('ANALYSE_APPROUVEE')
  })
  it('le changement de statut seul (retrait, annulation, archivage) passe : il relève du tableau de transitions', () => {
    expect(patchBloqueParStatut('SOUMIS', 'ANALYSTE', { statut: 'EN_COURS' })).toBeNull()
    expect(patchBloqueParStatut('APPROUVE', 'RSSI', { statut: 'TERMINE' })).toBeNull()
  })
  it('analyse modifiable : rien n\'est bloqué', () => {
    expect(patchBloqueParStatut('EN_COURS', 'ANALYSTE', { nom: 'x' })).toBeNull()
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
