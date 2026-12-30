// @vitest-environment node
// Lot S4 : export PPTX et PDF d'une stratégie — données préparées sans rendu, puis rendus PPTX (pptxgenjs) et PDF.
import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itL } from '@/lib/i18n/it'
import { donneesStrategieExport, fuseauValide, JALONS_PAR_CELLULE, labelsStrategieExport, MARQUEURS, nomFichierStrategie, type StrategieExportSource } from '@/lib/strategie-export'
import { renderStrategiePptx } from '@/lib/strategie-pptx'
import { renderStrategiePDF } from '@/lib/strategie-pdf'

const NOW = new Date('2027-05-15T00:00:00.000Z')
const source = (o: Partial<StrategieExportSource> = {}): StrategieExportSource => ({
  strategie: {
    titre: 'Stratégie cyber 2027', type: 'CYBER', statut: 'VALIDEE', version: 2, description: 'Protéger le cœur de métier',
    periodeDebut: '2027-01-01T00:00:00.000Z', periodeFin: '2027-12-31T00:00:00.000Z', valideeLe: '2027-01-10T09:00:00.000Z',
    referenceInterne: 'CC-4102', identifiantsExternes: [{ systeme: 'SAP', valeur: 'PRJ-77' }],
  },
  valideeParNom: 'Alice Martin',
  axes: [{
    id: 'a1', titre: 'Protéger', referenceInterne: 'AX-1', identifiantsExternes: null,
    objectifs: [{ id: 'o1', titre: 'MFA généralisée', indicateur: 'Taux de comptes MFA', cible: '100 %', echeance: '2027-03-31T00:00:00.000Z', referenceInterne: 'OB-1', identifiantsExternes: [{ systeme: 'Budget', valeur: 'B-12' }] }],
    rattachements: Array.from({ length: 14 }, (_, i) => ({ sourceType: 'PLAN_ACTION', sourceId: `p${i}` })),
  }],
  actions: Array.from({ length: 14 }, (_, i) => ({
    source: 'PLAN_ACTION', sourceId: `p${i}`, titre: `Action ${i}`, statut: i < 7 ? 'FAIT' : 'A_FAIRE',
    echeance: i === 13 ? null : i === 8 ? '2027-02-01T00:00:00.000Z' : '2027-09-01T00:00:00.000Z', porteur: i === 0 ? 'DSI' : null,
  })),
  evolutions: Array.from({ length: 20 }, (_, i) => ({ type: i % 2 ? 'AJOUT_RATTACHEMENT' : 'MODIF_OBJECTIF', createdAt: new Date(Date.UTC(2027, 1, i + 1)), justification: `Raison ${i}` })),
  ...o,
})

describe('donneesStrategieExport (sans rendu)', () => {
  it('fuseau du lecteur : même jour de validation et de génération qu’à l’écran ; dates calendaires inchangées ; fuseau inconnu → UTC', () => {
    const src = source(); src.strategie.valideeLe = '2027-01-10T23:30:00.000Z'
    const rendu = (tz?: string) => { const d = donneesStrategieExport({ ...src, t: fr, locale: 'fr', now: new Date('2027-05-15T22:30:00Z'), fuseau: fuseauValide(tz) }); return [d.validation, d.dateGeneration, d.periode] }
    expect(rendu('Europe/Paris')).toEqual([expect.stringContaining('11/01/2027'), '16/05/2027', '01/01/2027 – 31/12/2027'])
    expect(rendu('Pas/Unfuseau')).toEqual(rendu())
    expect(rendu()[1]).toBe('15/05/2027')
  })
  it('page de titre : type, période, statut, version, validation, référence et identifiants', () => {
    const d = donneesStrategieExport({ ...source(), t: fr, locale: 'fr', now: NOW })
    expect(d).toMatchObject({ titre: 'Stratégie cyber 2027', type: 'Cyber', periode: '01/01/2027 – 31/12/2027', statut: 'Validée', version: 'Version 2', reference: 'CC-4102', identifiants: 'SAP PRJ-77' })
    expect(d.validation).toBe('Validée le 10/01/2027 par Alice Martin')
    expect(d.dateGeneration).toBe('15/05/2027')
  })
  it('synthèse et axes : avancement, objectifs (indicateur, cible, échéance, identifiants), actions traduites', () => {
    const d = donneesStrategieExport({ ...source(), t: fr, locale: 'fr', now: NOW })
    expect(d.global).toMatchObject({ pct: 50, libellePct: '50 %', detail: '7 / 14 actions terminées', enRetard: 1, objectifsEchus: 1 })
    const a = d.axes[0]
    expect(a.identifiants).toBe('AX-1')
    expect(a.objectifs[0]).toEqual({ titre: 'MFA généralisée', indicateur: 'Taux de comptes MFA', cible: '100 %', echeance: '31/03/2027', identifiants: 'OB-1 · Budget B-12' })
    expect(a.actions).toHaveLength(14)
    expect(a.actions.find(x => x.titre === 'Action 8')).toMatchObject({ statut: 'À faire', echeance: '01/02/2027', enRetard: true, porteur: '—' })
    expect(a.actions.find(x => x.titre === 'Action 0')).toMatchObject({ statut: 'Terminée', porteur: 'DSI' })
  })
  it('grille : trimestres + « Sans échéance », jalons par cellule ; troncature signalée', () => {
    const d = donneesStrategieExport({ ...source(), t: fr, locale: 'fr', now: NOW })
    expect(d.grille.colonnes).toEqual(['T1 2027', 'T2 2027', 'T3 2027', 'T4 2027', 'Sans échéance'])
    expect(d.grille.lignes[0].axe).toBe('Protéger')
    expect(d.grille.lignes[0].cellules[0].map(c => c.texte)).toEqual(['• Action 8', '» MFA généralisée'])
    expect(d.grille.lignes[0].cellules[4].map(c => c.texte)).toEqual(['• Action 13'])
    expect(d.grille.tronquee).toBeNull()
    const long = donneesStrategieExport({ ...source({ strategie: { ...source().strategie, periodeFin: '2032-12-31T00:00:00.000Z' } }), t: fr, locale: 'fr', now: NOW })
    expect(long.grille.tronquee).toBe('La période couvre 24 trimestres : seuls les 16 premiers sont affichés.')
  })
  it('marqueurs de jalons présents dans WinAnsi (police PDF par défaut)', () => {
    // WinAnsi = Latin-1 (U+0000–U+00FF) + quelques caractères de la plage 0x80–0x9F (•, –, —, …).
    const winAnsiExtra = new Set(['•', '–', '—', '…', '‘', '’', '“', '”', '€', '™'])
    for (const m of Object.values(MARQUEURS)) for (const ch of m) expect(ch.charCodeAt(0) <= 0xff || winAnsiExtra.has(ch)).toBe(true)
  })
  it('cellule bornée à 10 jalons, puis « +N autres » (5 langues)', () => {
    expect(JALONS_PAR_CELLULE).toBe(10)
    const base = source()
    const charge = { ...base, actions: base.actions.map(a => ({ ...a, echeance: '2027-09-01T00:00:00.000Z' })) }
    const d = donneesStrategieExport({ ...charge, t: fr, locale: 'fr', now: NOW })
    const c = d.grille.lignes[0].cellules[2]
    expect(c).toHaveLength(11)
    expect(c[10]).toEqual({ texte: '+4 autres', enRetard: false })
    for (const t of [en, de, es, itL]) {
      const x = donneesStrategieExport({ ...charge, t, locale: 'fr', now: NOW }).grille.lignes[0].cellules[2][10].texte
      expect(x).toMatch(/^\+4 \S/)
    }
  })
  it('PPTX sans évolution : pas de sous-titre « N dernières évolutions »', async () => {
    const d = donneesStrategieExport({ ...source({ evolutions: [] }), t: fr, locale: 'fr', now: NOW })
    const s = await textes(await renderStrategiePptx(d, labelsStrategieExport(fr)))
    expect(s.join()).not.toContain('dernières évolutions')
    expect(s.join()).toContain('Aucune évolution depuis la validation.')
  }, 30000)
  it('historique : 15 dernières évolutions (plus récente d’abord), type traduit, date, justification', () => {
    const d = donneesStrategieExport({ ...source(), t: fr, locale: 'fr', now: NOW })
    expect(d.historique).toHaveLength(15)
    expect(d.historique[0]).toEqual({ type: 'Élément rattaché', date: '20/02/2027', justification: 'Raison 19' })
  })
  it('brouillon non validé : « Non validée » ; période absente', () => {
    const d = donneesStrategieExport({ ...source({ strategie: { ...source().strategie, statut: 'BROUILLON', valideeLe: null, periodeDebut: null, periodeFin: null } }), t: fr, locale: 'fr', now: NOW })
    expect(d.validation).toBe('Non validée')
    expect(d.periode).toBe('Non définie')
  })
  it('libellés : présents dans les 5 langues', () => {
    for (const t of [fr, en, de, es, itL]) {
      const L = labelsStrategieExport(t)
      for (const v of Object.values(L)) expect(typeof v === 'string' ? v.length : 1).toBeGreaterThan(0)
    }
  })
  it('nom de fichier sûr : strategie-<slug>-v<version>.<ext>', () => {
    expect(nomFichierStrategie('Stratégie cyber 2027 / "IT"', 3, 'pptx')).toBe('strategie-cyber-2027-it-v3.pptx')
    expect(nomFichierStrategie('***', 1, 'pdf')).toBe('strategie-v1.pdf')
    expect(nomFichierStrategie('Feuille de route résilience', 2, 'pdf')).toBe('strategie-feuille-de-route-resilience-v2.pdf')
  })
})

async function textes(buf: Buffer) {
  const zip = await JSZip.loadAsync(buf)
  const slides = Object.keys(zip.files).filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]))
  return Promise.all(slides.map(f => zip.files[f].async('string')))
}

describe('renderStrategiePptx', () => {
  it('titre, synthèse, axe (actions paginées au-delà de 12), feuille de route, historique', async () => {
    const d = donneesStrategieExport({ ...source(), t: fr, locale: 'fr', now: NOW })
    const buf = await renderStrategiePptx(d, labelsStrategieExport(fr))
    expect(Buffer.isBuffer(buf)).toBe(true)
    expect(buf.length).toBeGreaterThan(1000)
    const s = await textes(buf)
    expect(s[0]).toContain('Stratégie cyber 2027')
    expect(s[0]).toContain('Validée le 10/01/2027 par Alice Martin')
    expect(s[0]).toContain('CC-4102')
    expect(s[1]).toContain('Synthèse de l’avancement')
    const tout = s.join()
    expect(tout).toContain('Taux de comptes MFA')
    expect(tout).toContain('Action 13')
    expect(tout).toContain('Protéger (suite 2)')
    expect(tout).toContain('Feuille de route')
    expect(tout).toContain('Historique depuis la validation')
    expect(tout).toContain('Raison 19')
  }, 30000)
  it('stratégie vide (aucun axe, aucune évolution) : support généré', async () => {
    const d = donneesStrategieExport({ ...source({ axes: [], actions: [], evolutions: [] }), t: en, locale: 'en', now: NOW })
    const s = await textes(await renderStrategiePptx(d, labelsStrategieExport(en)))
    expect(s.length).toBeGreaterThanOrEqual(4)
  }, 30000)
})

describe('renderStrategiePDF', () => {
  it('produit un PDF ; stratégie vide dans chaque langue sans erreur', async () => {
    const buf = await renderStrategiePDF(donneesStrategieExport({ ...source(), t: fr, locale: 'fr', now: NOW }), labelsStrategieExport(fr))
    expect(buf.subarray(0, 4).toString()).toBe('%PDF')
    for (const t of [fr, en, de, es, itL]) {
      const vide = donneesStrategieExport({ ...source({ axes: [], actions: [], evolutions: [], strategie: { ...source().strategie, referenceInterne: null, identifiantsExternes: null, description: null } }), t, locale: 'fr', now: NOW })
      expect((await renderStrategiePDF(vide, labelsStrategieExport(t))).subarray(0, 4).toString()).toBe('%PDF')
    }
  }, 60000)
})
