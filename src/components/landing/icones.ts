import {
  Activity, BadgeCheck, BookOpen, Briefcase, CalendarCheck, Cpu, Database, FileClock, Files, Gauge, Grid2X2, Landmark,
  Layers, ListChecks, Network, Route, Siren, SlidersHorizontal, type LucideIcon,
} from 'lucide-react'
import type { IllustrationId } from '@/components/ui/Illustration'
import type { LandingModuleId } from '@/lib/landing-modules'

/** Icône de chaque module dans la démonstration de la page d'accueil publique. */
export const LANDING_ICONES: Record<LandingModuleId, LucideIcon> = {
  tiers: Network, analyses: Grid2X2, incidents: Siren, derogations: FileClock, conformite: ListChecks, registre: Layers,
  projets: Briefcase, maturite: Gauge, appetence: SlidersHorizontal, plans: CalendarCheck, strategie: Route, kri: Activity,
  rapports: Files, referentiels: BookOpen, rgpd: Database, homologations: BadgeCheck, dora: Landmark, registreIa: Cpu,
}

/** Dessin de chaque module dans le catalogue. */
export const LANDING_ILLUSTRATIONS: Record<LandingModuleId, IllustrationId> = {
  analyses: 'M01', tiers: 'M02', projets: 'M03', registre: 'M04', maturite: 'M05', appetence: 'M06',
  plans: 'M07', strategie: 'M08', incidents: 'M09', derogations: 'M10', kri: 'M11', rapports: 'M12',
  conformite: 'M13', referentiels: 'M14', rgpd: 'M15', homologations: 'M16', dora: 'M17', registreIa: 'M18',
}
