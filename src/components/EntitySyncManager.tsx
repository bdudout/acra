'use client'

import { useEffect, useState } from 'react'
import SectionRepliable from '@/components/ui/SectionRepliable'
import { useTranslation } from '@/lib/i18n/context'

type Connector = { type: 'REST' | 'LDAP'; endpoint: string; token: string; bindDN: string; password: string; baseDN: string; filter: string; sourceVerite: 'ACRA' | 'ANNUAIRE' }
const empty: Connector = { type: 'REST', endpoint: '', token: '', bindDN: '', password: '', baseDN: '', filter: '', sourceVerite: 'ACRA' }

/** Administration d'un connecteur : configuration chiffrée, aperçu, puis import choisi.
 * `demo` : site de démonstration — connecteur fermé (aucun appel sortant), cf. lib/demo-garde-fous. */
export default function EntitySyncManager({ orgId, demo = false, ouvertParDefaut = true }: { orgId: string; demo?: boolean; ouvertParDefaut?: boolean }) {
  const { t } = useTranslation(); const e = t.entites
  const base = `/api/organizations/${orgId}/entites`
  const [config, setConfig] = useState<Connector>(empty)
  const [destination, setDestination] = useState<'MEASURE_OWNERS' | 'ORGANIZATION_TREE'>('MEASURE_OWNERS')
  const [entities, setEntities] = useState<string[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false); const [notice, setNotice] = useState('')

  useEffect(() => { if (demo) return; fetch(`${base}/sync-config`).then(r => r.ok ? r.json() : null).then(data => { if (data?.type) setConfig({ ...empty, ...data }) }).catch(() => {}) }, [base, demo])
  const change = (key: keyof Connector, value: string) => setConfig(current => ({ ...current, [key]: value }))
  async function save() {
    setBusy(true); setNotice('')
    const res = await fetch(`${base}/sync-config`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(config) })
    setBusy(false); if (!res.ok) return setNotice(e.syncError)
    setConfig({ ...empty, ...await res.json() }); setNotice(e.syncSaved)
  }
  async function preview() {
    setBusy(true); setNotice('')
    const res = await fetch(`${base}/sync`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operation: 'preview', destination }) })
    const data = await res.json().catch(() => null); setBusy(false)
    if (!res.ok) return setNotice(e.syncError)
    const next = Array.isArray(data?.newEntities) ? data.newEntities : []
    setEntities(next); setSelected(next)
  }
  async function importSelection() {
    setBusy(true); setNotice('')
    const res = await fetch(`${base}/sync`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operation: 'import', destination, entities: selected }) })
    const data = await res.json().catch(() => null); setBusy(false)
    if (!res.ok) return setNotice(e.syncError)
    setNotice(e.syncImported.replace('{n}', String(data?.imported?.length ?? 0))); setEntities([]); setSelected([])
  }
  const toggle = (name: string) => setSelected(current => current.includes(name) ? current.filter(value => value !== name) : [...current, name])

  const aide = <p className="max-w-prose text-sm text-gray-600">{e.syncDesc}</p>
  // Site de démonstration : explication à la place du formulaire et des boutons de lancement.
  if (demo) return <SectionRepliable titre={e.syncTitle} ouvertParDefaut={ouvertParDefaut}><div className="space-y-4">
    {aide}
    <p role="note" className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/30 px-3 py-2 text-sm text-amber-900 dark:text-amber-100">{t.demoGardes.connecteurEntites}</p>
  </div></SectionRepliable>

  return <SectionRepliable titre={e.syncTitle} ouvertParDefaut={ouvertParDefaut}><div className="space-y-4">
    {aide}
    <div className="grid md:grid-cols-2 gap-3">
      <label className="text-sm text-gray-700"><span className="block mb-1">{e.syncType}</span><select value={config.type} onChange={ev => change('type', ev.target.value)} className="w-full input"><option value="REST">REST</option><option value="LDAP">LDAP / LDAPS</option></select></label>
      <label className="text-sm text-gray-700"><span className="block mb-1">{e.syncDestination}</span><select value={destination} onChange={ev => { setDestination(ev.target.value as 'MEASURE_OWNERS' | 'ORGANIZATION_TREE'); setEntities([]); setSelected([]) }} className="w-full input"><option value="MEASURE_OWNERS">{e.syncMeasureOwners}</option><option value="ORGANIZATION_TREE">{e.syncOrganizationTree}</option></select></label>
      <label className="text-sm text-gray-700"><span className="block mb-1">{e.syncEndpoint}</span><input value={config.endpoint} onChange={ev => change('endpoint', ev.target.value)} placeholder={config.type === 'REST' ? 'https://directory.example/api/entities' : 'ldaps://directory.example:636'} className="w-full input" /></label>
      {config.type === 'REST' ? <label className="text-sm text-gray-700"><span className="block mb-1">{e.syncToken}</span><input value={config.token} onChange={ev => change('token', ev.target.value)} type="password" className="w-full input" /></label> : <>
        <label className="text-sm text-gray-700"><span className="block mb-1">{e.syncBindDn}</span><input value={config.bindDN} onChange={ev => change('bindDN', ev.target.value)} className="w-full input" /></label>
        <label className="text-sm text-gray-700"><span className="block mb-1">{e.syncPassword}</span><input value={config.password} onChange={ev => change('password', ev.target.value)} type="password" className="w-full input" /></label>
        <label className="text-sm text-gray-700"><span className="block mb-1">{e.syncBaseDn}</span><input value={config.baseDN} onChange={ev => change('baseDN', ev.target.value)} className="w-full input" /></label>
        <label className="text-sm text-gray-700"><span className="block mb-1">{e.syncFilter}</span><input value={config.filter} onChange={ev => change('filter', ev.target.value)} className="w-full input" /></label>
      </>}
      {/* Toutes les organisations ne gèrent pas leurs entités dans l'annuaire : l'administrateur choisit qui fait foi. */}
      <label className="text-sm text-gray-700 md:col-span-2"><span className="block mb-1">{e.syncSourceVerite}</span><select aria-label={e.syncSourceVerite} value={config.sourceVerite} onChange={ev => change('sourceVerite', ev.target.value)} className="w-full input"><option value="ACRA">{e.syncSourceAcra}</option><option value="ANNUAIRE">{e.syncSourceAnnuaire}</option></select><span className="block mt-1 text-sm text-gray-600">{e.syncSourceVeriteAide}</span></label>
    </div>
    <div className="flex flex-wrap gap-2"><button type="button" onClick={save} disabled={busy || !config.endpoint.trim()} className="btn-secondary text-sm">{e.syncSave}</button><button type="button" onClick={preview} disabled={busy || !config.endpoint.trim()} className="btn-primary text-sm">{e.syncPreview}</button></div>
    {entities.length > 0 && <div className="rounded-sm border border-gray-200 p-3 space-y-2"><button type="button" onClick={() => setSelected(entities)} className="text-sm text-ebios-700 underline">{e.syncSelectAll}</button>{entities.map(name => <label key={name} className="block text-sm text-gray-700"><input type="checkbox" checked={selected.includes(name)} onChange={() => toggle(name)} className="mr-2" />{name}</label>)}<button type="button" onClick={importSelection} disabled={busy || !selected.length} className="btn-primary text-sm">{e.syncImport}</button></div>}
    {entities.length === 0 && notice === '' && <p className="text-sm text-gray-700">{e.syncNone}</p>}
    {notice && <p role="status" className="text-sm text-gray-700">{notice}</p>}
  </div></SectionRepliable>
}
