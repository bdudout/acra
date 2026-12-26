// Lot G3b — éditions arrêtées : RAD / RAS (R-RAD), registre d'informations TIC (R-TIC), dossier de comité (R-COM).
import { totauxRisques } from '../../helpers/totaux-risques'
import { describe, expect, it } from 'vitest'
import {
  CODES_ARRETES, estEditionReglementaire, bloquantsRegistreTic, qualiteDe, buildRapportAppetence, buildRapportRegistreTic,
  buildRapportComite, comparerKpis, EditionBloqueeQualite, type RasRadArrete,
} from '@/lib/rapport-arretes'
import { RAPPORT_CODES, rapportsDisponibles, type RapportContenu } from '@/lib/rapport-model'
import { CATALOGUE, frequenceEdition } from '@/lib/rapport-catalogue'
import { FREQUENCES_PLANIFICATION, editionsAPlanifier, masquerContenu, sanitizeRapportsConfig } from '@/lib/rapport-masquage'
import { libelleKpi, titreSection, libelleColonne, type Traducteur } from '@/lib/rapport-render'
import { buildComitePack } from '@/lib/comite-pack'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itLang } from '@/lib/i18n/it'

const periode = { debut: '2026-01-01', fin: '2026-12-31' }
const now = new Date('2027-01-02T05:00:00Z')

const ras: RasRadArrete = {
  global: 'ROUGE',
  modules: { actif: true, registre: true, maturite: true, kri: true },
  appetit: { seuilGlobal: 9, tauxConformite: 80, synthese: { evalues: 10, horsAppetit: 2 }, depassements: [{ intitule: 'Fuite', categorieLabel: 'Cyber', niveauResiduel: 12, seuil: 9, ecart: 3 }], voyant: 'ROUGE' },
  maturite: [{ code: 'ISO27001', nom: 'ISO/IEC 27001:2022', cible: 3, averageCurrent: 2.1, averageTarget: 3, belowTarget: 5, assessed: 20, voyant: 'ORANGE' }],
  kri: { total: 4, alerte: 1, critique: 1, enAlerte: [{ intitule: 'Correctifs', statut: 'CRITIQUE', valeur: 40, unite: '%' }], voyant: 'ROUGE' },
}

const arr = (o: Record<string, unknown> = {}) => ({
  id: 'a1', reference: 'C-1', prestataireNom: 'Hébergeur', identifiant: 'LEI1', pays: 'FR', typeService: 'CLOUD', fonctionSupportee: 'Paiements',
  criticite: 'CRITIQUE', dateDebut: new Date('2025-01-01'), dateFin: null, paysDonnees: 'FR', sousTraitance: false,
  strategieSortie: 'Bascule', prestataireAlternatif: null, strategieSortieTesteeLe: null, statutQualite: 'VALIDE', contestee: false, ...o,
}) as Parameters<typeof buildRapportRegistreTic>[0][number]

const kpi = (c: RapportContenu, section: string, cle: string) => {
  const s = c.sections.find(x => x.id === section)!
  for (const b of s.blocs) if (b.type === 'kpis') { const k = b.items.find(i => i.cle === cle); if (k) return k }
  return undefined
}

describe('codes et disponibilité', () => {
  it('les trois codes arrêtés existent, R-TIC seul réglementaire', () => {
    for (const c of CODES_ARRETES) expect(RAPPORT_CODES).toContain(c)
    expect(estEditionReglementaire('R-TIC')).toBe(true)
    expect(estEditionReglementaire('R-RAD')).toBe(false)
    expect(estEditionReglementaire('R-COM')).toBe(false)
  })
  it('module adéquat : appétence, registre des risques, réglementaire', () => {
    const codes = (m: Parameters<typeof rapportsDisponibles>[0]) => rapportsDisponibles({ rapportsGrcActive: true, ...m }).map(r => r.code)
    expect(codes({ appetenceActive: true, kriActive: true })).toContain('R-RAD')
    expect(codes({ appetenceActive: true })).not.toContain('R-RAD')
    expect(codes({ kriActive: true })).not.toContain('R-RAD')
    expect(codes({ registreRisquesActive: true })).toContain('R-COM')
    expect(codes({ reglementaireActive: true })).toContain('R-TIC')
    expect(codes({ incidentsActive: true })).not.toContain('R-TIC')
  })
  it('catalogue : COMITE-PACK, APPETENCE-EXPORT, REGISTRE-TIC reliés par editionCode, sans entrée en double', () => {
    expect(CATALOGUE.find(e => e.code === 'COMITE-PACK')!.editionCode).toBe('R-COM')
    expect(CATALOGUE.find(e => e.code === 'APPETENCE-EXPORT')!.editionCode).toBe('R-RAD')
    expect(CATALOGUE.find(e => e.code === 'REGISTRE-TIC')!.editionCode).toBe('R-TIC')
    for (const c of CODES_ARRETES) expect(CATALOGUE.filter(e => e.editionCode === c)).toHaveLength(1)
  })
  it('fréquence d\'une édition = fréquence effective de son entrée de catalogue', () => {
    expect(frequenceEdition('R-TIC', {})).toBe('ANNUEL')
    expect(frequenceEdition('R-COM', {})).toBe('TRIMESTRIEL')
    expect(frequenceEdition('R-RAD', {})).toBe('MENSUEL')
    expect(frequenceEdition('R-COM', { 'COMITE-PACK': 'MENSUEL' })).toBe('MENSUEL')
    expect(frequenceEdition('R-INC-1', {})).toBe('MENSUEL')
  })
})

describe('planification annuelle et fréquence par défaut', () => {
  it('ANNUEL : en janvier, année précédente ; jamais les autres mois', () => {
    expect(FREQUENCES_PLANIFICATION).toContain('ANNUEL')
    const pl = [{ code: 'R-TIC' as const, frequence: 'ANNUEL' as const }]
    expect(editionsAPlanifier(pl, [], now)).toEqual([{ code: 'R-TIC', periode: { debut: '2026-01-01', fin: '2026-12-31' } }])
    expect(editionsAPlanifier(pl, [], new Date('2026-04-02T05:00:00Z'))).toEqual([])
    expect(editionsAPlanifier(pl, [{ code: 'R-TIC', debut: '2026-01-01', fin: '2026-12-31' }], now)).toEqual([])
  })
  it('sans fréquence précisée : fréquence effective du catalogue (surcharge de l\'org comprise)', () => {
    expect(sanitizeRapportsConfig({ planifies: [{ code: 'R-TIC' }, { code: 'R-COM' }] }).planifies)
      .toEqual([{ code: 'R-TIC', frequence: 'ANNUEL' }, { code: 'R-COM', frequence: 'TRIMESTRIEL' }])
    expect(sanitizeRapportsConfig({ planifies: [{ code: 'R-COM' }], frequences: { 'COMITE-PACK': 'MENSUEL' } }).planifies)
      .toEqual([{ code: 'R-COM', frequence: 'MENSUEL' }])
    // Fréquence non planifiable (à la demande) : pas de planification.
    expect(sanitizeRapportsConfig({ planifies: [{ code: 'R-COM' }], frequences: { 'COMITE-PACK': 'A_LA_DEMANDE' } }).planifies).toEqual([])
  })
})

describe('qualité', () => {
  it('qualiteDe : part non validée, statut inconnu compté en brouillon', () => {
    expect(qualiteDe([{ statutQualite: 'VALIDE', contestee: false }, { statutQualite: 'BROUILLON', contestee: true }, { statutQualite: 'xx', contestee: false }, { statutQualite: null, contestee: false }]))
      .toEqual({ total: 4, brouillon: 3, valide: 1, valide4yeux: 0, contestees: 1, pourcentBrouillon: 75 })
  })
  it('R-TIC : brouillon et contesté bloquent, avec un lien vers la fiche ; quatre yeux exige VALIDE_4_YEUX', () => {
    const rows = [arr({ id: 'a1', statutQualite: 'BROUILLON' }), arr({ id: 'a2', contestee: true }), arr({ id: 'a3' }), arr({ id: 'a4', statutQualite: 'VALIDE_4_YEUX' })]
    expect(bloquantsRegistreTic(rows, false)).toEqual([
      { id: 'a1', type: 'CONTRAT_TIC', libelle: 'C-1 — Hébergeur', raison: 'non_valide', href: '/registre-tic#contrat-a1' },
      { id: 'a2', type: 'CONTRAT_TIC', libelle: 'C-1 — Hébergeur', raison: 'contestee', href: '/registre-tic#contrat-a2' },
    ])
    expect(bloquantsRegistreTic(rows, true).map(b => [b.id, b.raison])).toEqual([['a1', 'non_valide_4_yeux'], ['a2', 'contestee'], ['a3', 'non_valide_4_yeux']])
    expect(bloquantsRegistreTic([arr()], false)).toEqual([])
  })
  it('lien encodé (id quelconque)', () => {
    expect(bloquantsRegistreTic([arr({ id: 'a b', statutQualite: 'BROUILLON' })], false)[0].href).toBe('/registre-tic#contrat-a%20b')
  })
})

describe('constructeurs', () => {
  it('R-RAD : KPI appétit, maturité, KRI, voyants, dépassements ; qualité embarquée', () => {
    const q = qualiteDe([{ statutQualite: 'BROUILLON', contestee: false }])
    const c = buildRapportAppetence(ras, periode, now, q)
    expect(c).toMatchObject({ code: 'R-RAD', periode, genereLe: now.toISOString(), qualite: q })
    expect(kpi(c, 'rad_appetit', 'rad.horsAppetit')).toEqual({ cle: 'rad.horsAppetit', valeur: 2, alerte: true })
    expect(kpi(c, 'rad_appetit', 'rad.tauxConformite')).toMatchObject({ valeur: 80, unite: 'pct' })
    expect(kpi(c, 'rad_kri', 'rad.kriCritique')).toMatchObject({ valeur: 1, alerte: true })
    expect(kpi(c, 'rad_maturite', 'rad.sousCible')).toMatchObject({ valeur: 5 })
    const synth = c.sections.find(s => s.id === 'rad_synthese')!.blocs[0]
    expect(synth.type === 'tableau' && synth.lignes[0]).toEqual([{ k: 'rapports.sectionsArr.global' }, { k: 'appetence.voyants.ROUGE' }])
    const dep = c.sections.find(s => s.id === 'rad_appetit')!.blocs.find(b => b.type === 'tableau')!
    expect(dep.type === 'tableau' && dep.lignes).toEqual([['Fuite', 'Cyber', 12, 9, 3]])
  })
  it('R-RAD : modules inactifs → sections omises', () => {
    const c = buildRapportAppetence({ ...ras, modules: { actif: true, registre: false, maturite: false, kri: true }, appetit: null, maturite: [] }, periode, now)
    expect(c.sections.map(s => s.id)).toEqual(['rad_synthese', 'rad_kri'])
    expect(c.qualite).toBeUndefined()
  })
  it('R-TIC : synthèse, complétude, registre figé avec libellés du registre et référence DORA', () => {
    const c = buildRapportRegistreTic([arr(), arr({ id: 'a2', reference: 'C-2', criticite: 'NON_CRITIQUE', identifiant: null, sousTraitance: true })], periode, now)
    expect(c.code).toBe('R-TIC')
    expect(kpi(c, 'tic_synthese', 'tic.arrangements')).toMatchObject({ valeur: 2 })
    expect(kpi(c, 'tic_synthese', 'tic.critiques')).toMatchObject({ valeur: 1 })
    expect(kpi(c, 'tic_synthese', 'tic.sousTraitance')).toMatchObject({ valeur: 1 })
    expect(kpi(c, 'tic_synthese', 'tic.completude')).toMatchObject({ unite: 'pct' })
    const reg = c.sections.find(s => s.id === 'tic_registre')!
    expect(reg.blocs[0]).toEqual({ type: 'texte', cle: 'rapports.texteArr.ticReference' })
    const t = reg.blocs[1]
    expect(t.type).toBe('tableau')
    if (t.type !== 'tableau') return
    expect(t.colonnes[0]).toBe('registreTic.champ.reference')
    expect(t.lignes[0]).toEqual(['C-1', 'Hébergeur', 'LEI1', 'FR', { k: 'registreTic.typeOpt.CLOUD' }, 'Paiements', { k: 'registreTic.criticiteOpt.CRITIQUE' }, '2025-01-01', '', 'FR', { k: 'rapports.colsArr.non' }, { k: 'registreTic.complet' }])
  })
  it('R-COM : sections du dossier, valeurs « % » converties, points d\'attention', () => {
    const pack = buildComitePack('RISQUES', { risques: totauxRisques({ total: 10, eleve: 2, moyen: 3, faible: 5, nonCote: 0 }), actions: { total: 4, faits: 1, enRetard: 1, tauxAvancement: 25 }, appetit: { horsAppetit: 1, dansAppetit: 9, evalues: 10 } },
      { risques: true, appetit: true, incidents: false, controles: false, audit: false, regulateur: false, kri: false, dora: false })
    const c = buildRapportComite(pack, periode, now, undefined, 'EUR')
    expect(c.code).toBe('R-COM')
    expect(c.sections.map(s => s.id)).toEqual(['com_risques', 'com_appetit', 'com_points'])
    expect(kpi(c, 'com_risques', 'com.avancement')).toEqual({ cle: 'com.avancement', valeur: 25, unite: 'pct' })
    expect(kpi(c, 'com_risques', 'com.niveau3')).toMatchObject({ valeur: 2, alerte: true, paliers: ['Majeur'] })
    const pts = c.sections.find(s => s.id === 'com_points')!.blocs[0]
    expect(pts.type === 'tableau' && pts.lignes).toEqual([[{ k: 'rapports.kpisArr.comPoints.horsAppetit' }, 1], [{ k: 'rapports.kpisArr.comPoints.actionsEnRetard' }, 1]])
  })
})

describe('comparerKpis (N vs N-1)', () => {
  const contenu = (items: { cle: string; valeur: number | string }[], id = 's'): RapportContenu => ({ code: 'R-COM', periode, genereLe: '', deviseReference: 'EUR', sections: [{ id, blocs: [{ type: 'kpis', items }] }] })
  it('delta par clé (section.cle), numériques présents des deux côtés seulement', () => {
    const n = contenu([{ cle: 'a', valeur: 5 }, { cle: 'b', valeur: 2 }, { cle: 'c', valeur: 'ROUGE' }, { cle: 'd', valeur: 1 }])
    const n1 = contenu([{ cle: 'a', valeur: 3 }, { cle: 'b', valeur: 2 }, { cle: 'c', valeur: 'VERT' }])
    expect(comparerKpis(n, n1)).toEqual({ 's.a': { actuel: 5, precedent: 3, delta: 2 }, 's.b': { actuel: 2, precedent: 2, delta: 0 } })
  })
  it('sans édition précédente : aucun delta', () => {
    expect(comparerKpis(contenu([{ cle: 'a', valeur: 1 }]), null)).toEqual({})
  })
  it('arrondi à 2 décimales', () => {
    expect(comparerKpis(contenu([{ cle: 'a', valeur: 0.3 }]), contenu([{ cle: 'a', valeur: 0.1 }]))['s.a'].delta).toBe(0.2)
  })
})

describe('i18n ×5 : sections, KPI et colonnes des éditions arrêtées', () => {
  const pack = buildComitePack('RISQUES', {
    risques: totauxRisques({ total: 1, eleve: 1, moyen: 0, faible: 0, nonCote: 0 }), actions: { total: 1, faits: 0, enRetard: 1, tauxAvancement: 0 }, appetit: { horsAppetit: 1, dansAppetit: 0, evalues: 1 },
    incidents: { total: 1, ouverts: 1, perteNette: 10, aQualifier: 1 }, controles: { tauxConformite: 50, anomalies: 1 }, audit: { critiques: 1, recosEnRetard: 1 },
    regulateur: { echues: 1, sous30j: 1 }, kri: { enAlerte: 1, critique: 1 }, dora: { majeurs: 1, evalues: 1 },
  }, { risques: true, appetit: true, incidents: true, controles: true, audit: true, regulateur: true, kri: true, dora: true })
  const contenus = [buildRapportAppetence(ras, periode, now), buildRapportRegistreTic([arr()], periode, now), buildRapportComite(pack, periode, now)]
  for (const [nom, t] of [['fr', fr], ['en', en], ['de', de], ['es', es], ['it', itLang]] as const) {
    it(nom, () => {
      const tr: Traducteur = key => key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], t) as string | undefined
      const r = t.rapports as unknown as Record<string, Record<string, unknown>>
      for (const c of CODES_ARRETES) expect((r.catalogue[c] as { titre?: string })?.titre, c).toBeTruthy()
      expect(r.errors.edition_bloquee_qualite).toBeTruthy()
      expect((r.planifFreq as Record<string, string>).ANNUEL).toBeTruthy()
      expect(tr('rapports.qualiteArr.part')).toBeTruthy()
      expect(tr('rapports.deltaArr')).toBeTruthy()
      for (const c of contenus) for (const s of c.sections) {
        expect(titreSection(s.id, tr), s.id).not.toBe(s.id)
        for (const b of s.blocs) {
          if (b.type === 'kpis') for (const k of b.items) expect(libelleKpi(k.cle, tr, k.paliers), k.cle).not.toBe(k.cle)
          if (b.type === 'texte') expect(tr(b.cle), b.cle).toBeTruthy()
          if (b.type === 'tableau') {
            for (const col of b.colonnes) expect(libelleColonne(col, tr), col).not.toBe(col)
            for (const l of b.lignes) for (const cell of l) if (cell && typeof cell === 'object') expect(tr(cell.k), cell.k).toBeTruthy()
          }
        }
      }
    })
  }
})

// ─── Corrections de relecture G3b ───
describe('relecture G3b', () => {
  it('R-TIC : date d\'arrêté explicite (état du registre à cette date)', () => {
    const c = buildRapportRegistreTic([arr()], periode, now)
    expect(kpi(c, 'tic_synthese', 'tic.dateArrete')).toEqual({ cle: 'tic.dateArrete', valeur: '2027-01-02' })
    expect(c.sections.find(s => s.id === 'tic_synthese')!.blocs[0]).toEqual({ type: 'texte', cle: 'rapports.texteArr.ticEtatAu' })
  })
  it('EditionBloqueeQualite porte la liste et un code stable', () => {
    const e = new EditionBloqueeQualite([{ id: 'a1', type: 'CONTRAT_TIC', raison: 'non_valide', href: '/registre-tic#contrat-a1' }])
    expect(e).toBeInstanceOf(Error)
    expect(e.code).toBe('edition_bloquee_qualite')
    expect(e.bloquants).toHaveLength(1)
  })
  it('planification : une édition réglementaire manquante est rattrapée tous les jours ; les autres restent dans la fenêtre du 1er au 3', () => {
    const pl = [{ code: 'R-TIC' as const, frequence: 'ANNUEL' as const }, { code: 'R-COM' as const, frequence: 'TRIMESTRIEL' as const }]
    const juin = new Date('2027-06-15T05:00:00Z')
    expect(editionsAPlanifier(pl, [], juin, { rattrapables: new Set(['R-TIC']) })).toEqual([{ code: 'R-TIC', periode: { debut: '2026-01-01', fin: '2026-12-31' } }])
    expect(editionsAPlanifier(pl, [{ code: 'R-TIC', debut: '2026-01-01', fin: '2026-12-31' }], juin, { rattrapables: new Set(['R-TIC']) })).toEqual([])
    expect(editionsAPlanifier(pl, [], juin)).toEqual([])
  })
})

describe('masquage des colonnes identifiantes des éditions arrêtées', () => {
  it('risques, KRI et prestataires du registre pseudonymisés', () => {
    const c = masquerContenu(buildRapportAppetence(ras, periode, now))
    const dep = c.sections.find(s => s.id === 'rad_appetit')!.blocs.find(b => b.type === 'tableau')!
    expect(dep.type === 'tableau' && dep.lignes[0][0]).toBe('#1')
    const kri = c.sections.find(s => s.id === 'rad_kri')!.blocs.find(b => b.type === 'tableau')!
    expect(kri.type === 'tableau' && kri.lignes[0][0]).toBe('#1')
    const tic = masquerContenu(buildRapportRegistreTic([arr()], periode, now)).sections.find(s => s.id === 'tic_registre')!.blocs[1]
    expect(tic.type === 'tableau' && tic.lignes[0].slice(0, 3)).toEqual(['#1', '#1', '#1'])
  })
})
