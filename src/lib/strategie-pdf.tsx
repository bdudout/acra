/**
 * strategie-pdf.tsx — export PDF d'une stratégie cyber / IT / résilience (lot S4).
 *
 * Même contenu que lib/strategie-pptx : page de titre, synthèse de l'avancement, axes (objectifs, actions
 * rattachées), feuille de route axe × trimestre en A4 PAYSAGE (paginée en colonnes) et historique depuis la
 * validation. Données préparées par lib/strategie-export (pur, traduit) ; libellés via labelsStrategieExport.
 *
 * ⚠️ Mêmes contraintes que ras-pdf-template.tsx :
 *   • AUCUN Fragment JSX (regrouper via <View>) — sinon « React error #31 » ;
 *   • jamais de chaîne potentiellement vide comme enfant direct d'un <View> (cf. lib/pdf-guards.ts).
 * Compilé en CJS autonome par scripts/compile-pdf-template.mjs puis chargé au RUNTIME par la route d'export.
 */

import { Document, Page, Text, View, StyleSheet, renderToBuffer } from '@react-pdf/renderer'
import type { StrategieExportData, StrategieExportLabels } from '@/lib/strategie-export'
import { isNonEmptyText } from '@/lib/pdf-guards'

const COLORS = { primary: '#4338CA', primaryDark: '#312E81', danger: '#DC2626', ok: '#16A34A', warn: '#D97706', border: '#E5E7EB', muted: '#6B7280', headerBg: '#EEF2FF', track: '#E5E7EB' }
const COLONNES_PAR_PAGE = 8

const s = StyleSheet.create({
  page: { padding: 36, fontSize: 9, color: '#111827' },
  surtitre: { fontSize: 10, color: COLORS.muted, marginBottom: 4 },
  h1: { fontSize: 20, fontWeight: 'bold', color: COLORS.primary, marginBottom: 6 },
  sub: { fontSize: 10, color: '#374151', marginBottom: 3 },
  intro: { fontSize: 9, color: '#374151', marginTop: 8, marginBottom: 8, lineHeight: 1.4 },
  h2: { fontSize: 13, fontWeight: 'bold', color: COLORS.primaryDark, marginTop: 14, marginBottom: 6 },
  h3: { fontSize: 10, fontWeight: 'bold', marginTop: 8, marginBottom: 4 },
  kpiRow: { flexDirection: 'row', marginBottom: 10 },
  kpi: { flex: 1, borderWidth: 1, borderColor: COLORS.border, borderRadius: 4, padding: 8, marginRight: 6 },
  kpiLabel: { fontSize: 7, color: COLORS.muted, marginBottom: 2 },
  kpiValue: { fontSize: 14, fontWeight: 'bold' },
  axeRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  track: { width: 160, height: 7, backgroundColor: COLORS.track, marginHorizontal: 6 },
  tr: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: COLORS.border, paddingVertical: 3 },
  thRow: { flexDirection: 'row', backgroundColor: COLORS.headerBg, paddingVertical: 4 },
  th: { fontSize: 8, fontWeight: 'bold', paddingHorizontal: 4 },
  td: { fontSize: 8, paddingHorizontal: 4 },
  meta: { fontSize: 8, color: COLORS.muted, marginBottom: 4 },
  empty: { fontSize: 9, color: COLORS.muted, fontStyle: 'italic', marginTop: 4 },
  note: { fontSize: 8, color: COLORS.warn, fontStyle: 'italic', marginBottom: 6 },
  footer: { position: 'absolute', bottom: 20, left: 36, right: 36, fontSize: 7, color: COLORS.muted, textAlign: 'center' },
})

const txt = (v: string | null | undefined): string => (isNonEmptyText(v) ? String(v) : '—')
const couleurPct = (pct: number | null) => (pct == null ? COLORS.muted : pct >= 75 ? COLORS.ok : pct >= 30 ? COLORS.warn : COLORS.primary)
const sansN = (l: string) => l.replace(/\s*[:：]?\s*\{n\}/, '')

function Barre({ pct }: { pct: number | null }) {
  return (
    <View style={s.track}>
      <View style={{ width: `${Math.max(0, Math.min(100, pct ?? 0))}%`, height: 7, backgroundColor: couleurPct(pct) }} />
    </View>
  )
}

function StrategiePDF({ d, L }: { d: StrategieExportData; L: StrategieExportLabels }) {
  const g = d.global
  const pied = `ACRA — ${L.genereLe.replace('{date}', d.dateGeneration)}`
  const blocs: number[][] = []
  for (let i = 0; i < d.grille.colonnes.length; i += COLONNES_PAR_PAGE) blocs.push(d.grille.colonnes.slice(i, i + COLONNES_PAR_PAGE).map((_, k) => i + k))
  const note = d.grille.tronquee ?? (d.grille.vide ? L.grilleVide : null)
  return (
    <Document>
      <Page size="A4" style={s.page}>
        <Text style={s.surtitre}>{d.surtitre}</Text>
        <Text style={s.h1}>{d.titre}</Text>
        <Text style={s.sub}>{`${d.type} · ${L.periode} : ${d.periode}`}</Text>
        <Text style={s.sub}>{`${d.statut} · ${d.version}`}</Text>
        <Text style={s.sub}>{d.validation}</Text>
        {Boolean(isNonEmptyText(d.reference)) && <Text style={s.sub}>{`${L.referenceInterne} : ${d.reference}`}</Text>}
        {Boolean(isNonEmptyText(d.identifiants)) && <Text style={s.sub}>{`${L.identifiants} : ${d.identifiants}`}</Text>}
        {Boolean(isNonEmptyText(d.description)) && <Text style={s.intro}>{txt(d.description)}</Text>}

        <Text style={s.h2}>{L.synthese}</Text>
        <View style={s.kpiRow}>
          <View style={s.kpi}><Text style={s.kpiLabel}>{L.avancementGlobal}</Text><Text style={[s.kpiValue, { color: couleurPct(g.pct) }]}>{g.libellePct}</Text><Text style={s.kpiLabel}>{g.detail}</Text></View>
          <View style={s.kpi}><Text style={s.kpiLabel}>{sansN(L.enRetard)}</Text><Text style={[s.kpiValue, { color: g.enRetard ? COLORS.danger : COLORS.ok }]}>{String(g.enRetard)}</Text></View>
          <View style={s.kpi}><Text style={s.kpiLabel}>{sansN(L.objectifsEchus)}</Text><Text style={[s.kpiValue, { color: g.objectifsEchus ? COLORS.warn : COLORS.ok }]}>{String(g.objectifsEchus)}</Text></View>
        </View>
        {d.axes.map((a, i) => (
          <View key={`av-${i}`} style={s.axeRow}>
            <Text style={{ width: 160, fontSize: 8 }}>{txt(a.titre)}</Text>
            <Barre pct={a.avancement.pct} />
            <Text style={{ fontSize: 8, color: a.avancement.enRetard ? COLORS.danger : COLORS.muted }}>
              {`${a.avancement.libellePct} — ${a.avancement.detail}${a.avancement.enRetard ? ` · ${L.enRetard.replace('{n}', String(a.avancement.enRetard))}` : ''}`}
            </Text>
          </View>
        ))}
        {Boolean(!d.axes.length) && <Text style={s.empty}>{L.aucunAxe}</Text>}

        {d.axes.map((a, i) => (
          <View key={`axe-${i}`} break={i === 0}>
            <Text style={s.h2} minPresenceAhead={120}>{txt(a.titre)}</Text>
            <Text style={s.meta} minPresenceAhead={100}>{`${L.avancement} : ${a.avancement.libellePct} — ${a.avancement.detail}${a.identifiants ? ` · ${L.identifiants} : ${a.identifiants}` : ''}`}</Text>
            <Text style={s.h3} minPresenceAhead={60}>{L.objectifs}</Text>
            {Boolean(a.objectifs.length) && (
              <View>
                <View style={s.thRow} minPresenceAhead={30} wrap={false}>
                  <Text style={[s.th, { width: 150 }]}>{L.colObjectif}</Text>
                  <Text style={[s.th, { width: 140 }]}>{L.indicateur}</Text>
                  <Text style={[s.th, { width: 60 }]}>{L.cible}</Text>
                  <Text style={[s.th, { width: 60 }]}>{L.echeance}</Text>
                  <Text style={[s.th, { width: 110 }]}>{L.identifiants}</Text>
                </View>
                {a.objectifs.map((o, k) => (
                  <View key={`o-${k}`} style={s.tr} wrap={false}>
                    <Text style={[s.td, { width: 150 }]}>{txt(o.titre)}</Text>
                    <Text style={[s.td, { width: 140 }]}>{txt(o.indicateur)}</Text>
                    <Text style={[s.td, { width: 60 }]}>{txt(o.cible)}</Text>
                    <Text style={[s.td, { width: 60 }]}>{txt(o.echeance)}</Text>
                    <Text style={[s.td, { width: 110, color: COLORS.muted }]}>{txt(o.identifiants)}</Text>
                  </View>
                ))}
              </View>
            )}
            {Boolean(!a.objectifs.length) && <Text style={s.empty}>{L.aucunObjectif}</Text>}
            <Text style={s.h3} minPresenceAhead={60}>{L.actions}</Text>
            {Boolean(a.actions.length) && (
              <View>
                <View style={s.thRow} minPresenceAhead={30} wrap={false}>
                  <Text style={[s.th, { width: 250 }]}>{L.colAction}</Text>
                  <Text style={[s.th, { width: 70 }]}>{L.colStatut}</Text>
                  <Text style={[s.th, { width: 90 }]}>{L.colEcheance}</Text>
                  <Text style={[s.th, { width: 110 }]}>{L.colPorteur}</Text>
                </View>
                {a.actions.map((x, k) => (
                  <View key={`a-${k}`} style={s.tr} wrap={false}>
                    <Text style={[s.td, { width: 250 }]}>{txt(x.titre)}</Text>
                    <Text style={[s.td, { width: 70 }]}>{txt(x.statut)}</Text>
                    <Text style={[s.td, { width: 90, color: x.enRetard ? COLORS.danger : '#111827' }]}>{`${txt(x.echeance)}${x.enRetard ? ` · ${L.retard}` : ''}`}</Text>
                    <Text style={[s.td, { width: 110 }]}>{txt(x.porteur)}</Text>
                  </View>
                ))}
              </View>
            )}
            {Boolean(!a.actions.length) && <Text style={s.empty}>{L.aucuneAction}</Text>}
          </View>
        ))}
        <Text style={s.footer} fixed>{pied}</Text>
      </Page>

      {blocs.map((cols, b) => (
        <Page key={`g-${b}`} size="A4" orientation="landscape" style={s.page}>
          <Text style={s.h2}>{b === 0 ? L.feuilleRoute : L.suite.replace('{titre}', L.feuilleRoute).replace('{n}', String(b + 1))}</Text>
          {Boolean(note) && <Text style={s.note}>{txt(note)}</Text>}
          {Boolean(d.grille.lignes.length) && (
            <View>
              <View style={s.thRow} minPresenceAhead={30} wrap={false}>
                <Text style={[s.th, { width: 110 }]}>{L.colAxe}</Text>
                {cols.map(i => <Text key={`h-${i}`} style={[s.th, { width: 660 / cols.length }]}>{txt(d.grille.colonnes[i])}</Text>)}
              </View>
              {d.grille.lignes.map((l, k) => (
                <View key={`l-${k}`} style={s.tr} wrap={false}>
                  <Text style={[s.td, { width: 110, fontWeight: 'bold' }]}>{txt(l.axe)}</Text>
                  {cols.map(i => {
                    const c = l.cellules[i] ?? []
                    return (
                      <View key={`c-${k}-${i}`} style={{ width: 660 / cols.length, paddingHorizontal: 4 }}>
                        {c.map((j, n) => <Text key={`j-${n}`} style={{ fontSize: 7, color: j.enRetard ? COLORS.danger : '#111827', marginBottom: 2 }}>{txt(j.texte)}</Text>)}
                      </View>
                    )
                  })}
                </View>
              ))}
            </View>
          )}
          {Boolean(!d.grille.lignes.length) && <Text style={s.empty}>{L.aucunAxe}</Text>}
          <Text style={s.footer} fixed>{pied}</Text>
        </Page>
      ))}

      <Page size="A4" style={s.page}>
        <Text style={s.h2}>{L.historique}</Text>
        {Boolean(d.historique.length) && <Text style={s.meta}>{L.historiqueSous.replace('{n}', String(d.historique.length))}</Text>}
        {Boolean(d.historique.length) && (
          <View>
            <View style={s.thRow} minPresenceAhead={30} wrap={false}>
              <Text style={[s.th, { width: 130 }]}>{L.colType}</Text>
              <Text style={[s.th, { width: 70 }]}>{L.colDate}</Text>
              <Text style={[s.th, { width: 320 }]}>{L.colJustification}</Text>
            </View>
            {d.historique.map((e, k) => (
              <View key={`e-${k}`} style={s.tr} wrap={false}>
                <Text style={[s.td, { width: 130 }]}>{txt(e.type)}</Text>
                <Text style={[s.td, { width: 70 }]}>{txt(e.date)}</Text>
                <Text style={[s.td, { width: 320 }]}>{txt(e.justification)}</Text>
              </View>
            ))}
          </View>
        )}
        {Boolean(!d.historique.length) && <Text style={s.empty}>{L.aucuneEvolution}</Text>}
        <Text style={s.footer} fixed>{pied}</Text>
      </Page>
    </Document>
  )
}

/** Rend le PDF d'une stratégie. Appelé au runtime depuis GET /api/strategies/[id]/export?format=pdf. */
export function renderStrategiePDF(d: StrategieExportData, L: StrategieExportLabels): Promise<Buffer> {
  return renderToBuffer(<StrategiePDF d={d} L={L} />)
}
