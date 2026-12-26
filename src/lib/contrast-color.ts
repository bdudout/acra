/**
 * Choix automatique d'une couleur de texte lisible sur un fond coloré donné.
 *
 * Les échelles ACRA (gravité, vraisemblance, matrice) utilisent des couleurs
 * configurables, parfois claires (vert, ambre, lime). Y forcer `text-white`
 * produit un contraste très faible (ex. blanc sur jaune ≈ 1.9:1). On choisit
 * ici, selon la luminance relative WCAG du fond, entre un texte sombre et un
 * texte clair — celui qui offre le meilleur contraste.
 */

export const DARK_TEXT = '#111827'  // gray-900
export const LIGHT_TEXT = '#ffffff' // white

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  let h = hex.trim().replace(/^#/, '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  }
}

function relativeLuminance({ r, g, b }: { r: number; g: number; b: number }): number {
  const f = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

/**
 * Retourne `DARK_TEXT` ou `LIGHT_TEXT`, celui qui contraste le mieux avec `hexBg`.
 * Valeur invalide → `LIGHT_TEXT` (comportement historique `text-white`).
 */
export function readableTextColor(hexBg: string): typeof DARK_TEXT | typeof LIGHT_TEXT {
  const rgb = hexToRgb(hexBg)
  if (!rgb) return LIGHT_TEXT
  const L = relativeLuminance(rgb)
  const contrastWithLight = 1.05 / (L + 0.05)            // blanc : (1.0 + 0.05) / (L + 0.05)
  const contrastWithDark = (L + 0.05) / (0.0066 + 0.05)  // gray-900 (L ≈ 0.0066)
  return contrastWithDark >= contrastWithLight ? DARK_TEXT : LIGHT_TEXT
}

/**
 * Rapport de contraste WCAG 2.1 entre un texte `hexFg` et son fond `hexBg` (1 à 21).
 * `opacite` (0 à 1) : texte atténué (classe `opacity-*`), mélangé au fond avant le calcul.
 * Couleur invalide → 1 (aucun contraste garanti).
 */
export function contrastRatio(hexFg: string, hexBg: string, opacite = 1): number {
  const fg = hexToRgb(hexFg)
  const bg = hexToRgb(hexBg)
  if (!fg || !bg) return 1
  const a = Math.min(1, Math.max(0, opacite))
  const mix = (f: number, b: number) => Math.round(a * f + (1 - a) * b)
  const L1 = relativeLuminance({ r: mix(fg.r, bg.r), g: mix(fg.g, bg.g), b: mix(fg.b, bg.b) })
  const L2 = relativeLuminance(bg)
  return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)
}

/**
 * Encre lisible sur fond blanc (4,5:1) dérivée d'une couleur configurée : la couleur elle-même si elle contraste assez,
 * sinon la même teinte assombrie. Pour les exports où le niveau est écrit en couleur. Couleur invalide → `DARK_TEXT`.
 */
export function encreSurBlanc(hex: string): string {
  const rgb = hexToRgb(hex)
  if (!rgb) return DARK_TEXT
  const enHex = (f: number) => '#' + [rgb.r, rgb.g, rgb.b].map(c => Math.round(c * f).toString(16).padStart(2, '0')).join('')
  let f = 1
  while (f > 0.1 && contrastRatio(enHex(f), LIGHT_TEXT) < 4.5) f -= 0.05
  return enHex(f)
}
