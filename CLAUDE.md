# CourtUp — règles de travail

## Skills : à utiliser systématiquement
À chaque demande de l'utilisateur, avant de répondre ou d'agir :
1. Parcourir les skills de `.claude/skills/` (marketing, `ux-*` design, `watch`, `claude-real-video`, skills ruflo) et ceux des plugins.
2. Invoquer ceux qui correspondent à la demande (design/UI → `ux-ui-ux-pro-max`, `design:*` ; SEO/store → `seo-audit`, `aso` ; lancement → `launch` ; sécurité → `security-audit`, `dependency-check` ; tests → `test-gaps`, `tdd-workflow` ; etc.).
3. Dire en une ligne quels skills ont été utilisés.

Les archives sources sont dans `.claude/skills/_archives/` (marketingskills, ui-ux-pro-max) : ce ne sont pas des skills, juste des sauvegardes.

## Publication
- Développer sur la branche `claude/awesome-curie-5ffqbi`.
- Ne publier sur `main` que sur accord explicite de l'utilisateur.
- À chaque changement JS/CSS : augmenter le numéro de version (`?v=` dans `index.html` et `action.html`, `VERSION` dans `sw.js`) et ajouter une entrée dans `LISEZ-MOI.md`.
