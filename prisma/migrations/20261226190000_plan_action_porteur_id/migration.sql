-- Responsable d'une action identifié à l'écriture (docs/specs/plan-action-unique.md, R4). Migration additive.
ALTER TABLE "PlanAction" ADD COLUMN     "porteurId" TEXT;

-- Reprise de l'existant : le responsable déjà écrit est relié à son compte s'il désigne exactement UN membre actif de
-- l'organisation (adresse e-mail, sinon nom). Nom ambigu, équipe ou service : reste vide, la gouvernance répond.
UPDATE "PlanAction" p SET "porteurId" = m.id
FROM (
  SELECT p2.id AS plan, min(u.id) AS id
  FROM "PlanAction" p2
  JOIN "OrgMembership" o ON o."organizationId" = p2."organizationId"
  JOIN "User" u ON u.id = o."userId" AND u."isActive"
  WHERE lower(btrim(p2.porteur)) <> '' AND lower(btrim(p2.porteur)) IN (lower(u.email), lower(btrim(u.name)))
  GROUP BY p2.id HAVING count(DISTINCT u.id) = 1
) m
WHERE m.plan = p.id AND p."porteurId" IS NULL;
