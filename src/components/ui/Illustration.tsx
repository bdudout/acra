// ─── Illustrations de l'interface ─────────────────────────────────────────────
// Fichiers `public/illustrations/{id}.svg`, avec une version `-sombre`. Décoratives : le texte voisin dit tout.
// L'animation est dans le SVG : elle joue une fois et respecte la préférence « moins d'animations ».
/* eslint-disable @next/next/no-img-element -- SVG statiques : next/image n'apporte rien */

export type IllustrationId =
  | 'A1' | 'A2' | 'A3' | 'A4' | 'A5' | 'C2' | 'E1' | 'E2' | 'E3' | 'T1' | 'T2'
  | 'I1' | 'P1' | 'P2' | 'P3' | 'S1' | 'S2'
  | 'M01' | 'M02' | 'M03' | 'M04' | 'M05' | 'M06' | 'M07' | 'M08' | 'M09'
  | 'M10' | 'M11' | 'M12' | 'M13' | 'M14' | 'M15' | 'M16' | 'M17' | 'M18'
  | 'R1' | 'R2' | 'R3' | 'R4' | 'N1' | 'N2' | 'N3' | 'N4' | 'N5' | 'N6' | 'N7' | 'N8'
  | 'V1' | 'V2' | 'V3' | 'V4' | 'V5' | 'V6' | 'V7' | 'V8' | 'V9' | 'V10' | 'V11' | 'V12'
  | 'V13' | 'V14' | 'V15' | 'V16' | 'V17' | 'V18' | 'V19' | 'V20' | 'V21' | 'V22'
  | 'V23' | 'V24' | 'V25' | 'V26' | 'V27' | 'V28' | 'V29' | 'V30' | 'V31' | 'V32'
  | 'G1' | 'G2' | 'G3' | 'G4' | 'G5' | 'G6' | 'G7' | 'G8' | 'G9' | 'G10' | 'K1' | 'K2' | 'K6'
  | 'B1' | 'B2' | 'B3' | 'B4' | 'B5' | 'B6' | 'B7' | 'B8' | 'X1' | 'X2'

export const TAILLE_ECRAN_VIDE = 'mx-auto mb-3 h-[120px] w-40 sm:h-[150px] sm:w-[200px]'

/** M, R et N n'existent qu'en version claire : toujours avec `theme="clair"`. `theme` fixe la version sur un fond qui ne suit pas le thème. Une image masquée n'est pas téléchargée (lazy). */
export default function Illustration({ id, className = TAILLE_ECRAN_VIDE, theme }: { id: IllustrationId; className?: string; theme?: 'clair' | 'sombre' }) {
  const image = (nom: string, affichage: string) => (
    <img src={`/illustrations/${nom}.svg`} alt="" aria-hidden="true" loading="lazy" data-illustration={id} className={`${affichage} ${className}`} />
  )
  if (theme) return image(theme === 'sombre' ? `${id}-sombre` : id, 'block')
  return <>{image(id, 'block dark:hidden')}{image(`${id}-sombre`, 'hidden dark:block')}</>
}
