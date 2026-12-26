// ─── Cadre des pages de connexion et d'inscription ────────────────────────────
// Grand écran : illustration à gauche, formulaire à droite. En dessous de 1024 px, le formulaire seul.
import type { ReactNode } from 'react'

export default function AuthCadre({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-linear-to-br from-ebios-950 to-ebios-800 lg:grid lg:grid-cols-2">
      <div aria-hidden="true" className="sticky top-0 hidden h-screen overflow-hidden lg:block">
        {/* eslint-disable-next-line @next/next/no-img-element -- SVG statique : next/image n'apporte rien */}
        <img src="/illustrations/C1.svg" alt="" loading="lazy" className="size-full object-cover" />
      </div>
      <div className="flex min-h-screen items-center justify-center p-4">{children}</div>
    </div>
  )
}
