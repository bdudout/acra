-- Donnée golden (G2d) : au plus une demande EN_ATTENTE par (organisation, type, cible). Ferme la course entre deux
-- créations simultanées (creerDemande / signalerDonnee lisaient « aucune en attente » puis créaient chacune la leur).
-- Index PARTIEL : Prisma ne sait pas le décrire (aucun @@unique dans schema.prisma, commentaire à côté du modèle).

-- Doublons éventuels déjà présents (course passée) : la plus ancienne reste en attente, les suivantes sont annulées,
-- sinon la création de l'index échouerait.
UPDATE "DemandeValidation" d
SET "statut" = 'ANNULEE', "decideLe" = CURRENT_TIMESTAMP, "motifDecision" = 'Doublon annulé (migration 20261114200000)'
WHERE d."statut" = 'EN_ATTENTE'
  AND EXISTS (
    SELECT 1 FROM "DemandeValidation" o
    WHERE o."statut" = 'EN_ATTENTE' AND o."organizationId" = d."organizationId" AND o."type" = d."type" AND o."cibleId" = d."cibleId"
      AND (o."createdAt" < d."createdAt" OR (o."createdAt" = d."createdAt" AND o."id" < d."id"))
  );

CREATE UNIQUE INDEX "DemandeValidation_en_attente_unique" ON "DemandeValidation"("organizationId", "type", "cibleId") WHERE "statut" = 'EN_ATTENTE';
