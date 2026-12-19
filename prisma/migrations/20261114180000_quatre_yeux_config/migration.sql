-- Lot G2c-1 (D10/D11) : configuration du contrôle quatre yeux à 3 niveaux, remplace doubleValidationActive (conservée, plus lue).
ALTER TABLE "OrganizationConfig" ADD COLUMN "quatreYeuxNiveau" TEXT NOT NULL DEFAULT 'DESACTIVE';
ALTER TABLE "OrganizationConfig" ADD COLUMN "quatreYeuxActions" JSONB;
ALTER TABLE "OrganizationConfig" ADD COLUMN "validationAnalyseSystematique" BOOLEAN NOT NULL DEFAULT false;

-- Rétrocompatibilité : les organisations qui avaient activé la double validation gardent tout le périmètre.
UPDATE "OrganizationConfig" SET "quatreYeuxNiveau" = 'ACTIF' WHERE "doubleValidationActive" = true;
