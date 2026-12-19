-- Recette 2026-12-16 E-K5 : héritage partiel de la configuration d'une filiale.
-- Colonnes recopiées du parent à la création de la ligne et jamais réglées ici : elles continuent d'hériter.
-- Vide (défaut) = toutes les valeurs de la ligne sont propres : comportement inchangé pour les lignes existantes.
ALTER TABLE "OrganizationConfig" ADD COLUMN "clesHeritees" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
