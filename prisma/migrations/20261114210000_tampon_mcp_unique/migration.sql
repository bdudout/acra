-- Tampon MCP unique (spec puits-donnees-golden-reporting §5) : nature UNITAIRE | LOT, idempotence par organisation,
-- expiration (défaut 30 jours, appliquée par le cron des relances), acceptation totale ou partielle d'un LOT.
-- ADDITIVE et rétrocompatible : colonnes avec défaut ou facultatives ; statut gagne la valeur 'EXPIREE' (texte libre).

ALTER TABLE "McpProposal" ADD COLUMN "nature" TEXT NOT NULL DEFAULT 'UNITAIRE';
ALTER TABLE "McpProposal" ADD COLUMN "idempotencyKey" TEXT;
ALTER TABLE "McpProposal" ADD COLUMN "expiresAt" TIMESTAMP(3);
ALTER TABLE "McpProposal" ADD COLUMN "acceptation" TEXT;
ALTER TABLE "McpProposal" ADD COLUMN "lignesAcceptees" JSONB;

-- Lignes existantes : nature déduite du type (cf. TYPES_LOT de lib/mcp/tampon.ts).
UPDATE "McpProposal" SET "nature" = 'LOT' WHERE "type" IN ('analysis_import', 'analysis_create', 'pssi', 'projet360');

-- Propositions encore en attente : délai de grâce de 30 jours à compter de la migration (pas du dépôt, pour ne pas
-- expirer d'un coup l'existant au premier passage du cron). Les propositions déjà traitées restent sans échéance.
UPDATE "McpProposal" SET "expiresAt" = NOW() + INTERVAL '30 days' WHERE "statut" = 'EN_ATTENTE';

-- Idempotence : au plus une proposition par (organisation, clé). Les lignes existantes ont une clé NULL (non contrainte).
CREATE UNIQUE INDEX "McpProposal_organizationId_idempotencyKey_key" ON "McpProposal"("organizationId", "idempotencyKey");

-- Passage d'expiration du cron : EN_ATTENTE dont l'échéance est passée.
CREATE INDEX "McpProposal_statut_expiresAt_idx" ON "McpProposal"("statut", "expiresAt");
