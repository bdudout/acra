-- G5b : récapitulatif périodique « Mes actions » par e-mail. Additif : préférence de la personne (activée par défaut)
-- et date du dernier envoi (null = jamais envoyé).
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "recapActionsActif" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "recapActionsEnvoyeLe" TIMESTAMP(3);
