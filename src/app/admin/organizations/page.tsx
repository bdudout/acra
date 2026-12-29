'use client'

import { apiErrorMessage } from '@/lib/api-error'
import { useEffect, useRef, useState, useCallback } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Navbar from '@/components/Navbar'
import EspaceParametres from '@/components/EspaceParametres'
import { useTranslation } from '@/lib/i18n/context'
import { ROLES_ATTRIBUABLES } from '@/lib/permissions'
import OrgLogo from '@/components/OrgLogo'
import EnTetePage from '@/components/ui/EnTetePage'
import { Download, Plus, Save, Trash2, X, Users } from 'lucide-react'

interface OrgRow {
  id: string; nom: string; slug: string; parentId: string | null; path: string; actif: boolean
  logo?: string | null
  _count: { enfants: number; membres: number; analyses: number }
}
interface Member {
  id: string; role: string; scope: string
  user: { id: string; name: string | null; email: string }
}

const ASSIGNABLE_ROLES = ROLES_ATTRIBUABLES

export default function OrganizationsAdminPage() {
  const { t } = useTranslation()
  const o = t.admin.org
  const router = useRouter()
  const { data: session, status } = useSession()

  const [orgs, setOrgs] = useState<OrgRow[]>([])
  const [loading, setLoading] = useState(true)
  const [newName, setNewName] = useState('')
  const [newParent, setNewParent] = useState<string>('')
  const [editName, setEditName] = useState('')
  const [editParent, setEditParent] = useState<string>('')
  const [selected, setSelected] = useState<string | null>(null)
  const ficheRef = useRef<HTMLElement>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [mEmail, setMEmail] = useState('')
  const [mRole, setMRole] = useState<typeof ASSIGNABLE_ROLES[number]>('ANALYSTE')
  const [mScope, setMScope] = useState<'NODE' | 'SUBTREE'>('NODE')
  const [memberSearch, setMemberSearch] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [scalesScope, setScalesScope] = useState<'SHARED' | 'PER_ORG'>('SHARED')

  // Garde : réservé au SUPER_ADMIN.
  useEffect(() => {
    if (status === 'authenticated' && (session?.user as { role?: string } | undefined)?.role !== 'SUPER_ADMIN') router.replace('/dashboard')
  }, [status, session, router])
  // API réservées au SUPER_ADMIN : un ADMIN d'organisation renvoyé ci-dessus ne les appelle pas (pas de 403 en console).
  const autorise = status === 'authenticated' && (session?.user as { role?: string } | undefined)?.role === 'SUPER_ADMIN'

  const loadOrgs = useCallback(async () => {
    setLoading(true)
    const res = await fetch('/api/admin/organizations', { cache: 'no-store' })
    if (res.ok) setOrgs((await res.json()).organizations ?? [])
    setLoading(false)
  }, [])

  const loadMembers = useCallback(async (orgId: string) => {
    const res = await fetch(`/api/admin/organizations/${orgId}/members`, { cache: 'no-store' })
    if (res.ok) setMembers((await res.json()).members ?? [])
  }, [])

  useEffect(() => { if (autorise) loadOrgs() }, [loadOrgs, autorise])
  useEffect(() => { if (selected) loadMembers(selected) }, [selected, loadMembers])
  useEffect(() => {
    const org = orgs.find(candidate => candidate.id === selected)
    if (org) {
      setEditName(org.nom)
      setEditParent(org.parentId ?? '')
    }
  }, [selected, orgs])
  useEffect(() => {
    if (!autorise) return
    fetch('/api/admin/scales-scope', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d?.scalesScope) setScalesScope(d.scalesScope) })
      .catch(() => {})
  }, [autorise])

  async function changeScalesScope(mode: 'SHARED' | 'PER_ORG') {
    setScalesScope(mode)
    await fetch('/api/admin/scales-scope', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ scalesScope: mode }),
    }).catch(() => {})
  }

  async function createOrg(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setError(null); setBusy(true)
    try {
      const res = await fetch('/api/admin/organizations', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nom: newName, parentId: newParent || null }),
      })
      if (res.ok) {
        const created = (await res.json()).organization
        setNewName(''); setNewParent(''); await loadOrgs()
        if (created?.id) setSelected(created.id) // sélection auto de l'org créée
      } else setError((await res.json().catch(() => ({}))).error ?? 'Erreur')
    } finally { setBusy(false) }
  }

  async function addMember(e: React.FormEvent) {
    e.preventDefault()
    if (!selected || busy) return
    setError(null); setBusy(true)
    try {
      const res = await fetch(`/api/admin/organizations/${selected}/members`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: mEmail, role: mRole, scope: mScope }),
      })
      if (res.ok) { setMEmail(''); await loadMembers(selected); await loadOrgs() }
      else setError((await res.json().catch(() => ({}))).error ?? 'Erreur')
    } finally { setBusy(false) }
  }

  async function removeMember(mid: string) {
    if (!selected) return
    if (!window.confirm(o.removeConfirm)) return
    const res = await fetch(`/api/admin/organizations/${selected}/members?membershipId=${mid}`, { method: 'DELETE' })
    if (!res.ok) { setError(apiErrorMessage((await res.json().catch(() => ({}))).error, t, 'Erreur')); return }
    await loadMembers(selected); await loadOrgs()
  }

  // Logo : redimensionne l'image choisie en 64×64 (data URL) puis l'enregistre.
  function resizeImage(file: File, size: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const img = new window.Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        canvas.width = size; canvas.height = size
        const ctx = canvas.getContext('2d')
        if (!ctx) return reject(new Error('no ctx'))
        const scale = Math.max(size / img.width, size / img.height)
        const w = img.width * scale, h = img.height * scale
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h)
        resolve(canvas.toDataURL('image/png'))
      }
      img.onerror = reject
      img.src = URL.createObjectURL(file)
    })
  }
  async function setLogo(logo: string | null) {
    if (!selected) return
    const res = await fetch(`/api/admin/organizations/${selected}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ logo }),
    })
    if (res.ok) await loadOrgs()
    else setError((await res.json().catch(() => ({}))).error ?? 'Erreur')
  }

  async function saveOrganization(e: React.FormEvent) {
    e.preventDefault()
    if (!selected || busy) return
    setError(null); setBusy(true)
    try {
      const res = await fetch(`/api/admin/organizations/${selected}`, {
        method: 'PATCH', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nom: editName, parentId: editParent || null }),
      })
      if (res.ok) await loadOrgs()
      else setError((await res.json().catch(() => ({}))).error ?? 'Erreur')
    } finally { setBusy(false) }
  }

  async function deleteOrganization(closeWithData = false) {
    if (!selectedOrg || busy) return
    const confirmed = closeWithData
      ? window.prompt(o.closePrompt.replace('{name}', selectedOrg.nom))
      : window.confirm(o.deleteConfirm) ? selectedOrg.nom : null
    if (confirmed === null) return
    setError(null); setBusy(true)
    try {
      const res = await fetch(`/api/admin/organizations/${selectedOrg.id}`, {
        method: 'DELETE', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: closeWithData ? 'CLOSED' : 'EMPTY', confirmation: confirmed }),
      })
      if (res.ok) {
        setSelected(null)
        setMembers([])
        await loadOrgs()
      } else setError((await res.json().catch(() => ({}))).error ?? 'Erreur')
    } finally { setBusy(false) }
  }
  async function onLogoFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (f) { try { await setLogo(await resizeImage(f, 64)) } catch { /* ignore */ } }
    e.target.value = ''
  }

  // Sur petit écran, la fiche s'ouvre sous la liste : on l'amène à l'écran.
  function choisir(id: string) {
    setSelected(id)
    if (window.matchMedia?.('(max-width: 1023px)').matches) requestAnimationFrame(() => ficheRef.current?.scrollIntoView({ block: 'start' }))
  }

  const depth = (org: OrgRow) => Math.max(0, org.path.split('/').filter(Boolean).length - 1)
  const selectedOrg = orgs.find(x => x.id === selected) ?? null
  const deleteBlocker = !selectedOrg ? null
    : selectedOrg._count.enfants > 0 ? o.deleteBlockedChildren
      : selectedOrg._count.membres > 0 ? o.deleteBlockedMembers
        : selectedOrg._count.analyses > 0 ? o.deleteBlockedData : null
  const filteredMembers = members.filter(member => `${member.user.name ?? ''} ${member.user.email}`.toLowerCase().includes(memberSearch.toLowerCase()))

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" tabIndex={-1} className="cadre py-8">
        <EspaceParametres actif="organisations">
        <EnTetePage illustration="G3" titre={t.parametres.entrees.organisations.nom} sousTitre={o.subtitle} />

        {error && <div role="alert" className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

        <div className={`grid items-start gap-6 ${selectedOrg ? 'lg:grid-cols-2' : ''}`}>
          {/* Arbre des organisations */}
          <section className="card min-w-0 p-4 sm:p-6">
            <h2 className="mb-1 text-xl font-semibold text-gray-900">{o.title}</h2>
            {!selectedOrg && orgs.length > 0 && <p className="mb-3 text-sm text-gray-600">{o.selectHint}</p>}
            {loading ? (
              <p className="text-sm text-gray-600">…</p>
            ) : orgs.length === 0 ? (
              <p className="text-sm text-gray-600">{o.empty}</p>
            ) : (
              <ul className="space-y-1">
                {orgs.map(org => (
                  <li key={org.id}>
                    <button
                      type="button"
                      aria-pressed={selected === org.id}
                      onClick={() => choisir(org.id)}
                      className={`flex min-h-11 w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg px-2.5 py-1.5 text-left ${selected === org.id ? 'bg-ebios-50 text-ebios-700' : 'hover:bg-gray-50 text-gray-800'}`}
                    >
                      <span className="flex min-w-0 items-center gap-2 font-medium" style={{ paddingLeft: depth(org) * 16 }}>
                        <OrgLogo id={org.id} nom={org.nom} logo={org.logo} size={20} className="shrink-0 rounded-sm" />
                        <span className="wrap-anywhere">{org.nom}</span>
                        {!org.parentId && <span className="shrink-0 rounded-sm bg-gray-100 px-1.5 py-0.5 text-xs font-medium text-gray-700">{o.rootBadge}</span>}
                      </span>
                      <span className="shrink-0 text-sm text-gray-600">
                        {org._count.membres} <Users size={14} className="inline align-[-0.15em]" aria-hidden="true" /><span className="sr-only">{o.members}</span> · {org._count.analyses} {o.analyses}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {/* Créer une organisation */}
            <form onSubmit={createOrg} className={`mt-4 grid gap-2 border-t border-gray-200 pt-4 ${selectedOrg ? '' : 'lg:grid-cols-[1fr_1fr_auto]'}`}>
              <input
                value={newName} onChange={e => setNewName(e.target.value)} required maxLength={120}
                placeholder={o.name} aria-label={`${o.create} — ${o.name}`}
                className="input"
              />
              <select value={newParent} onChange={e => setNewParent(e.target.value)} aria-label={`${o.create} — ${o.parent}`} className="input">
                <option value="">{o.noParent}</option>
                {orgs.map(org => <option key={org.id} value={org.id}>{org.nom}</option>)}
              </select>
              <button type="submit" disabled={busy} className="btn-primary inline-flex items-center gap-1.5 justify-self-start text-sm disabled:opacity-50">
                <Plus size={16} aria-hidden="true" /> {o.create}
              </button>
            </form>
          </section>

          {/* Fiche de l'organisation sélectionnée : absente tant que rien n'est choisi */}
          {selectedOrg && (
          <section ref={ficheRef} className="card min-w-0 scroll-mt-28 p-4 sm:p-6">
            <h2 className="mb-3 text-xl font-semibold text-gray-900 wrap-anywhere">{selectedOrg.nom}</h2>
              <>
                <form onSubmit={saveOrganization} className="mb-4 space-y-2 border-b border-gray-100 pb-4">
                  <h3 className="font-semibold text-gray-900">{o.editTitle}</h3>
                  <input
                    value={editName} onChange={e => setEditName(e.target.value)} required maxLength={120}
                    aria-label={o.name}
                    className="input"
                  />
                  <select value={editParent} onChange={e => setEditParent(e.target.value)} aria-label={o.parent} className="input">
                    <option value="">{o.noParent}</option>
                    {orgs.filter(org => !org.path.startsWith(selectedOrg.path)).map(org => (
                      <option key={org.id} value={org.id}>{org.nom}</option>
                    ))}
                  </select>
                  <p className="text-sm text-gray-600">{o.parentHint}</p>
                  <button type="submit" disabled={busy} className="btn-primary inline-flex items-center gap-1.5 text-sm disabled:opacity-50">
                    <Save size={16} aria-hidden="true" /> {o.save}
                  </button>
                </form>
                {/* Logo de l'organisation : auto-généré, remplaçable par un logo personnalisé. */}
                <div className="mb-4 flex items-center gap-3 border-b border-gray-100 pb-3">
                  <OrgLogo id={selectedOrg.id} nom={selectedOrg.nom} logo={selectedOrg.logo} size={40} className="rounded-md" />
                  <div className="flex flex-col gap-1">
                    <label className="inline-flex min-h-6 cursor-pointer items-center rounded-sm text-sm font-medium text-ebios-700 hover:underline focus-within:ring-2 focus-within:ring-ebios-500 pointer-coarse:min-h-11">
                      {o.logoChange}
                      <input type="file" accept="image/*" onChange={onLogoFile} className="sr-only" />
                    </label>
                    {selectedOrg.logo && (
                      <button type="button" onClick={() => setLogo(null)} className="min-h-6 text-left text-sm text-gray-600 hover:underline pointer-coarse:min-h-11">{o.logoReset}</button>
                    )}
                  </div>
                </div>
                <form onSubmit={addMember} className="mb-4 space-y-2">
                  <h3 className="font-semibold text-gray-900">{o.members}</h3>
                  <input
                    value={mEmail} onChange={e => setMEmail(e.target.value)} required type="email"
                    placeholder={o.email} aria-label={o.email}
                    className="input"
                  />
                  <div className="grid gap-2 sm:grid-cols-2">
                    <select aria-label={o.role} value={mRole} onChange={e => setMRole(e.target.value as typeof mRole)} className="input">
                      {ASSIGNABLE_ROLES.map(r => <option key={r} value={r}>{t.roles[r]}</option>)}
                    </select>
                    <select aria-label={o.scope} value={mScope} onChange={e => setMScope(e.target.value as typeof mScope)} className="input">
                      <option value="NODE">{o.scopeNode}</option>
                      <option value="SUBTREE">{o.scopeSubtree}</option>
                    </select>
                  </div>
                  <button type="submit" disabled={busy} className="btn-secondary inline-flex items-center gap-1.5 text-sm disabled:opacity-50">
                    <Plus size={16} aria-hidden="true" /> {o.addMember}
                  </button>
                </form>
                <input value={memberSearch} onChange={e => setMemberSearch(e.target.value)} placeholder={o.memberSearch} aria-label={o.memberSearch} className="input mb-2" />
                <ul className="mb-4 max-h-80 space-y-1 overflow-y-auto pr-1">
                  {filteredMembers.map(m => (
                    <li key={m.id} className="flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-sm hover:bg-gray-50">
                      <span className="min-w-0">
                        <span className="block font-medium text-gray-800 wrap-anywhere">{m.user.name || m.user.email}</span>
                        <span className="block text-sm text-gray-600 wrap-anywhere">
                          {m.user.email} · {(t.roles as Record<string, string>)[m.role] ?? m.role} · {m.scope === 'SUBTREE' ? o.scopeSubtree : o.scopeNode}
                        </span>
                      </span>
                      <button type="button" onClick={() => removeMember(m.id)} title={o.remove} aria-label={o.remove} className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-red-50 hover:text-red-700 pointer-coarse:size-11"><X size={16} aria-hidden="true" /></button>
                    </li>
                  ))}
                </ul>
                <section className="border-t border-gray-200 pt-4">
                  <h3 className="mb-1 font-semibold text-gray-900">{o.dataManagement}</h3>
                  <p className="mb-2 text-sm text-gray-600">{deleteBlocker ?? o.deleteHint}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => deleteOrganization()} disabled={busy || Boolean(deleteBlocker)} title={deleteBlocker ?? undefined} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:min-h-11"><Trash2 size={16} aria-hidden="true" /> {o.delete}</button>
                    <a href={`/api/admin/organizations/${selectedOrg.id}/export`} className="btn-secondary order-first inline-flex items-center gap-1.5 text-sm"><Download size={16} aria-hidden="true" /> {o.exportData}</a>
                    <button type="button" onClick={() => deleteOrganization(true)} disabled={busy || selectedOrg._count.enfants > 0} title={selectedOrg._count.enfants > 0 ? o.deleteBlockedChildren : undefined} className="min-h-9 rounded-lg px-2 text-sm font-medium text-red-700 hover:bg-red-50 pointer-coarse:min-h-11 disabled:cursor-not-allowed disabled:opacity-50">{o.closeOrganization}</button>
                  </div>
                  <p className="mt-2 text-sm text-gray-600">{o.closeHint}</p>
                </section>
              </>
          </section>
          )}
        </div>

        {/* Mode des échelles de risque : communes (groupe) ou par organisation (consultant) */}
        <section className="card mt-6 p-4 sm:p-6">
          <h2 className="mb-1 text-xl font-semibold text-gray-900">{o.scalesTitle}</h2>
          <p className="mb-3 text-sm text-gray-600">{o.scalesNote}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {([
              ['SHARED', o.scalesShared, o.scalesSharedDesc],
              ['PER_ORG', o.scalesPerOrg, o.scalesPerOrgDesc],
            ] as const).map(([val, label, desc]) => (
              <label key={val} className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${scalesScope === val ? 'border-ebios-400 bg-ebios-50' : 'border-gray-200 hover:bg-gray-50'}`}>
                <input type="radio" name="scalesScope" checked={scalesScope === val} onChange={() => changeScalesScope(val)} className="mt-0.5 accent-ebios-600" />
                <span>
                  <span className="block font-medium text-gray-800">{label}</span>
                  <span className="block text-sm text-gray-600">{desc}</span>
                </span>
              </label>
            ))}
          </div>
        </section>
      </EspaceParametres>
      </main>
    </div>
  )
}
