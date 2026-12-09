# Validation

- Verified the official kit manifest against its separate HTTPS endpoint and matched all 20 file hashes.
- Node 22.18.0: all eight unit tests passed on the sealed input.
- Two Node 22.18 builds with filesystem writes limited to their individual output directories produced ten identical files, including the official dossier. Observed 562 ms/71.9 MiB and 2,557 ms/69.8 MiB on Windows. This is not a server 1-CPU isolation benchmark.
- Output verifier confirmed 190 valid unique ranked rows, all 40 watchlist entries, official step bounds, 39,725 dashboard bytes, and three distinct PNGs of 1440×900. The 499,931-byte official dossier rebuilt identically; SHA-256 bfb3a29ba58fefe9e705245f930b16973442d09ab4d792bbf201df086e3dbea8.
- Playwright/Chrome from file: passed search, empty and reset, category/chain filters, sort, saved protocols, comparison, audit, method, detail, CSV and mobile layout. No remote browser requests or JS/console errors observed.
- Official `grade-local` capability check: server-only, because the public kit does not publish scorer/reference data for this competition.
- Official `check` on the local commit: competition_open, snapshot, license_osi, entrypoint and dossier_size passed. The only failure reported was transcripts_present; no transcript bundle was supplied, and its downstream checks were skipped.
- Transcript and signed/public intake: pending entrant approval. No local validation implies official acceptance or a judge score.
