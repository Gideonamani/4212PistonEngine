// A short fingerprint of what a registered 3D model is made of: its files (Drive IDs or local addresses, each carrying its ?v=
// content key) and its contract. It changes whenever a model is re-released, so a gallery preview can record the model it was
// rendered from (web/thumbnails/sources.json, previews.items.<id>.model_version) and scripts/test_thumbnails.mjs can tell a preview
// left over from an earlier model.
import crypto from 'node:crypto';

/** @param {{ sources?: { driveId?: string, localUrl?: string }[], contractUrl?: string }} model */
export function modelVersion(model) {
  const identity = {
    sources: (model.sources || []).map((source) => [source.driveId || '', source.localUrl || '']),
    contract: model.contractUrl || '',
  };
  return crypto.createHash('sha256').update(JSON.stringify(identity)).digest('hex').slice(0, 12);
}
