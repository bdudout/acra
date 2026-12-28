-- Préparation NIS 2 (docs/specs/preparation-nis2.md) : une table dédiée et une option d'organisation, activée par défaut.
-- Migration additive : la version précédente de l'application ignore la table et la colonne.
-- AlterTable
ALTER TABLE "OrganizationConfig" ADD COLUMN     "nis2Active" BOOLEAN NOT NULL DEFAULT true;

-- Lignes existantes des filiales : la nouvelle option n'y a jamais été réglée, elle reste donc héritée du parent (clesHeritees).
-- La racine garde une valeur propre, comme toute ligne racine.
UPDATE "OrganizationConfig" c SET "clesHeritees" = array_append(c."clesHeritees", 'nis2Active')
FROM "Organization" o WHERE o."id" = c."id" AND o."parentId" IS NOT NULL AND NOT ('nis2Active' = ANY(c."clesHeritees"));

-- CreateTable
CREATE TABLE "PreparationNis2" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'A_DETERMINER',
    "statutConfirmeLe" TIMESTAMP(3),
    "reponses" JSONB,
    "preEnregistreLe" DATE,
    "contactNom" TEXT,
    "contactEmail" TEXT,
    "mesuresApprouveesLe" DATE,
    "directionFormeeLe" DATE,
    "contactAnssiVerifieLe" DATE,
    "exerciceLe" DATE,
    "referentiel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PreparationNis2_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PreparationNis2_organizationId_key" ON "PreparationNis2"("organizationId");

-- AddForeignKey
ALTER TABLE "PreparationNis2" ADD CONSTRAINT "PreparationNis2_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
