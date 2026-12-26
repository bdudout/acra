-- Échelle unique de niveau de risque : Mineur, Modéré, Majeur, Critique (bornes 1-3, 4-7, 8-11, 12-25).
--
-- Données seulement, aucun changement de schéma : la version précédente de l'application continue de tourner sur la
-- base migrée (elle lit bornes et libellés tels qu'enregistrés).
--
-- Seules les configurations restées EXACTEMENT sur un ancien jeu livré (bornes, libellés et couleurs) sont reprises :
--   1. lib/configuration-defaults       Faible 1-3 · Modéré 4-7 · Élevé 8-11  · Critique 12-25 (libellés seuls changés)
--   2. page /configuration, 4 niveaux   Faible 1-4 · Modéré 5-8 · Élevé 9-12  · Critique 13-25 (scores 4, 8 et 12 : un palier plus haut)
--   3. page /configuration, 5 niveaux   Faible 1-4 · Modéré 5-9 · Élevé 10-16 · Critique 17-25 (scores 4, 8-9 et 12-16 : un palier plus haut)
-- Une échelle personnalisée, même d'un seul libellé, n'est pas touchée. Rejouer la migration est sans effet.
UPDATE "Configuration" AS c
SET
  "matriceQualitative" = CASE
    WHEN jsonb_typeof(c."matriceQualitative") = 'array' THEN (
      SELECT COALESCE(jsonb_agg(
        CASE e.cellule ->> 'seuilLabel'
          WHEN 'Faible' THEN jsonb_set(e.cellule, '{seuilLabel}', '"Mineur"')
          WHEN 'Élevé'  THEN jsonb_set(e.cellule, '{seuilLabel}', '"Majeur"')
          ELSE e.cellule
        END ORDER BY e.rang), '[]'::jsonb)
      FROM jsonb_array_elements(c."matriceQualitative") WITH ORDINALITY AS e(cellule, rang)
    )
    ELSE c."matriceQualitative"
  END,
  "seuilsMatrice" = '[
    {"scoreMin": 1,  "scoreMax": 3,  "label": "Mineur",   "couleur": "#22c55e"},
    {"scoreMin": 4,  "scoreMax": 7,  "label": "Modéré",   "couleur": "#f59e0b"},
    {"scoreMin": 8,  "scoreMax": 11, "label": "Majeur",   "couleur": "#f97316"},
    {"scoreMin": 12, "scoreMax": 25, "label": "Critique", "couleur": "#ef4444"}
  ]'::jsonb
WHERE c."seuilsMatrice" IN (
  '[{"scoreMin": 1, "scoreMax": 3, "label": "Faible", "couleur": "#22c55e"}, {"scoreMin": 4, "scoreMax": 7, "label": "Modéré", "couleur": "#f59e0b"}, {"scoreMin": 8, "scoreMax": 11, "label": "Élevé", "couleur": "#f97316"}, {"scoreMin": 12, "scoreMax": 25, "label": "Critique", "couleur": "#ef4444"}]'::jsonb,
  '[{"scoreMin": 1, "scoreMax": 4, "label": "Faible", "couleur": "#22c55e"}, {"scoreMin": 5, "scoreMax": 8, "label": "Modéré", "couleur": "#f59e0b"}, {"scoreMin": 9, "scoreMax": 12, "label": "Élevé", "couleur": "#f97316"}, {"scoreMin": 13, "scoreMax": 25, "label": "Critique", "couleur": "#ef4444"}]'::jsonb,
  '[{"scoreMin": 1, "scoreMax": 4, "label": "Faible", "couleur": "#22c55e"}, {"scoreMin": 5, "scoreMax": 9, "label": "Modéré", "couleur": "#f59e0b"}, {"scoreMin": 10, "scoreMax": 16, "label": "Élevé", "couleur": "#f97316"}, {"scoreMin": 17, "scoreMax": 25, "label": "Critique", "couleur": "#ef4444"}]'::jsonb
);
