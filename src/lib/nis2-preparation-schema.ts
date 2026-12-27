// Validation de la saisie de la préparation NIS 2 (PATCH /api/organizations/[orgId]/nis2). R9 : dates, nom et e-mail
// professionnel du contact seulement ; tout autre champ est refusé.
import { z } from 'zod'
import { EFFECTIFS, FINANCES, SECTEURS_NIS2, STATUTS_NIS2, TYPES_ENTITE } from './nis2-preparation'

/** Jour AAAA-MM-JJ réel, déjà passé (un jour de marge pour les fuseaux), ou null pour l'effacer. */
const jourPasse = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => {
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && v >= '2000-01-01' && d.getTime() <= Date.now() + 86_400_000
}).nullable()

export const schemaSaisieNis2 = z.strictObject({
  statut: z.enum(STATUTS_NIS2),
  reponses: z.strictObject({ type: z.enum(TYPES_ENTITE), secteur: z.enum(SECTEURS_NIS2), effectif: z.enum(EFFECTIFS), finances: z.enum(FINANCES) }).partial().nullable(),
  preEnregistreLe: jourPasse,
  contactNom: z.string().trim().min(1).max(120).nullable(),
  contactEmail: z.string().trim().max(254).pipe(z.email()).nullable(),
  mesuresApprouveesLe: jourPasse,
  directionFormeeLe: jourPasse,
  contactAnssiVerifieLe: jourPasse,
  exerciceLe: jourPasse,
  referentiel: z.string().trim().min(1).max(60).nullable(),
}).partial().refine(o => Object.keys(o).length > 0)

export type SaisieNis2 = z.infer<typeof schemaSaisieNis2>
