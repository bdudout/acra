-- Responsable d'une action identifié à l'écriture (docs/specs/plan-action-unique.md, R4). Migration additive.
ALTER TABLE "PlanAction" ADD COLUMN     "porteurId" TEXT;

-- Reprise de l'existant : le responsable déjà écrit est relié à son compte seulement s'il est l'adresse e-mail exacte d'un
-- membre actif de l'organisation. Jamais par le nom, que chacun modifie dans son profil : le champ reste alors vide et la
-- gouvernance répond.
UPDATE "PlanAction" p SET "porteurId" = m.id
FROM (
  SELECT p2.id AS plan, min(u.id) AS id
  FROM "PlanAction" p2
  JOIN "OrgMembership" o ON o."organizationId" = p2."organizationId"
  JOIN "User" u ON u.id = o."userId" AND u."isActive"
  WHERE lower(btrim(p2.porteur)) = lower(u.email)
  GROUP BY p2.id HAVING count(DISTINCT u.id) = 1
) m
WHERE m.plan = p.id AND p."porteurId" IS NULL;
