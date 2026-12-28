// @vitest-environment jsdom
// Refonte 2026-12-26, vues 44, 45 et 70 (/configuration). Liste de contrôle : chaque option, interrupteur et bloc reste présent,
// avec son verrou (politique d'instance ou dépendance) et sa condition de module ; sections repliées au contenu monté ;
// échelles : verrou expliqué, droit d'enregistrement réel, matrice et légende complètes à 4 et 5 niveaux.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itLang } from '@/lib/i18n/it'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr', setLocale: vi.fn() }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/configuration' }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'u1', role: 'ADMIN', email: 'a@b.c' } }, status: 'authenticated' }) }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))

const f = fr.features
type Option = { champ: string; titre: string; module?: string; menu: string }
/** Contenu complet de l'écran 45 : champ enregistré, titre affiché, module gouverné par l'instance, menu de rangement. */
const OPTIONS: Option[] = [
  { champ: 'strategieActive', titre: f.strategieTitle, module: 'strategie', menu: fr.nav.grpPilotage },
  { champ: 'strategieCadreFige', titre: f.strategieCadreFigeTitle, menu: fr.nav.grpPilotage },
  { champ: 'kriActive', titre: f.kriTitle, module: 'kri', menu: fr.nav.grpPilotage },
  { champ: 'appetenceActive', titre: f.appetenceTitle, module: 'appetence', menu: fr.nav.grpPilotage },
  { champ: 'qualificationActive', titre: f.qualificationTitle, menu: fr.nav.grpAnalyses },
  { champ: 'qualificationObligatoire', titre: f.qualificationObligTitle, menu: fr.nav.grpAnalyses },
  { champ: 'conseilsAteliersActive', titre: f.conseilsTitle, menu: fr.nav.grpAnalyses },
  { champ: 'acceptationRisquesActive', titre: f.acceptationRisquesTitle, menu: fr.nav.grpAnalyses },
  { champ: 'gelApresAcceptationActive', titre: f.gelApresAcceptationTitle, menu: fr.nav.grpAnalyses },
  { champ: 'interdireAutoApprobation', titre: f.interdireAutoApprobationTitle, menu: fr.nav.grpAnalyses },
  { champ: 'projets360Active', titre: f.projets360Title, module: 'projets360', menu: fr.nav.grpAnalyses },
  { champ: 'registreRisquesActive', titre: f.registreRisquesTitle, module: 'registreRisques', menu: fr.nav.grpRegistre },
  { champ: 'adminValideurRisquesActive', titre: f.adminValideurRisquesTitle, module: 'adminValideurRisques', menu: fr.nav.grpRegistre },
  { champ: 'campagnesRcsaActive', titre: f.campagnesRcsaTitle, module: 'campagnesRcsa', menu: fr.nav.grpRegistre },
  { champ: 'incidentsActive', titre: f.incidentsTitle, module: 'incidents', menu: fr.nav.grpRegistre },
  { champ: 'registreIaActive', titre: f.registreIaTitle, module: 'registreIa', menu: fr.nav.grpRegistre },
  { champ: 'ropaSousTraitantActive', titre: f.ropaSousTraitantTitle, module: 'ropaSousTraitant', menu: fr.nav.grpRegistre },
  { champ: 'controlePermanentActive', titre: f.controlePermanentTitle, module: 'controlePermanent', menu: fr.nav.grpControleAudit },
  { champ: 'auditInterneActive', titre: f.auditInterneTitle, module: 'auditInterne', menu: fr.nav.grpControleAudit },
  { champ: 'conformiteActive', titre: f.conformiteTitle, menu: fr.nav.grpConformite },
  { champ: 'profilsOperationnelsActive', titre: f.profilsOperationnelsTitle, module: 'profilsOperationnels', menu: fr.nav.grpConformite },
  { champ: 'homologationsActive', titre: f.homologationsTitle, module: 'homologations', menu: fr.nav.grpConformite },
  { champ: 'soaLectureSeuleActive', titre: f.soaLectureSeuleTitle, module: 'soaLectureSeule', menu: fr.nav.grpConformite },
  { champ: 'nis2Active', titre: f.nis2Title, module: 'nis2', menu: fr.nav.grpConformite },
  { champ: 'reglementaireActive', titre: f.reglementaireTitle, module: 'reglementaire', menu: fr.nav.grpReglementaire },
  { champ: 'rapportsGrcActive', titre: f.rapportsGrcTitle, module: 'rapportsGrc', menu: fr.nav.grpReglementaire },
  { champ: 'petiteStructure', titre: f.petiteStructureTitle, menu: f.groupeGeneral },
  { champ: 'secondeLigneActive', titre: f.secondeLigneTitle, module: 'secondeLigne', menu: f.groupeGeneral },
  { champ: 'auditeurHorsDefinition', titre: f.auditeurHorsDefinitionTitle, menu: f.groupeGeneral },
  { champ: 'memeValideurDeuxNiveauxActive', titre: f.memeValideurDeuxNiveauxTitle, module: 'memeValideurDeuxNiveaux', menu: f.groupeGeneral },
  { champ: 'mcpActive', titre: f.mcpTitle, menu: f.groupeGeneral },
]
/** Tout actif et rien de verrouillé (2ᵉ ligne inactive : l'option « auditeur » en dépend). */
const TOUT = { ...Object.fromEntries(OPTIONS.map(o => [o.champ, true])), secondeLigneActive: false, derogationsActive: true, taxonomieRisques: [], secteursMasques: [], quatreYeuxNiveau: 'LIMITE', conformiteSnapshotMode: 'AUTO' }

let reponses: Record<string, unknown> = {}
const fetchMock = vi.fn(async (u: string, init?: RequestInit) => {
  const corps = init?.method === 'PUT' ? {} : reponses[String(u).split('?')[0]] ?? {}
  return new Response(JSON.stringify(corps), { status: 200, headers: { 'content-type': 'application/json' } })
})
beforeEach(() => { fetchMock.mockClear(); vi.stubGlobal('fetch', fetchMock) })
afterEach(() => { cleanup(); window.history.replaceState(null, '', '/') })

async function rendre({ section = 'options', role = 'ADMIN', org = TOUT as Record<string, unknown>, echelles = {} as Record<string, unknown> } = {}) {
  reponses = {
    '/api/org/active': { activeOrgId: 'o1', activeRole: role }, '/api/admin/organization-config': org, '/api/configuration': echelles,
    '/api/catalogue-suggestions/sectors': { available: ['SANTE', 'FINANCE'], sectors: ['SANTE'] },
  }
  window.history.replaceState(null, '', `/configuration?section=${section}`)
  const { default: Page } = await import('@/app/configuration/page')
  const vue = render(<Page />)
  await act(async () => { await new Promise(r => setTimeout(r, 50)) })
  return vue
}
const inter = (titre: string) => screen.getByRole('switch', { name: titre, hidden: true })
const entete = (nom: string | RegExp) => screen.getAllByRole('button', { name: nom, hidden: true }).find(b => b.hasAttribute('aria-expanded'))!
const puts = () => fetchMock.mock.calls.filter(c => c[1]?.method === 'PUT').map(c => JSON.parse(String(c[1]!.body)))

describe('45 — chaque option est présente', () => {
  it('tous les interrupteurs, actifs et modifiables, plus les deux choix des plans privés', async () => {
    await rendre()
    for (const o of OPTIONS) {
      const s = inter(o.titre)
      expect(s, o.champ).toBeEnabled()
      expect(s.getAttribute('aria-checked'), o.champ).toBe(String(o.champ !== 'secondeLigneActive'))
    }
    const plans = screen.getByRole('radiogroup', { name: f.plansPrivesSecondeLigneTitle, hidden: true })
    expect(within(plans).getAllByRole('radio', { hidden: true })).toHaveLength(2)
    const accord = screen.getByRole('radiogroup', { name: fr.plansActions.accord.titre, hidden: true })
    expect(within(accord).getByRole('radio', { name: fr.plansActions.accord.non, hidden: true })).toBeChecked()
    fireEvent.click(within(accord).getByRole('radio', { name: fr.plansActions.accord.oui, hidden: true }))
    await waitFor(() => expect(puts()).toEqual([{ ajustementsAccordPorteurActive: true }]))
  })

  it('rangées sous leur menu, dans l’ordre de la navigation, repliées avec un résumé', async () => {
    await rendre()
    const menus = [...new Set(OPTIONS.map(o => o.menu))]
    const boutons = menus.map(m => entete(m))
    boutons.forEach(b => expect(b).toHaveAttribute('aria-expanded', 'false'))
    for (let i = 1; i < boutons.length; i++) expect(boutons[i - 1].compareDocumentPosition(boutons[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    for (const o of OPTIONS) {
      const sect = entete(o.menu).closest('section')!
      expect(sect.contains(inter(o.titre)), o.champ).toBe(true)
    }
    const general = entete(f.groupeGeneral).closest('section')!
    // Le résumé donne le nombre d'options activées et nomme les options : on retrouve « MCP » sans tout ouvrir.
    expect(general).toHaveTextContent(f.resumeActives.replace('{n}', '4').replace('{total}', '5'))
    expect([...general.querySelectorAll('p, span')].some(x => !x.closest('[hidden]') && x.textContent?.includes(f.mcpTitle))).toBe(true)
  })

  it('un interrupteur enregistre aussitôt, sans autre champ', async () => {
    await rendre()
    fireEvent.click(entete(fr.nav.grpRegistre))
    fireEvent.click(screen.getByRole('switch', { name: f.incidentsTitle }))
    await waitFor(() => expect(puts()).toEqual([{ incidentsActive: false }]))
  })

  it('erreur d’enregistrement : annoncée et valeur rétablie', async () => {
    await rendre()
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'module_impose_instance' }), { status: 409 }))
    fireEvent.click(inter(f.incidentsTitle))
    expect(await screen.findByRole('alert')).toHaveTextContent(f.moduleImposeInstance)
    expect(inter(f.incidentsTitle)).toHaveAttribute('aria-checked', 'true')
  })
})

describe('45 — verrous', () => {
  it.each([['FORCE_ON', f.moduleForcedOn], ['FORCE_OFF', f.moduleForcedOff]])('politique d’instance %s : verrouillé et expliqué, les autres restent modifiables', async (etat, phrase) => {
    const gouvernes = OPTIONS.filter(o => o.module)
    await rendre({ org: { ...TOUT, modulesPolicy: Object.fromEntries([...gouvernes.map(o => [o.module!, etat]), ['plansPrivesSecondeLigne', etat], ['ajustementsAccordPorteur', etat], ['quatreYeux', etat]]) } })
    for (const o of gouvernes) {
      expect(inter(o.titre), o.champ).toBeDisabled()
      expect(inter(o.titre), o.champ).toHaveAccessibleDescription(phrase)
    }
    for (const o of OPTIONS.filter(x => !x.module && x.champ !== 'strategieCadreFige')) expect(inter(o.titre), o.champ).toBeEnabled()
    screen.getAllByRole('radio', { hidden: true }).filter(r => ['plansPrivesSecondeLigneActive', 'ajustementsAccordPorteurActive', 'quatreYeuxNiveau'].includes((r as HTMLInputElement).name)).forEach(r => expect(r).toBeDisabled())
    expect(entete(f.quatreYeuxTitle).closest('section')).toHaveTextContent(phrase)
  })

  it('dépendance non satisfaite : verrouillé, avec l’option dont il dépend', async () => {
    await rendre({ org: { ...TOUT, qualificationActive: false, acceptationRisquesActive: false, registreRisquesActive: false, kriActive: false, profilsOperationnelsActive: false, secondeLigneActive: true } })
    const attendu: [string, string][] = [
      [f.qualificationObligTitle, f.qualificationObligRequires],
      [f.gelApresAcceptationTitle, f.acceptationRisquesTitle],
      [f.campagnesRcsaTitle, f.registreRisquesTitle],
      [f.appetenceTitle, f.kriTitle],
      [f.auditeurHorsDefinitionTitle, f.secondeLigneTitle],
    ]
    for (const [titre, raison] of attendu) {
      const s = inter(titre)
      expect(s, titre).toBeDisabled()
      expect(s, titre).toHaveAttribute('aria-checked', 'false')
      expect(s.getAttribute('aria-describedby'), titre).toBeTruthy()
      expect(document.getElementById(s.getAttribute('aria-describedby')!), titre).toHaveTextContent(raison)
    }
  })
})

describe('45 — blocs de réglages', () => {
  const TOUJOURS = [f.quatreYeuxTitle, f.optionsGolden.titre, f.derogationsTitle, f.archivageTitle, fr.secteursMasques.title, fr.patternsArchi.title, fr.config.entitesTitle, fr.config.impactsTitle, fr.config.refsTitle, fr.config.strategiesTitle, fr.sectorSettings.title]
  const SELON_MODULE: [string, Record<string, unknown>][] = [
    [fr.planification.titre, { auditInterneActive: false, controlePermanentActive: false }],
    [fr.taxonomie.sectionTitle, { registreRisquesActive: false }],
    [fr.confOptions.sectionTitle, { conformiteActive: false }],
    [fr.qualifEditor.sectionTitle, { qualificationActive: false }],
  ]
  it('tous présents, chacun dans une seule section, repliés, contenu monté', async () => {
    const PAR_SECTION: Record<string, string[]> = {
      secteurs: [fr.secteursMasques.title, fr.patternsArchi.title],
      listes: [fr.config.refsTitle, fr.config.impactsTitle, fr.config.strategiesTitle, fr.config.entitesTitle, fr.taxonomie.sectionTitle],
    }
    const listes = Object.values(PAR_SECTION).flat()
    for (const [section, titres] of Object.entries(PAR_SECTION)) {
      await rendre({ section })
      for (const titre of titres) expect(entete(titre), titre).toHaveAttribute('aria-expanded', 'false')
      for (const b of section === 'listes' ? [fr.config.entitesSave, fr.config.sectionSave, fr.config.strategiesSave] : [fr.sectorSettings.save]) expect(screen.getAllByRole('button', { name: b, hidden: true }).length, b).toBeGreaterThan(0)
      cleanup()
    }
    const { container } = await rendre()
    for (const titre of [...TOUJOURS, ...SELON_MODULE.map(x => x[0])].filter(x => !listes.includes(x) && x !== fr.sectorSettings.title)) expect(entete(titre), titre).toHaveAttribute('aria-expanded', 'false')
    for (const titre of listes) expect(screen.queryAllByRole('button', { name: titre, hidden: true }), titre).toHaveLength(0)
    for (const h of ['/configuration/entites', '/configuration/personnalisation']) expect(container.querySelector(`nav a[href="${h}"]`), h).toBeTruthy()
    // Quatre yeux : 3 niveaux, actions couvertes (mode limité), validation systématique.
    expect(container.querySelectorAll('input[name="quatreYeuxNiveau"]')).toHaveLength(3)
    expect(screen.getByText(f.quatreYeuxActionsLabel)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: new RegExp(`^${f.validationAnalyseSystematiqueTitle}`), hidden: true })).toBeInTheDocument()
    // Dérogations : activation, circuit, double regard, tri du catalogue, trois durées.
    expect(inter(f.derogationsTitle)).toHaveAttribute('aria-checked', 'true')
    expect(container.querySelectorAll('input[name="derogWf"]')).toHaveLength(3)
    for (const l of [f.derogationDoubleRegardLabel, f.derogationSortCatalogueLabel, f.derogationDureeLabel, f.derogationAlerteLabel, f.derogationDureeMaxLabel, f.archivageAnneesLabel, fr.confOptions.niveauLabel, fr.confOptions.snapshotLabel, fr.confOptions.periodeLabel]) expect(screen.getByLabelText(l), l).toBeInTheDocument()
  })
  it.each(SELON_MODULE)('« %s » disparaît avec son module', async (titre, off) => {
    await rendre({ section: titre === fr.taxonomie.sectionTitle ? 'listes' : 'options', org: { ...TOUT, ...off } })
    expect(screen.queryAllByRole('button', { name: titre, hidden: true })).toHaveLength(0)
  })
  it('« Figer le cadre » suit la stratégie ; paramètres de dérogation masqués si désactivées', async () => {
    const { container } = await rendre({ org: { ...TOUT, strategieActive: false, derogationsActive: false } })
    expect(screen.queryByRole('switch', { name: f.strategieCadreFigeTitle, hidden: true })).toBeNull()
    expect(container.querySelectorAll('input[name="derogWf"]')).toHaveLength(0)
    // Sous « Conformité » : l'interrupteur des dérogations est accessible sans ouvrir leurs réglages.
    fireEvent.click(entete(fr.nav.grpConformite))
    expect(screen.getByRole('switch', { name: f.derogationsTitle })).toBeEnabled()
  })
  it('replier ne perd pas une saisie', async () => {
    await rendre({ section: 'listes' })
    const b = entete(fr.config.entitesTitle)
    fireEvent.click(b)
    const champ = screen.getByRole('textbox', { name: fr.config.entitesPh })
    fireEvent.change(champ, { target: { value: 'DSI' } })
    fireEvent.click(b); fireEvent.click(b)
    expect(screen.getByRole('textbox', { name: fr.config.entitesPh })).toHaveValue('DSI')
  })
  it('l’ancre #conformite-config ouvre sa section', async () => {
    reponses = {}
    window.location.hash = ''
    await rendre()
    const lien = document.createElement('a'); lien.href = '#conformite-config'; document.body.append(lien)
    act(() => { lien.click() })
    expect(entete(fr.confOptions.sectionTitle)).toHaveAttribute('aria-expanded', 'true')
    lien.remove()
  })
  it('sans le droit d’administrer : ni onglet, ni interrupteur, ni bloc', async () => {
    await rendre({ role: 'ANALYSTE' })
    expect(screen.queryByRole('link', { name: fr.parametres.entrees.modules.nom })).toBeNull()
    expect(screen.queryAllByRole('switch', { hidden: true })).toHaveLength(0)
    for (const titre of TOUJOURS) expect(screen.queryAllByRole('button', { name: titre, hidden: true }), titre).toHaveLength(0)
  })
})

describe('44 / 70 — échelles et matrice', () => {
  const ECHELLE = (n: number, prefixe: string) => Array.from({ length: n }, (_, i) => ({ niveau: i + 1, label: `${prefixe} ${i + 1}`, description: `Description ${prefixe} ${i + 1}`, couleur: '#ef4444' }))
  const DONNEES = (n: number) => ({ nbNiveaux: n, echelleGravite: ECHELLE(n, 'Grav'), echelleVraisemblance: ECHELLE(n, 'Vrai'), seuilsMatrice: [{ scoreMin: 1, scoreMax: 11, label: 'Bas', couleur: '#22c55e' }, { scoreMin: 12, scoreMax: 25, label: 'Haut', couleur: '#ef4444' }], matriceMode: 'QUANTITATIVE' })

  it.each([4, 5])('aperçu à %i niveaux : tous les scores, légende et rappels complets', async (n) => {
    await rendre({ section: 'echelles', echelles: DONNEES(n) })
    fireEvent.click(screen.getByRole('button', { name: fr.config.tabPreview }))
    const table = screen.getByRole('table')
    const lignes = within(table).getAllByRole('row').slice(1)
    expect(lignes).toHaveLength(n)
    // Gravité en lignes (de la plus forte à la plus faible), vraisemblance en colonnes : sens inchangé.
    lignes.forEach((l, i) => {
      const g = n - i
      expect(within(l).getByRole('rowheader')).toHaveTextContent(`G${g}`)
      expect(within(l).getAllByRole('cell').map(c => parseInt(c.textContent!, 10))).toEqual(Array.from({ length: n }, (_, j) => g * (j + 1)))
    })
    const plage = screen.getByText('12–25')
    expect(plage.className).toMatch(/whitespace-nowrap/)
    expect(plage.className).not.toMatch(/(^|\s)w-10(\s|$)/)
    const rappel = screen.getByText(`Description Grav ${n}`)
    expect(rappel.className).not.toMatch(/line-clamp|truncate/)
    expect(screen.getByText(`Description Vrai ${n}`)).toBeInTheDocument()
  })

  it('échelle commune à l’instance : verrou expliqué, enregistrement inactif, rien de pâli', async () => {
    const { container } = await rendre({ section: 'echelles', echelles: { ...DONNEES(4), modifiable: false } })
    expect(screen.getByText(fr.config.echelleCommuneDesc)).toBeInTheDocument()
    const bas = screen.getByRole('button', { name: fr.config.saveLong })
    expect(bas).toBeDisabled()
    expect(bas).toHaveAccessibleDescription(fr.config.echelleCommuneDesc)
    expect(screen.queryByRole('button', { name: fr.config.resetBtnLabel })).toBeNull()
    expect(container.querySelector('fieldset')!.className).not.toMatch(/opacity/)
    expect(screen.getByLabelText(fr.config.descGravField, { selector: '#cfg-grav-0-description' })).toBeDisabled()
  })

  it('échelle modifiable : niveaux, libellés, couleurs, réinitialiser et enregistrer', async () => {
    const { container } = await rendre({ section: 'echelles', echelles: DONNEES(4) })
    expect(container.querySelectorAll('[id^="cfg-grav-"][id$="-label"]')).toHaveLength(4)
    expect(container.querySelectorAll('[id^="cfg-grav-"][id$="-couleur"]')).toHaveLength(4)
    expect(screen.getByRole('button', { name: fr.config.resetBtnLabel })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: new RegExp(fr.config.level5label) }))
    expect(container.querySelectorAll('[id^="cfg-grav-"][id$="-label"]')).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: fr.config.tabProbFull }))
    expect(container.querySelectorAll('[id^="cfg-vrai-"][id$="-label"]')).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: fr.config.saveLong }))
    await waitFor(() => expect(puts()[0]).toMatchObject({ nbNiveaux: 5 }))
  })

  it('hors administrateur : lecture seule, aucun bouton d’enregistrement ; menu des paramètres sinon', async () => {
    await rendre({ section: 'echelles', role: 'ANALYSTE', echelles: DONNEES(4) })
    expect(screen.getByText(fr.config.readOnlyDesc)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: fr.config.saveLong })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.config.saveShort })).toBeNull()
    cleanup()
    await rendre({ section: 'echelles', echelles: DONNEES(4) })
    const menu = screen.getByRole('navigation', { name: fr.parametres.titre })
    for (const c of ['echelles', 'listes', 'modeles', 'modules', 'secteurs', 'vocabulaire', 'entites', 'cles'] as const) expect(within(menu).getByRole('link', { name: fr.parametres.entrees[c].nom }), c).toBeInTheDocument()
    expect(within(menu).getByRole('link', { name: fr.parametres.entrees.echelles.nom })).toHaveAttribute('aria-current', 'page')
    expect(entete(fr.maturite.scale.title)).toHaveAttribute('aria-expanded', 'false')
  })

  it('aucun emoji dans les libellés de la configuration (5 langues)', () => {
    const emoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{26FF}\u{2705}\u{23F3}\u{FE0F}]/u
    const parcourir = (o: unknown): string[] => typeof o === 'string' ? (emoji.test(o) ? [o] : []) : o && typeof o === 'object' ? Object.values(o).flatMap(parcourir) : []
    for (const l of [fr, en, de, es, itLang]) expect(parcourir(l.config)).toEqual([])
  })
})
