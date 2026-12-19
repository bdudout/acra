-- Arbitrage de droits 1.0.6 : SoA (déclaration d'applicabilité) téléchargeable par les rôles en lecture seule (Lecteur, Métier) : option à 3 niveaux, désactivée par défaut.
-- Migration additive : comportement inchangé pour les organisations existantes.
ALTER TABLE "OrganizationConfig" ADD COLUMN "soaLectureSeuleActive" BOOLEAN NOT NULL DEFAULT false;
