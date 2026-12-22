// Arbitrage 1.0.6 (LOT 2) : liens de téléchargement de la SoA masqués quand la règle `motifRefusSoa` refuse, avec le
// motif au survol (même règle que l'API).
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('next/link', () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }))
import ConformiteHeatmap from '@/components/ConformiteHeatmap'

const rows = [{ orgId: 'o1', nom: 'Org', depth: 0, cells: { ISO: { taux: 50, orgCount: 1, evalues: 1, total: 2 } } }]
const refs = [{ id: 'ISO', nom: 'ISO 27001' }]
const props = { rows, refs, orgCol: 'Org', emptyLabel: '—', hrefFor: () => '/csv', pdfHrefFor: () => '/pdf', pptxHrefFor: () => '/pptx' }

describe('ConformiteHeatmap — téléchargement de la SoA', () => {
  it('autorisé : liens CSV, PDF, PPTX', () => {
    render(<ConformiteHeatmap {...props} />)
    expect(screen.getByText('CSV')).toBeTruthy()
    expect(screen.getByText('PDF')).toBeTruthy()
  })
  it('refusé : aucun lien, motif au survol', () => {
    render(<ConformiteHeatmap {...props} soaRefusFor={() => 'Réservé'} soaRefusLabel="SoA" />)
    expect(screen.queryByText('CSV')).toBeNull()
    expect(screen.queryByText('PDF')).toBeNull()
    expect(screen.getByTitle('Réservé').textContent).toBe('SoA')
  })
})
