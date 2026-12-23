/**
 * secret-crypto.ts — Chiffrement au repos des secrets applicatifs (F005 / CWE-312).
 *
 * Chiffre les secrets sensibles (Client Secret OIDC, clés/secret SMS) AVANT
 * persistance en base, et les déchiffre à la lecture. Algorithme : AES-256-GCM
 * (confidentialité + intégrité authentifiée via le tag GCM).
 *
 * Format stocké : `enc:v1:<iv_b64>:<tag_b64>:<ciphertext_b64>`
 *
 * Clé : dérivée par scrypt depuis `SECRETS_ENCRYPTION_KEY` (recommandé, dédiée)
 * ou, à défaut, `NEXTAUTH_SECRET`. La clé est lue paresseusement (à l'appel) pour
 * rester testable et ne pas bloquer le démarrage si la fonctionnalité n'est pas utilisée.
 *
 * Rétro-compatibilité : une valeur SANS préfixe `enc:v1:` est considérée comme un
 * secret en clair hérité (legacy) et renvoyée telle quelle par decryptSecret ; elle
 * sera chiffrée au prochain enregistrement. Aucune migration de schéma n'est requise.
 *
 * Passage à la clé dédiée : jusqu'à la 1.0.6, docker-compose.yml ne transmettait pas
 * SECRETS_ENCRYPTION_KEY ; les secrets y sont chiffrés avec NEXTAUTH_SECRET. La lecture essaie donc
 * la clé dédiée PUIS NEXTAUTH_SECRET, et tout secret réécrit l'est avec la clé dédiée.
 *
 * ⚠️ Si aucune des deux clés ne convient, decryptSecret renvoie `null` (l'admin devra ressaisir le
 *    secret) : ne pas changer NEXTAUTH_SECRET tant que des secrets anciens n'ont pas été réenregistrés.
 */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto'

const PREFIX = 'enc:v1:'
const SALT = 'acra-secret-crypto-v1' // sel applicatif fixe pour une dérivation stable

const readMaterials = (): string[] =>
  [...new Set([process.env.SECRETS_ENCRYPTION_KEY, process.env.NEXTAUTH_SECRET].filter((m): m is string => !!m))]

/** Clés utilisables, la clé d'écriture en premier (clé dédiée, puis repli de lecture NEXTAUTH_SECRET). */
function keyMaterials(): string[] {
  const materials = readMaterials()
  if (!materials.length) {
    throw new Error(
      'secret-crypto: SECRETS_ENCRYPTION_KEY (ou NEXTAUTH_SECRET) requis pour chiffrer les secrets'
    )
  }
  return materials
}

const deriveKey = (material: string): Buffer => scryptSync(material, SALT, 32)

/**
 * Chiffre un secret. Préserve null/undefined/'' ; idempotent sur une valeur déjà chiffrée.
 */
export function encryptSecret<T extends string | null | undefined>(plaintext: T): T {
  if (plaintext == null || plaintext === '') return plaintext
  if (plaintext.startsWith(PREFIX)) return plaintext // déjà chiffré

  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', deriveKey(keyMaterials()[0]), iv)
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return (PREFIX +
    [iv.toString('base64'), tag.toString('base64'), ct.toString('base64')].join(':')) as T
}

/** Déchiffre avec UNE clé ; `null` si elle ne convient pas ou si la donnée est altérée (tag GCM). */
function decryptWith(value: string, material: string): string | null {
  try {
    const [ivB64, tagB64, ctB64] = value.slice(PREFIX.length).split(':')
    const iv = Buffer.from(ivB64, 'base64')
    const tag = Buffer.from(tagB64, 'base64')
    const ct = Buffer.from(ctB64, 'base64')
    const decipher = createDecipheriv('aes-256-gcm', deriveKey(material), iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8')
  } catch {
    return null
  }
}

/**
 * Déchiffre un secret. Renvoie une valeur en clair héritée telle quelle (legacy),
 * et `null` si le déchiffrement échoue (clés changées ou donnée altérée).
 */
export function decryptSecret(value: string | null | undefined): string | null | undefined {
  if (value == null || value === '') return value
  if (!value.startsWith(PREFIX)) return value // legacy plaintext — lecture transparente

  for (const material of readMaterials()) {
    const plain = decryptWith(value, material)
    if (plain !== null) return plain
  }
  console.warn('[secret-crypto] déchiffrement impossible (clé modifiée ou donnée altérée)')
  return null
}

/**
 * Met un secret STOCKÉ au format courant avant réécriture : en clair ou chiffré avec l'ancienne clé →
 * rechiffré avec la clé dédiée ; déjà à jour, vide ou illisible → inchangé.
 */
export function reencryptSecret<T extends string | null | undefined>(stored: T): T {
  if (!stored) return stored
  if (stored.startsWith(PREFIX) && decryptWith(stored, keyMaterials()[0]) !== null) return stored
  const plain = decryptSecret(stored)
  return plain ? encryptSecret(plain) as T : stored
}

// ─── Secrets jamais renvoyés au navigateur (audit 2026-10-01) ────────────────
// Les routes de configuration d'instance (SMTP, SIEM, SSO, SMS) renvoyaient le
// secret DÉCHIFFRÉ à l'UI : une XSS ou une session détournée suffisait à
// l'exfiltrer. L'UI reçoit désormais un marqueur ; le renvoyer tel quel (ou ne pas
// envoyer le champ) conserve le secret stocké ; une chaîne vide/null l'efface.

/** Marqueur affiché à la place d'un secret configuré. */
export const SECRET_PLACEHOLDER = '[CONFIGURED]'

/** Valeur exposée à l'UI pour un secret stocké : le marqueur, ou null si absent. */
export function maskSecret(stored: string | null | undefined): string | null {
  return stored ? SECRET_PLACEHOLDER : null
}

/**
 * Valeur à PERSISTER (chiffrée) à partir de la saisie : marqueur ou champ absent →
 * secret stocké conservé (rechiffré si besoin) ; vide/null → effacement ; sinon nouveau secret chiffré.
 */
export function resolveSubmittedSecret(submitted: string | null | undefined, stored: string | null | undefined): string | null {
  if (submitted === undefined || submitted === SECRET_PLACEHOLDER) return reencryptSecret(stored) ?? null
  const v = submitted?.trim()
  return v ? encryptSecret(v) : null
}
