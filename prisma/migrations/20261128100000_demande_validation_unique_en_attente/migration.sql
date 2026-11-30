-- Double validation (lot L1, SEC-6) : au plus UNE demande EN_ATTENTE par action et par cible. Deux requêtes
-- concurrentes passaient toutes deux le contrôle « déjà en attente ? » de creerDemande ; la seconde insertion lève
-- désormais P2002 et la demande existante est renvoyée (lib/double-validation.server).
-- Index PARTIEL : les demandes tranchées (APPROUVEE, REJETEE, ANNULEE) ne sont pas contraintes. Non exprimable dans
-- schema.prisma (cf. commentaire du modèle DemandeValidation), comme RiskItem_proposition_tic_sourceId_key.

-- Doublons éventuels déjà présents : la plus ancienne reste en attente, les suivantes sont annulées (traçables).
UPDATE "DemandeValidation" d SET "statut" = 'ANNULEE', "decideLe" = NOW(), "motifDecision" = 'Doublon annulé (migration SEC-6)'
WHERE d."statut" = 'EN_ATTENTE' AND EXISTS (
  SELECT 1 FROM "DemandeValidation" o
  WHERE o."type" = d."type" AND o."cibleId" = d."cibleId" AND o."statut" = 'EN_ATTENTE'
    AND (o."createdAt" < d."createdAt" OR (o."createdAt" = d."createdAt" AND o."id" < d."id"))
);

CREATE UNIQUE INDEX IF NOT EXISTS "DemandeValidation_en_attente_type_cibleId_key" ON "DemandeValidation"("type", "cibleId") WHERE "statut" = 'EN_ATTENTE';
