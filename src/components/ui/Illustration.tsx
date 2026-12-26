// ─── Illustrations de l'interface ─────────────────────────────────────────────
// Fichiers `public/illustrations/{id}.svg`, avec une version `-sombre`. Décoratives : le texte voisin dit tout.
// L'animation est dans le SVG : elle joue une fois et respecte la préférence « moins d'animations ».
/* eslint-disable @next/next/no-img-element -- SVG statiques : next/image n'apporte rien */

export type IllustrationId =
  | 'A1' | 'A2' | 'A3' | 'A4' | 'A5' | 'C2' | 'E1' | 'E2' | 'E3' | 'T1' | 'T2'
  | 'V1' | 'V2' | 'V3' | 'V4' | 'V5' | 'V6' | 'V7' | 'V8' | 'V9' | 'V10' | 'V11' | 'V12'

export const TAILLE_ECRAN_VIDE = 'mx-auto mb-3 h-[120px] w-40 sm:h-[150px] sm:w-[200px]'

/** `theme` fixe la version sur un fond qui ne suit pas le thème. Une image masquée n'est pas téléchargée (lazy). */
export default function Illustration({ id, className = TAILLE_ECRAN_VIDE, theme }: { id: IllustrationId; className?: string; theme?: 'clair' | 'sombre' }) {
  const image = (nom: string, affichage: string) => (
    <img src={`/illustrations/${nom}.svg`} alt="" aria-hidden="true" loading="lazy" data-illustration={id} className={`${affichage} ${className}`} />
  )
  if (theme) return image(theme === 'sombre' ? `${id}-sombre` : id, 'block')
  return <>{image(id, 'block dark:hidden')}{image(`${id}-sombre`, 'hidden dark:block')}</>
}
