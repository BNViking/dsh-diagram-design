# Upstream pin: what it is and how to move it

`manifest.json` is the only place that decides which upstream state this bundle
installs.

```json
"upstream": {
  "repo": "cathrynlavery/diagram-design",
  "commit": "795eec47fd376e5dda0b9e056a49520060cd2f13",
  "tarball": "https://codeload.github.com/.../tar.gz/<commit>",
  "tarballSha256": "e7ca14a4…",
  "expectedFiles": 326,
  "scripts": [ "…9 script names…" ]
}
```

Upstream has **no releases and no tags**, so the pin is a commit SHA. If tags
appear later, move to a tag and keep the hash check.

## Moving the pin

```bash
# 1. find the new commit
curl -s "https://api.github.com/repos/cathrynlavery/diagram-design/commits?per_page=1"

# 2. provision it; a pin override records the hash as untrusted and warns
node scripts/setup.mjs --pin <new-sha>

# 3. if it works, record the hash in manifest.json
sha256sum cache/diagram-design-<new-sha>.tar.gz      # PowerShell: Get-FileHash
#    update: commit, date, tarball, tarballSha256, expectedFiles, scripts[], skillVersion

# 4. re-provision from the manifest (no override) and re-run the gates
node scripts/setup.mjs && node scripts/verify.mjs
```

## What the gates protect

| Gate | Catches |
|---|---|
| `verify.mjs`: `scripts[]` ↔ `lib/scripts.mjs` | upstream renamed or added a script, so a command would call a missing file |
| `expectedFiles` in provisioning | a tar layout change that extracts an incomplete skill |
| SHA-256 check | a moved branch, a proxy, or a corrupted download |
| `--pin` warning | quietly shipping a commit whose hash nobody reviewed |

## Rules

- Never edit files inside the unpacked skill. They are replaced on every pin
  move, and the bytes are part of the licence story. Brand customisation goes
  through `~/.diagram-design/profiles/`.
- A CHANGELOG entry is required for every pin move:
  `upstream bump: <old> → <new>` plus what changed.
- `expectedFiles` is a fact about one commit, not a rule about the project.
- `engines.dsh` moves only after provisioning has actually been run on that DSH
  release. Outside the declared range the status is "not claimed", not "broken".
