-- Donnée golden (lot G2b) : statut qualité persistant sur les objets du périmètre quatre yeux (incident, contrat TIC,
-- processus, risque d'analyse, risque du registre) ; drapeau « reporté au régulateur » sur les risques.
-- Additive (expand) : les ADD COLUMN sont idempotents (IF NOT EXISTS) ; l'UPDATE de reprise ne doit tourner qu'une
-- fois (Prisma applique chaque migration une seule fois). Les demandes VALIDATION_4_YEUX / REVUE_DONNEE réutilisent
-- "DemandeValidation" (colonne "type" en texte libre) : aucune nouvelle table.

-- AlterTable
ALTER TABLE "Incident" ADD COLUMN IF NOT EXISTS "statutQualite" TEXT NOT NULL DEFAULT 'BROUILLON',
ADD COLUMN IF NOT EXISTS "qualiteValideurIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN IF NOT EXISTS "qualiteValideLe" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "contestee" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ArrangementTic" ADD COLUMN IF NOT EXISTS "statutQualite" TEXT NOT NULL DEFAULT 'BROUILLON',
ADD COLUMN IF NOT EXISTS "qualiteValideurIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN IF NOT EXISTS "qualiteValideLe" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "contestee" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Processus" ADD COLUMN IF NOT EXISTS "statutQualite" TEXT NOT NULL DEFAULT 'BROUILLON',
ADD COLUMN IF NOT EXISTS "qualiteValideurIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN IF NOT EXISTS "qualiteValideLe" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "contestee" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Risque" ADD COLUMN IF NOT EXISTS "statutQualite" TEXT NOT NULL DEFAULT 'BROUILLON',
ADD COLUMN IF NOT EXISTS "qualiteValideurIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN IF NOT EXISTS "qualiteValideLe" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "contestee" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "reporteRegulateur" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "RiskItem" ADD COLUMN IF NOT EXISTS "statutQualite" TEXT NOT NULL DEFAULT 'BROUILLON',
ADD COLUMN IF NOT EXISTS "qualiteValideurIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN IF NOT EXISTS "qualiteValideLe" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "contestee" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "reporteRegulateur" BOOLEAN NOT NULL DEFAULT false;

-- Reprise de l'existant : les lignes déjà présentes sont des données en service ; les poser en VALIDE évite une
-- régression d'affichage (« 100 % brouillon ») et le quatre yeux n'est pas rétroactif. Seules les lignes encore au
-- défaut, sans date de validation, sont reprises (Prisma n'applique la migration qu'une fois).
UPDATE "Incident" SET "statutQualite" = 'VALIDE' WHERE "statutQualite" = 'BROUILLON' AND "qualiteValideLe" IS NULL;
UPDATE "ArrangementTic" SET "statutQualite" = 'VALIDE' WHERE "statutQualite" = 'BROUILLON' AND "qualiteValideLe" IS NULL;
UPDATE "Processus" SET "statutQualite" = 'VALIDE' WHERE "statutQualite" = 'BROUILLON' AND "qualiteValideLe" IS NULL;
UPDATE "Risque" SET "statutQualite" = 'VALIDE' WHERE "statutQualite" = 'BROUILLON' AND "qualiteValideLe" IS NULL;
UPDATE "RiskItem" SET "statutQualite" = 'VALIDE' WHERE "statutQualite" = 'BROUILLON' AND "qualiteValideLe" IS NULL;
