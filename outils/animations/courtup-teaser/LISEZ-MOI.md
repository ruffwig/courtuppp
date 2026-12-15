# Teaser CourtUp (HyperFrames)
Vidéo verticale 1080×1920, 8,5 s : ballon qui rebondit → logo → « Ici, on joue. » → 3 puces → QR « Scanne pour jouer ».
- Source : `index.html` (HTML + GSAP, rendu image par image par HyperFrames).
- Rendu : `npx hyperframes render --quality looks -o courtup-teaser.mp4` (Node 22, FFmpeg, Chromium).
- Pour les envois sans suivi : `HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1`.
