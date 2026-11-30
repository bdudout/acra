-- Journal d'audit (SEC-3, audit 2026-11-28) :
-- 1) Les ancres de purge de rétention (`AuditPurge`) sont en INSERTION SEULE. La vérification de la chaîne repart de la
--    plus haute ancre (lib/audit-chaine.server) : modifier ou supprimer une ancre déplacerait ce point de départ. Aucune
--    exception, contrairement à `AuditLog_immuable` : la purge légitime (lib/audit-purge.server) ne fait qu'insérer son
--    ancre, et `acra.audit_purge` reste sans effet ici.
-- 2) TRUNCATE refusé sur "AuditLog" et "AuditPurge" (les déclencheurs FOR EACH ROW ne s'y appliquent pas : vider le
--    journal puis insérer une ancre {dernier seq, dernière empreinte} rendait une chaîne « intègre » à 0 entrée).
--    Aucune exception non plus : la purge de rétention supprime par DELETE (déclencheur AuditLog_immuable).
-- Additive : aucune version antérieure ne modifie, ne supprime ni ne vide ces tables (restauration : DROP par
-- pg_restore --clean, non concerné).
-- Limite (cf. docs/runbook-exploitation.md) : le rôle propriétaire des tables peut encore `DISABLE TRIGGER`, et toute
-- session peut positionner `acra.audit_purge` ; un rôle de purge distinct et le retrait de TRIGGER / DELETE / TRUNCATE au
-- rôle applicatif sont recommandés, non imposés.

CREATE OR REPLACE FUNCTION acra_audit_purge_insertion_seule() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'AuditPurge : % interdit (ancres de purge en insertion seule)', TG_OP USING ERRCODE = 'insufficient_privilege';
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER "AuditPurge_insertion_seule" BEFORE UPDATE OR DELETE ON "AuditPurge"
  FOR EACH ROW EXECUTE FUNCTION acra_audit_purge_insertion_seule();

CREATE OR REPLACE FUNCTION acra_audit_truncate_interdit() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% : TRUNCATE interdit (journal d''audit immuable)', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER "AuditLog_truncate_interdit" BEFORE TRUNCATE ON "AuditLog"
  FOR EACH STATEMENT EXECUTE FUNCTION acra_audit_truncate_interdit();
CREATE TRIGGER "AuditPurge_truncate_interdit" BEFORE TRUNCATE ON "AuditPurge"
  FOR EACH STATEMENT EXECUTE FUNCTION acra_audit_truncate_interdit();
