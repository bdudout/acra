-- Arbitrage de droits 1.0.6 : Plans d'action des analyses privées visibles en lecture seule par la 2e ligne (CONTROLEUR, CONFORMITE, DPO) : option à 3 niveaux, désactivée par défaut.
-- Migration additive : comportement inchangé pour les organisations existantes.
ALTER TABLE "OrganizationConfig" ADD COLUMN "plansPrivesSecondeLigneActive" BOOLEAN NOT NULL DEFAULT false;
