# Project storage and validation

- CAD reconstruction, validation and release work belongs to MEDIS (Mechanical Engineering Design Intelligence System), which lives in the public [Gideonamani/medis](https://github.com/Gideonamani/medis) repository (formerly the private `lycoming-io320-ttc`, now an archive). The earlier `EngineReverseEngineering_MEDIS` repository (split out on 24 October 2026) was on a local machine that was lost, and none of its scripts or documents survived. References to it in this repository's docs describe how the earlier models were made, not tools that can be run; what is needed again is recreated in lycoming-io320-ttc. This repository holds the student site: viewer code, lesson packs, the model registry and the shipped contracts.


- Keep editable FreeCAD/Blender/STEP sources and exported GLB models in the existing Google Drive project folders. Never commit CAD/model binaries to Git. Keep the editable originals in Drive too: there is no local copy.
- Git stores viewer code, rebuild scripts, lesson JSON, contracts, source provenance, hashes and validation records. Record Drive identities in `docs/drive-asset-manifest.json`.
- Reuse the existing Drive API delivery and restricted standard browser key. Keep native CAD archives private; publish only teaching exports needed by the student viewer.
- Verify uploaded export size and SHA-256 through anonymous Drive API delivery before binding a new model. Do not replace an existing working Drive release while preparing a new one.
- When a model is re-released or its look changes, refresh its Explore gallery preview in the same pull request: `node scripts/render_model_preview.mjs <model-id> --record` renders the registered GLB (restored with `python scripts/fetch_drive_assets.py`), rebuilds `web/model-previews/<id>.webp` and records the model's `model_version` in `web/thumbnails/sources.json`. Look at the result before committing. `scripts/test_thumbnails.mjs` fails while a preview is older than its registered model. Then run `node scripts/build_share_cards.mjs` to remake the model's link-preview card from the new preview (also after adding or renaming a model, course or lesson); `scripts/test_share_pages.mjs` fails while a card is stale. See `docs/sharing.md`.
- Run `python scripts/fetch_drive_assets.py` to restore ignored test assets on a fresh checkout. Run `npm run lint`, `npm test` and `npm run build` for viewer changes, and `npm run e2e` for any change to what a student sees. Production builds must contain no CAD/GLB files.
- Label unsupported geometry and motions as illustrative. GTSIO-520-H claims need applicable manufacturer evidence; do not silently substitute an IO-520 configuration.

## Working with several agents (cloud only)

Claude Code, OpenAI Codex and Google Antigravity all work on this repository, each in its own cloud container. Nothing lives on a local machine, and a container is thrown away after its session: anything left only there is lost.

- **Where things live.** Code, text, specifications and records in GitHub. Reference material (manuals, photographs, papers) and binaries (GLB, STEP, renders) in Google Drive, with their Drive IDs and SHA-256 hashes recorded in this repository.
- **Claim before you start.** One GitHub issue per task. First read the open issues, the open pull requests and the recent branches (`git fetch && git branch -r --sort=-committerdate`) for work that overlaps, then say on the issue that you are taking it.
- **One branch per task, named for its agent**: `claude/...`, `codex/...`, `antigravity/...`. Never push to another agent's branch: open your own, or describe the change on its pull request.
- **Open the pull request early**, as a draft if it is not ready, so the others see the work while it can still change.
- **Shared interfaces change in the open.** What one repository produces and the other reads (the study contract schema, clip names and roles, part catalogues, release records, Drive manifests) changes only in a pull request that says so in its title, with the matching pull request in the other repository linked.
- **Done means checked.** Run the checks below before calling work finished, quote the result, and say plainly what was not checked.
- **Secrets** go in GitHub secrets or the agent's environment settings, never in the repository, an issue or a chat.
- **The other repository.** [Gideonamani/medis](https://github.com/Gideonamani/medis) (MEDIS, formerly `lycoming-io320-ttc`) produces the models, contracts and part catalogues this site shows.
