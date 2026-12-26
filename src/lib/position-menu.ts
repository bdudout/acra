// ─── Position d'un menu flottant dans l'écran ─────────────────────────────────
// Logique pure : le menu est en `position: fixed` pour échapper aux conteneurs défilants (tableaux, barre de navigation).
// Il s'aligne sur un bord du déclencheur, reste dans l'écran et s'ouvre vers le haut si la place manque en bas.

export type AlignementMenu = 'debut' | 'fin'
interface Boite { top: number; bottom: number; left: number; right: number }
interface Taille { width: number; height: number }

const MARGE = 8
const ECART = 4

export function positionMenu(declencheur: Boite, menu: Taille, ecran: Taille, alignement: AlignementMenu): { top: number; left: number; maxHeight: number } {
  const voulu = alignement === 'debut' ? declencheur.left : declencheur.right - menu.width
  const left = Math.max(MARGE, Math.min(voulu, ecran.width - MARGE - menu.width))
  const enBas = ecran.height - declencheur.bottom - ECART - MARGE
  const enHaut = declencheur.top - ECART - MARGE
  if (menu.height <= enBas || enBas >= enHaut) return { top: declencheur.bottom + ECART, left, maxHeight: Math.max(0, enBas) }
  return { top: Math.max(MARGE, declencheur.top - ECART - menu.height), left, maxHeight: enHaut }
}
