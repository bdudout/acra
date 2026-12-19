-- Recette 2026-12-16 : option « L'administrateur peut valider les risques du registre ».
-- Quand elle est active, l'ADMIN de l'organisation compte comme valideur des risques (registre, analyses) en plus du
-- RISK_MANAGER et du RSSI. Désactivée par défaut : comportement inchangé pour les organisations existantes.
ALTER TABLE "OrganizationConfig" ADD COLUMN "adminValideurRisquesActive" BOOLEAN NOT NULL DEFAULT false;
