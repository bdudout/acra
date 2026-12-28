// Vue 06 : synthèse d'une analyse. Exports réunis dans un menu, ordre de lecture et actions conservées avec leurs droits.
import { readFileSync } from 'node:fs'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ExportAnalyseMenu from '@/components/ExportAnalyseMenu'
import ConformitePie from '@/components/ConformitePie'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})

const page = readFileSync('src/app/analyses/[id]/page.tsx', 'utf8')
const rang = (s: string) => { const i = page.indexOf(s); expect(i, s).toBeGreaterThan(-1); return i }

describe('ExportAnalyseMenu', () => {
  it('un seul bouton ; les six formats gardent leur adresse', () => {
    render(<ExportAnalyseMenu analyseId="a1" />)
    expect(screen.getAllByRole('button')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }))
    const liens = within(screen.getByRole('menu')).getAllByRole('menuitem').map(l => [l.textContent!.trim(), l.getAttribute('href')])
    expect(liens).toEqual([
      ['PDF', '/api/export/a1?format=pdf&lang=fr'],
      ['Word', '/api/export/a1?format=docx&lang=fr'],
      ['PowerPoint', '/api/export/a1?format=pptx&lang=fr'],
      ['Excel', '/api/export/a1?format=xlsx&lang=fr'],
      ['CSV', '/api/export/a1?format=csv'],
      ['JSON', '/api/export/a1?format=json'],
    ])
    expect(within(screen.getByRole('menu')).getAllByRole('menuitem').every(l => l.hasAttribute('download'))).toBe(true)
  })
})

describe('ConformitePie', () => {
  it('le libellé du taux est sous l’anneau, pas dans le dessin où il débordait', () => {
    const { container } = render(<ConformitePie stats={{ total: 93, evalues: 93, conforme: 57, partiel: 17, nonConforme: 10, na: 9, deroge: 0, tauxConformite: 68 } as never}
      frameworkNom="ISO/IEC 27001" title="Conformité" rateLabel="conformes parmi les évalués applicables" labels={{ conforme: 'Conforme', partiel: 'Partiel', non_conforme: 'Non conforme', na: 'N/A' }} />)
    expect(container.querySelector('svg[role="img"]')!.textContent).toBe('68%')
    expect(screen.getByText('conformes parmi les évalués applicables').tagName).toBe('P')
    expect(screen.getByRole('img')).toHaveAttribute('aria-label', '68% conformes parmi les évalués applicables')
  })
})

describe('/analyses/[id] : ordre et actions conservées', () => {
  it('étapes, matrice et approbation avant la qualification ; obligatoire et incomplète, elle reste en tête', () => {
    expect(rang('{t.analysis.progressTitle}')).toBeLessThan(rang('<RiskMatrixTabs'))
    expect(rang('<RiskMatrixTabs')).toBeLessThan(rang('<AccessPanel'))
    expect(rang('<AccessPanel')).toBeLessThan(rang('{qualificationActive && !qualificationBloquante && ('))
    expect(rang('{qualificationBloquante && (')).toBeLessThan(rang('{t.analysis.progressTitle}'))
    expect(page).toMatch(/const qualificationBloquante = qualificationPrompt && qualificationObligatoire/)
  })
  it('chaque bloc reste présent avec sa condition', () => {
    for (const s of [
      '{editable && !locked && (', '{(!editable || locked) && (', '<ExportAnalyseMenu analyseId={analyse.id} />', '<TitreEditable', '<AnalyseMetaEditor', '<QualiteDonnee',
      '{analyse.partiesPrenantes.length > 0 && (', '<EcosystemRadar', '{conformitePie && (', '<ConformitePie', '{t.analysis.topRisks}', '{t.analysis.actionPlanTitle}',
      'canManage={canManage}', 'canSubmit={canSubmit}', 'canApprove={droits.approuver}', 'canAutoValidate={droits.autoValider}',
      '{orgConfig.acceptationRisquesActive && (', '<ResidualRisksPanel', '{orgConfig.derogationsActive && (', '<DerogationsPanel', '<RevisionPanel', '<VueAnalyseProjet', '<AssocierProjet',
    ]) rang(s)
    expect(page).toMatch(/\{isOwner && \(\s*<SocleToggle/)
  })
  it('saisie directe : phases de la méthode, sans pourcentage, compteurs ni atelier EBIOS', () => {
    expect(page).toMatch(/const direct = usesDirectRiskEntry\(analyse\.methode\)/)
    expect(rang('{direct ? (')).toBeLessThan(rang('<PhasesMethode'))
    expect(rang('<PhasesMethode')).toBeLessThan(rang('{pct}%'))
    expect(page).toMatch(/direct \? t\.analysis\.resumeShort/)
    expect(page).toMatch(/\.\.\.\(direct \? \[\] : \[/)
    expect(page).not.toMatch(/atelier\/5/) // riskTreatmentHref choisit l’écran de traitement selon la méthode
  })
  it('statut des mesures traduit, étape en cours annoncée', () => {
    expect(page).not.toMatch(/m\.statut\.replace\(/)
    expect(page).toMatch(/t\.actions\.statut as Record<string, string>\)\[m\.statut\]/)
    expect(page).toMatch(/aria-current=\{active \? 'step' : undefined\}/)
  })
})
