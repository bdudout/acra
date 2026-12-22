#!/bin/sh
# =============================================================================
# ACRA — Planificateur des tâches périodiques (/api/cron/*)
# =============================================================================
# Utilisé par le service « scheduler » de docker-compose.yml. Appelle les
# endpoints cron de l'app EN INTERNE (http://app:3000) avec le CRON_SECRET.
#
# Cadence :
#   • conformite-snapshots : quotidien à 02:00 (snapshots auto de conformité)
#   • alertes-dora          : toutes les heures — échéances de déclaration des incidents majeurs DORA
#                             (e-mail urgent dédié)
#   • relances              : quotidien à 06:00 — UN e-mail de synthèse par personne : questionnaires,
#                             préconisations, plans d'action, recommandations d'audit, contrôles à
#                             exécuter, dérogations arrivant à expiration, vérifications et validations
#                             en attente (remplace controles-echeances, audit-rappels, derogations-expiry,
#                             dont les routes restent des alias idempotents)
#   • cleanup               : quotidien à 03:00 — nettoyage du cache sans impact (jetons/sessions/défis expirés…)
#   • coherence-documents   : quotidien à 04:00 — chaque document référencé par la base existe dans le stockage
#                             (HEAD S3 en profil « ha », fichier local sinon) ; écart ⇒ tâche en échec, alerte d'audit
#   • rapports-planifies    : quotidien à 05:00 (brouillons de rapports planifiés, les 1er–3 du mois)
#   • recap-mes-actions     : quotidien à 07:00 — récapitulatif « Mes actions » par e-mail, envoyé seulement aux
#                             personnes dont il est dû (fréquence du catalogue, hebdomadaire par défaut ; G5b)
#   • tableau-bord-mensuel  : mensuel, le 1er à 08:00 — tableau de bord du mois écoulé aux RSSI et
#                             gestionnaires des risques (inclut la synthèse des dérogations ;
#                             derogations-digest reste un alias, sans double envoi)
#
# Sémantique proche de cron via un tick régulier + garde par jour/mois (anti-
# doublon en mémoire). Les endpoints sont de toute façon IDEMPOTENTS. Le service
# « demo-purge » n'est PAS planifié ici : il est propre au mode démo
# (docker-compose.demo.yml embarque son propre planificateur horaire).
# =============================================================================
set -u

APP_URL="${APP_URL:-http://app:3000}"
TICK="${SCHEDULER_TICK:-900}"   # intervalle de vérification (s) — 15 min par défaut

# Sans secret, les endpoints répondraient 503 : on reste vivant mais inactif
# (évite une boucle de redémarrage du conteneur) et on le signale clairement.
if [ -z "${CRON_SECRET:-}" ]; then
  echo "[scheduler] CRON_SECRET absent → planification INACTIVE (les endpoints /api/cron/* répondraient 503)."
  echo "[scheduler] Renseignez CRON_SECRET dans .env pour activer les tâches planifiées."
  while true; do sleep 3600; done
fi

hit() {
  code=$(curl -fsS -o /dev/null -w '%{http_code}' -X POST \
    -H "Authorization: Bearer ${CRON_SECRET}" "${APP_URL}/api/cron/$1" 2>/dev/null)
  if [ -n "${code:-}" ]; then
    echo "[scheduler] $(date '+%F %T') $1 -> HTTP ${code}"
  else
    echo "[scheduler] $(date '+%F %T') $1 -> echec (app injoignable ?)"
  fi
}

echo "[scheduler] demarre — tick ${TICK}s, cible ${APP_URL}"
echo "[scheduler] planning : webhooks-dispatch chaque tick · alertes-dora et audit-scellement chaque heure · snapshots 02:00 · coherence-documents 04:00 · relances 06:00 · recap-mes-actions 07:00 · tableau-bord-mensuel 1er 08:00 · appetence-snapshots 1er 03:00 · comite-snapshots 1er 03:00"

last_snap=""; last_clean=""; last_rap=""; last_dig=""; last_rel=""; last_dora=""; last_app=""; last_com=""; last_scel=""; last_coh=""; last_recap=""
while true; do
  day="$(date +%Y%m%d)"; month="$(date +%Y%m)"; hour="$(date +%H)"; dom="$(date +%d)"

  # Livraison des webhooks sortants : à chaque tick (file idempotente, backoff interne).
  hit webhooks-dispatch

  # Alertes DORA (délais en heures) : une fois par heure.
  [ "$last_dora" != "$day$hour" ] && { hit alertes-dora; last_dora="$day$hour"; }
  # Scellement du journal d'audit (chaînage par empreintes) : une fois par heure.
  [ "$last_scel" != "$day$hour" ] && { hit audit-scellement; last_scel="$day$hour"; }
  [ "$hour" = "02" ] && [ "$last_snap" != "$day" ]   && { hit conformite-snapshots; last_snap="$day"; }
  [ "$hour" = "03" ] && [ "$last_clean" != "$day" ]  && { hit cleanup;               last_clean="$day"; }
  [ "$hour" = "04" ] && [ "$last_coh"  != "$day" ]   && { hit coherence-documents;  last_coh="$day"; }
  [ "$hour" = "05" ] && [ "$last_rap"  != "$day" ]   && { hit rapports-planifies;   last_rap="$day"; }
  [ "$hour" = "06" ] && [ "$last_rel"  != "$day" ]   && { hit relances;             last_rel="$day"; }
  [ "$hour" = "07" ] && [ "$last_recap" != "$day" ]  && { hit recap-mes-actions;    last_recap="$day"; }
  [ "$hour" = "08" ] && [ "$dom" = "01" ] && [ "$last_dig" != "$month" ] && { hit tableau-bord-mensuel; last_dig="$month"; }
  # Instantané mensuel d'appétence (RAS / RAD) : le 1er du mois à 03:00 (idempotent, n'écrase jamais).
  [ "$hour" = "03" ] && [ "$dom" = "01" ] && [ "$last_app" != "$month" ] && { hit appetence-snapshots; last_app="$month"; }
  # Photo mensuelle des indicateurs du dossier de comité (tendance ↑↓) : le 1er du mois à 03:00 (idempotent, n'écrase jamais).
  [ "$hour" = "03" ] && [ "$dom" = "01" ] && [ "$last_com" != "$month" ] && { hit comite-snapshots; last_com="$month"; }

  sleep "$TICK"
done
