# Qualification de la release cyber/conformité

Cette fiche est un modèle : une case non renseignée ne constitue pas une preuve.
Avant de publier une stable, remplir les résultats sur l'image exacte du manifeste joint.

- [ ] CI du commit exact : tests, TS, i18n, audit dépendances, build et E2E.
- [ ] Image exacte du manifeste : démarrage, connexion, cinq ateliers, approbation/acceptation, gel et PDF.
- [ ] Deux organisations et utilisateur sans appartenance : aucun accès croisé.
- [ ] Installation vierge et mise à jour depuis la version précédente.
- [ ] Sauvegarde base + documents, restauration et retour arrière éprouvés sur base dédiée.
- [ ] SMTP OVH : envoi réel, OTP reçu et connexion vérifiée ; purge testée sur org fictive.
- [ ] Domaine acra-cyber.com : HTTPS et seuls ports 80/443 exposés.
- [ ] Serveur synchronisé avant `stage` (runbook § 6 quater) : `git fetch origin && git checkout <révision> -- scripts 'docker-compose*.yml' Caddyfile` ; `git diff --name-only <révision> -- scripts 'docker-compose*.yml' Caddyfile` vide.
- [ ] `.env` du serveur : `AUDIT_CHAIN_KEY` présente (`grep -c '^AUDIT_CHAIN_KEY=.' .env` → 1 ; sinon `openssl rand -base64 32`, au coffre, avant le premier scellement) ; `SIEM_ALLOWED_HOSTS` si SIEM interne ou HTTP.
- [ ] Retour arrière après `finalize` connu : `deploy-release.sh rollback-image [--migrations-additives]` (runbook § 6 ter) ; instant UTC du retour noté pour la reprise SQL.
- [ ] Comptes de démonstration à secrets distincts ; exploitant amorcé par CLI.
- [ ] GRC désactivée ; scénario Novera répété ; PDF de secours disponible.

Renseigner : SHA, digest d'image, date, testeur, résultats, réserves, lien CI et sauvegarde de recette.
Une migration non rétrocompatible interdit le retour automatique à la seule image précédente.
