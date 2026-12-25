import { AlertTriangle, CheckCircle2, Clock3, FileWarning } from 'lucide-react'
import type { DerogationDashboard as Dashboard } from '@/lib/derogation-dashboard'

export default function DerogationsDashboard({ dashboard, labels }: { dashboard: Dashboard; labels: { title: string; active: string; expiringSoon: string; expired: string; pending: string } }) {
  // Valeurs neutres ; seuls une échéance proche et un retard réels prennent une couleur (avec leur icône et leur libellé).
  const items = [
    { value: dashboard.active, label: labels.active, Icon: CheckCircle2, style: 'text-gray-900' },
    { value: dashboard.expiringSoon, label: labels.expiringSoon, Icon: Clock3, style: dashboard.expiringSoon > 0 ? 'text-amber-700' : 'text-gray-900' },
    { value: dashboard.expired, label: labels.expired, Icon: AlertTriangle, style: dashboard.expired > 0 ? 'text-red-700' : 'text-gray-900' },
    { value: dashboard.pending, label: labels.pending, Icon: FileWarning, style: 'text-gray-900' },
  ]
  return <section aria-label={labels.title} className="mb-6">
    <h2 className="sr-only">{labels.title}</h2>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{items.map(({ value, label, Icon, style }) => <div key={label} className="card px-4 py-3">
      <div className="flex items-center gap-1.5 text-sm text-gray-600"><Icon size={16} aria-hidden="true" /><span>{label}</span></div>
      <div className={`text-2xl font-bold tabular-nums ${style}`}>{value}</div>
    </div>)}</div>
  </section>
}
