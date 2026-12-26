import {
  Activity, BadgeCheck, BookOpen, Briefcase, CalendarCheck, Cpu, Database, FileClock, Files, Gauge, Grid2X2, Landmark,
  Layers, ListChecks, Network, Route, Siren, SlidersHorizontal, type LucideIcon,
} from 'lucide-react'
import type { LandingModuleId } from '@/lib/landing-modules'

/** Icône de chaque module sur la page d'accueil publique. */
export const LANDING_ICONES: Record<LandingModuleId, LucideIcon> = {
  tiers: Network, analyses: Grid2X2, incidents: Siren, derogations: FileClock, conformite: ListChecks, registre: Layers,
  projets: Briefcase, maturite: Gauge, appetence: SlidersHorizontal, plans: CalendarCheck, strategie: Route, kri: Activity,
  rapports: Files, referentiels: BookOpen, rgpd: Database, homologations: BadgeCheck, dora: Landmark, registreIa: Cpu,
}
