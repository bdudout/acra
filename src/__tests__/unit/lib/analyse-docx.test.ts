// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { renderAnalyseDocx } from '../../../lib/analyse-docx'

const analyse = {
  nom: 'Analyse SI hôpital', organisation: 'CHU Démo', secteur: 'Santé', mentionProtection: 'RESTREINTE',
  statut: 'APPROUVE', versionMajeure: 2, versionMineure: 1,
  cadrage: {
    perimetre: 'Système d’information hospitalier et services de soins critiques.',
    valeursMetier: [{ nom: 'Dossier patient' }, { nom: 'Prise de rendez-vous' }],
    biensSupports: [{ nom: 'SGBD' }, { nom: 'Réseau LAN' }],
    socleSecurite: [{ ref: '5.1', statut: 'conforme' }, { ref: '8.8', statut: 'partiel' }],
  },
  sourcesRisque: [{ nom: 'Cybercriminel', categorie: 'CYBERCRIMINEL', pertinence: 3, retenu: true, objectifsVises: [{ nom: 'Rançongiciel' }] }],
  partiesPrenantes: [{ nom: 'Hébergeur', type: 'PRESTATAIRE', exposition: 12, fiabilite: 6 }],
  scenariosStrategiques: [{ nom: 'Chiffrement des serveurs', gravite: 4, vraisemblance: 3, niveauRisque: 12, retenu: true }],
  risques: [
    { nom: 'Indisponibilité des soins', gravite: 4, vraisemblance: 3, niveauRisque: 12, strategie: 'REDUIRE', niveauResiduel: 6 },
    { nom: 'Fuite de données patients', gravite: 4, vraisemblance: 2, niveauRisque: 8, strategie: 'REDUIRE', niveauResiduel: 4 },
  ],
  mesures: [
    { nom: 'Sauvegardes isolées', type: 'PREVENTIVE', priorite: 1, statut: 'EN_COURS', responsable: 'DSI', echeance: '2026-06-01' },
    { nom: 'MFA généralisé', type: 'PREVENTIVE', priorite: 2, statut: 'REALISE', responsable: 'RSSI' },
  ],
  revisions: [{ version: '2.1', createdAt: '2026-07-15', note: 'Révision post-audit' }],
}

describe('renderAnalyseDocx', () => {
  it('produit un Buffer .docx valide (signature ZIP « PK ») en fr et en', async () => {
    for (const loc of ['fr', 'en']) {
      const buf = await renderAnalyseDocx(analyse as Record<string, unknown>, null, loc)
      expect(Buffer.isBuffer(buf)).toBe(true)
      expect(buf.length).toBeGreaterThan(3000)
      expect(buf[0]).toBe(0x50) // P
      expect(buf[1]).toBe(0x4b) // K
    }
  })

  it('ne plante pas sur une analyse vide', async () => {
    const buf = await renderAnalyseDocx({ nom: 'Vide' } as Record<string, unknown>, null, 'fr')
    expect(Buffer.isBuffer(buf)).toBe(true)
    expect(buf.length).toBeGreaterThan(2000)
  })
})

describe('renderAnalyseDocx — matrice des risques', () => {
  async function documentXml(loc: string, data: Record<string, unknown> = analyse as Record<string, unknown>) {
    const JSZip = (await import('jszip')).default
    const buf = await renderAnalyseDocx(data, null, loc)
    return (await (await JSZip.loadAsync(buf)).file('word/document.xml')!.async('string'))
  }
  it('contient la matrice (brute, puis après traitement quand des cotations résiduelles existent) avec les risques Rn placés', async () => {
    const xml = await documentXml('fr')
    expect(xml).toContain('Matrice des risques')
    expect(xml).toContain('Risque brut'); expect(xml).toContain('Après traitement')
    expect(xml).toContain('Gravité →'); expect(xml).toContain('Vraisemblance ↑')
    expect(xml).toContain('R1'); expect(xml).toContain('R2')
    expect(xml).toMatch(/w:fill="[0-9A-F]{6}"/) // cases colorées selon les paliers
  })
  it('sans risque : pas de matrice ; sans cotation résiduelle : une seule matrice', async () => {
    expect(await documentXml('fr', { nom: 'Vide' })).not.toContain('Matrice des risques')
    const xml = await documentXml('fr', { nom: 'X', risques: [{ nom: 'Seul', gravite: 2, vraisemblance: 2, niveauRisque: 4 }] })
    expect(xml).toContain('Matrice des risques'); expect(xml).not.toContain('Après traitement')
  })
  // Fusion visuelle (2026-12-18) : une TERMINE issue d'une approbation s'exporte « Approuvé » ; TERMINE jamais approuvée : « Terminé ».
  it('statut de couverture : TERMINE approuvée → « Approuvé », TERMINE jamais approuvée → « Terminé »', async () => {
    const approuvee = await documentXml('fr', { nom: 'X', statut: 'TERMINE', approuveLe: '2026-12-01T00:00:00.000Z' })
    expect(approuvee).toContain('Statut : Approuvé'); expect(approuvee).not.toContain('Statut : Terminé')
    expect(await documentXml('fr', { nom: 'X', statut: 'TERMINE', approuveLe: null })).toContain('Statut : Terminé')
  })
  it.each([['en', 'Risk matrix'], ['de', 'Risikomatrix'], ['es', 'Matriz de riesgos'], ['it', 'Matrice dei rischi']])('libellés traduits (%s)', async (loc, title) => {
    expect(await documentXml(loc)).toContain(title)
  })
})

describe('renderAnalyseDocx — méthode de l’analyse', () => {
  const direct = { nom: 'Projet X', risques: [{ nom: 'Retard de livraison', gravite: 3, vraisemblance: 3, niveauRisque: 9, strategie: 'REDUIRE' }] }
  async function xml(methode: string | undefined, loc = 'fr') {
    const JSZip = (await import('jszip')).default
    return (await JSZip.loadAsync(await renderAnalyseDocx({ ...direct, methode }, null, loc))).file('word/document.xml')!.async('string')
  }
  it.each([['ISO_27005', 'ISO/IEC 27005:2022'], ['ISO_31000', 'ISO 31000:2018'], ['NIST_800_30', 'NIST SP 800-30'], ['PROJET_360', 'ANALYSE PROJET 360']])('%s : sa méthode en couverture, jamais EBIOS ; les risques y figurent', async (m, libelle) => {
    const x = await xml(m)
    expect(x).toContain(libelle); expect(x).not.toMatch(/ebios/i); expect(x).toContain('Retard de livraison')
    expect(x).not.toContain('Sources de risque')
  })
  it('méthodes générales : pas de « cyber » en couverture', async () => {
    expect(await xml('ISO_31000')).not.toContain('RISQUES CYBER')
    expect(await xml('PROJET_360', 'en')).toContain('ISO 31000:2018')
  })
  it('EBIOS RM reste le défaut', async () => { expect(await xml(undefined)).toContain('EBIOS RISK MANAGER') })
})
