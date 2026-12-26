-- Un seul plan d'action (docs/specs/plan-action-unique.md) : ajustements d'une action, références vers les outils de suivi,
-- option « accord du responsable » (désactivée par défaut). Migration additive : comportement inchangé pour l'existant.
-- AlterTable
ALTER TABLE "PlanAction" ADD COLUMN     "identifiantsExternes" JSONB,
ADD COLUMN     "lienExterne" TEXT,
ADD COLUMN     "referenceInterne" TEXT;

-- AlterTable
ALTER TABLE "OrganizationConfig" ADD COLUMN     "ajustementsAccordPorteurActive" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "PlanActionAjustement" (
    "id" TEXT NOT NULL,
    "planActionId" TEXT NOT NULL,
    "intitule" TEXT NOT NULL,
    "motif" TEXT,
    "lienType" TEXT,
    "lienTargetId" TEXT,
    "lienRef" TEXT,
    "lienLabel" TEXT,
    "echeanceSouhaitee" TIMESTAMP(3),
    "statut" TEXT NOT NULL DEFAULT 'RETENU',
    "demandeurId" TEXT,
    "demandeurNom" TEXT,
    "vuLe" TIMESTAMP(3),
    "decideLe" TIMESTAMP(3),
    "decideParId" TEXT,
    "motifRefus" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanActionAjustement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlanActionAjustement_planActionId_idx" ON "PlanActionAjustement"("planActionId");

-- AddForeignKey
ALTER TABLE "PlanActionAjustement" ADD CONSTRAINT "PlanActionAjustement_planActionId_fkey" FOREIGN KEY ("planActionId") REFERENCES "PlanAction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

