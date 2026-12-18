// ─── Transfert SIEM — accès serveur (config + livraison) ─────────────────────
// Lit la config SIEM (singleton, mémoïsée), décide via la lib pure `siem.ts` et
// livre l'événement au SIEM externe (POST JSON) et/ou sur stdout structuré.
// Appelé par `auditLog` (lib/logger) en best-effort : ne bloque ni ne fait
// jamais échouer la requête. Un SIEM est souvent INTERNE : l'ops déclare les
// destinations autorisées (env SIEM_ALLOWED_HOSTS, hôtes ou CIDR) et l'envoi y est
// direct. Sans allowlist, l'envoi passe par le client anti-SSRF (HTTPS, IP publiques
// seulement) : plus de pivot vers le réseau interne par défaut. Audit SEC-9.

import { logger, type AuditAction } from './logger'
import { decryptSecret } from './secret-crypto'
import { safeHttpsRequest } from './safe-fetch.server'
import {
  shouldForward, buildSiemEvent, cleanSiemCategories,
  parseSiemAllowlist, isSiemDestinationAllowed,
  type SiemEventCtx, type SiemConfigLite,
} from './siem'

interface SiemConfigRow extends SiemConfigLite {
  endpoint: string | null
  authHeader: string | null
  includeStdout: boolean
}

const DELIVERY_TIMEOUT_MS = 4000
const CACHE_TTL_MS = 10_000
let cached: { at: number; cfg: SiemConfigRow | null } | null = null

/** Invalide le cache (après mise à jour de la config). */
export function invalidateSiemCache(): void { cached = null; lastPersist = null }

// Persistance throttlée du dernier résultat de livraison. Écrire lastDelivery* en
// base à CHAQUE événement transféré ferait une écriture DB par événement (flux
// d'audit chargé). On ne persiste donc que si le statut ok change ou si un délai
// minimal s'est écoulé — la trace reste fraîche pour l'UI admin sans marteler la DB.
const PERSIST_MIN_INTERVAL_MS = 30_000
let lastPersist: { at: number; ok: boolean } | null = null

async function persistDeliveryTrace(res: { ok: boolean; code?: number; error?: string }): Promise<void> {
  const now = Date.now()
  if (lastPersist && lastPersist.ok === res.ok && now - lastPersist.at < PERSIST_MIN_INTERVAL_MS) return
  lastPersist = { at: now, ok: res.ok }
  try {
    const { prisma } = await import('./prisma')
    await prisma.siemConfig.update({
      where: { id: 'global' },
      data: { lastDeliveryOk: res.ok, lastDeliveryAt: new Date(), lastError: res.ok ? null : (res.error ?? `HTTP ${res.code}`) },
    })
    // NB : on NE vide PAS le cache de config ici — lastDelivery* ne fait pas partie
    // des champs de décision (enabled/endpoint/categories) et le cache reste valide.
  } catch { /* trace best-effort */ }
}

async function readConfig(): Promise<SiemConfigRow | null> {
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.cfg
  try {
    const { prisma } = await import('./prisma')
    const row = await prisma.siemConfig.findUnique({ where: { id: 'global' } })
    const cfg: SiemConfigRow | null = row
      ? {
          enabled: !!row.enabled,
          endpoint: row.endpoint ?? null,
          authHeader: row.authHeader ?? null,
          categories: cleanSiemCategories(row.categories),
          includeStdout: row.includeStdout !== false,
        }
      : null
    cached = { at: Date.now(), cfg }
    return cfg
  } catch {
    return null
  }
}

/** Livraison HTTP d'un événement au SIEM (best-effort). Renvoie ok + code/erreur. */
export async function deliverSiemEvent(
  endpoint: string,
  authHeader: string | null,
  event: unknown,
): Promise<{ ok: boolean; code?: number; error?: string }> {
  // Allowlist réseau (ops) : si SIEM_ALLOWED_HOSTS est défini, la destination DOIT
  // en faire partie (hôte exact ou CIDR IPv4). Défense SSRF : un endpoint mal
  // configuré/altéré ne peut plus pivoter vers un service interne arbitraire.
  // Vide ⇒ client anti-SSRF ci-dessous : HTTPS public uniquement (IP privées, littéraux IP
  // et HTTP refusés). Un SIEM interne ou en HTTP doit donc être déclaré dans SIEM_ALLOWED_HOSTS
  // (transmise par docker-compose.yml ; voir docs/runbook-exploitation.md).
  const allowlist = parseSiemAllowlist(process.env.SIEM_ALLOWED_HOSTS)
  if (!isSiemDestinationAllowed(endpoint, allowlist)) {
    return { ok: false, error: 'siem_refuse' }
  }

  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': 'ACRA-SIEM/1',
    ...(authHeader ? { Authorization: authHeader } : {}),
  }
  const body = JSON.stringify(event)
  // Codes d'erreur stables : aucun message système n'est renvoyé (anti-sondage de ports). Audit SEC-9.
  if (allowlist.length > 0) {
    // Destinations explicitement autorisées par l'ops (hôtes exacts / CIDR, souvent INTERNES : Splunk HEC,
    // Elastic…) : envoi direct, sans redirection. L'allowlist borne déjà la cible.
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), DELIVERY_TIMEOUT_MS)
    try {
      const res = await fetch(endpoint, { method: 'POST', headers, body, redirect: 'manual', signal: controller.signal })
      return res.ok ? { ok: true, code: res.status } : { ok: false, code: res.status, error: `siem_http_${res.status}` }
    } catch {
      return { ok: false, error: 'siem_injoignable' }
    } finally {
      clearTimeout(timer)
    }
  }
  // Aucune allowlist : client anti-SSRF (DNS validé dans la socket, HTTPS imposé, IP privées et littéraux
  // refusés, pas de redirection, réponse bornée). Un SIEM interne doit donc être déclaré dans SIEM_ALLOWED_HOSTS.
  try {
    const res = await safeHttpsRequest(endpoint, { method: 'POST', headers, body, timeoutMs: DELIVERY_TIMEOUT_MS, maxBytes: 65_536 })
    const ok = res.status >= 200 && res.status < 300
    return ok ? { ok, code: res.status } : { ok, code: res.status, error: `siem_http_${res.status}` }
  } catch (e) {
    const m = e instanceof Error ? e.message : ''
    const refused = m === 'url_non_autorisee' || m === 'url_resout_ip_privee'
    return { ok: false, error: refused ? 'siem_refuse' : 'siem_injoignable' }
  }
}

/**
 * Transfère un événement d'audit au SIEM si le journal correspondant est activé.
 * Best-effort : jamais d'exception propagée à l'appelant.
 */
export async function forwardToSiem(action: AuditAction, ctx: SiemEventCtx): Promise<void> {
  try {
    const cfg = await readConfig()
    if (!cfg) return
    if (!shouldForward(cfg, action, ctx.details)) return
    const event = buildSiemEvent(action, ctx)

    // (1) Émission JSON structuré sur stdout (log-shipper Filebeat/Fluentd).
    if (cfg.includeStdout) logger.info(`SIEM:${event.category}:${action}`, { siem: true, ...event })

    // (2) Livraison HTTP au SIEM externe.
    const res = await deliverSiemEvent(cfg.endpoint!, decryptSecret(cfg.authHeader) ?? null, event)
    await persistDeliveryTrace(res)
  } catch {
    /* le transfert SIEM ne doit jamais casser une requête */
  }
}
