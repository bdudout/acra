'use client'

// ─── Exports d'une analyse, réunis dans un menu ───────────────────────────────
// Mêmes liens et mêmes droits que les six boutons d'origine (/api/export/[id]) ; disponibles même en lecture seule.
import { BarChart3, BookOpen, FileJson } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import MenuActions from '@/components/ui/MenuActions'
import PDFExportButton from '@/components/PDFExportButton'
import DocxExportButton from '@/components/DocxExportButton'
import PptxExportButton from '@/components/PptxExportButton'

export default function ExportAnalyseMenu({ analyseId }: { analyseId: string }) {
  const { t, locale } = useTranslation()
  return (
    <MenuActions libelle={t.nav.exporter}>
      <PDFExportButton analyseId={analyseId} />
      <DocxExportButton analyseId={analyseId} />
      <PptxExportButton analyseId={analyseId} />
      <a href={`/api/export/${analyseId}?format=xlsx&lang=${locale}`} download className="btn-secondary"><BookOpen size={16} aria-hidden="true" /> Excel</a>
      <a href={`/api/export/${analyseId}?format=csv`} download className="btn-secondary"><BarChart3 size={16} aria-hidden="true" /> CSV</a>
      <a href={`/api/export/${analyseId}?format=json`} download className="btn-secondary"><FileJson size={16} aria-hidden="true" /> JSON</a>
    </MenuActions>
  )
}
