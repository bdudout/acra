-- G4d : recherche du marqueur de blocage d'un arrêté (D14e) par organisation + action + cible.
-- Additif : un index ne modifie aucune ligne (le déclencheur d'infalsifiabilité du journal n'est pas concerné).
CREATE INDEX IF NOT EXISTS "AuditLog_organizationId_action_targetType_targetId_idx" ON "AuditLog"("organizationId", "action", "targetType", "targetId");
