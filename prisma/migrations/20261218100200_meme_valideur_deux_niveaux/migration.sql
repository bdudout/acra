-- Arbitrage de droits 1.0.6 : Double validation : la même personne peut valider les deux niveaux (organisations d'une seule personne) : option à 3 niveaux, désactivée par défaut.
-- Migration additive : comportement inchangé pour les organisations existantes.
ALTER TABLE "OrganizationConfig" ADD COLUMN "memeValideurDeuxNiveauxActive" BOOLEAN NOT NULL DEFAULT false;
