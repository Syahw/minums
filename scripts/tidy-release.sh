#!/usr/bin/env bash
# Give a release's files friendly names and write a download table.
#
#   scripts/tidy-release.sh v0.1.5
#
# Run by the Release workflow after all builds finish; safe to run again.
# Installers become e.g. Minums-0.1.5-macOS-Apple-Silicon.dmg; files only the
# in-app updater needs are prefixed "updater-". latest.json is rewritten to the
# new names. The .sig files are removed: their signatures are already inside
# latest.json, which is all the updater reads.
set -euo pipefail

TAG="${1:?usage: tidy-release.sh <tag>}"
VERSION="${TAG#v}"
REPO="${GITHUB_REPOSITORY:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# Map a Tauri file name to its friendly name ("" = leave it alone).
friendly() {
  case "$1" in
    *_aarch64.dmg) echo "Minums-$VERSION-macOS-Apple-Silicon.dmg" ;;
    *_x64.dmg) echo "Minums-$VERSION-macOS-Intel.dmg" ;;
    *_x64-setup.exe) echo "Minums-$VERSION-Windows-Setup.exe" ;;
    *_x64_en-US.msi) echo "Minums-$VERSION-Windows.msi" ;;
    *_aarch64.app.tar.gz) echo "updater-macOS-Apple-Silicon.app.tar.gz" ;;
    *_x64.app.tar.gz) echo "updater-macOS-Intel.app.tar.gz" ;;
    *) echo "" ;;
  esac
}

release_id="$(gh api "repos/$REPO/releases" --paginate -q ".[] | select(.tag_name == \"$TAG\") | .id" | head -1)"
[ -n "$release_id" ] || { echo "No release for $TAG" >&2; exit 1; }
gh api "repos/$REPO/releases/$release_id/assets" --paginate -q '.[] | "\(.id)\t\(.name)"' >"$WORK/assets"

# 1. Rename installers and updater archives; remember old → new for latest.json.
: >"$WORK/renames"
while IFS=$'\t' read -r id name; do
  new="$(friendly "$name")"
  if [ -n "$new" ] && [ "$new" != "$name" ]; then
    gh api -X PATCH "repos/$REPO/releases/assets/$id" -f name="$new" >/dev/null
    printf '%s\t%s\n' "$name" "$new" >>"$WORK/renames"
    echo "renamed $name -> $new"
  fi
done <"$WORK/assets"

# 2. Point latest.json at the new names (re-upload only if something changed).
if grep -q $'\tlatest.json$' "$WORK/assets"; then
  json_id="$(awk -F'\t' '$2 == "latest.json" {print $1}' "$WORK/assets")"
  gh api -H "Accept: application/octet-stream" "repos/$REPO/releases/assets/$json_id" >"$WORK/latest.json"
  python3 - "$WORK/latest.json" "$WORK/renames" <<'EOF'
import json, sys
path, renames = sys.argv[1], sys.argv[2]
mapping = dict(line.rstrip("\n").split("\t") for line in open(renames) if line.strip())
data = json.load(open(path))
for p in data["platforms"].values():
    base, name = p["url"].rsplit("/", 1)
    p["url"] = f"{base}/{mapping.get(name, name)}"
json.dump(data, open(path, "w"), indent=2)
EOF
  if [ -s "$WORK/renames" ]; then
    gh release upload "$TAG" "$WORK/latest.json" --clobber -R "$REPO"
    echo "updated latest.json"
  fi
fi

# 3. Drop the .sig files.
while IFS=$'\t' read -r id name; do
  case "$name" in
    *.sig) gh api -X DELETE "repos/$REPO/releases/assets/$id" && echo "removed $name" ;;
  esac
done <"$WORK/assets"

# 4. Download table.
url="https://github.com/$REPO/releases/download/$TAG"
cat >"$WORK/body.md" <<EOF
## Download Minums $VERSION

| Your computer | Download |
|---|---|
| **macOS**, Apple Silicon (M1 or newer) | [Minums-$VERSION-macOS-Apple-Silicon.dmg]($url/Minums-$VERSION-macOS-Apple-Silicon.dmg) |
| **macOS**, Intel | [Minums-$VERSION-macOS-Intel.dmg]($url/Minums-$VERSION-macOS-Intel.dmg) |
| **Windows** (recommended) | [Minums-$VERSION-Windows-Setup.exe]($url/Minums-$VERSION-Windows-Setup.exe) |
| **Windows**, MSI (for managed PCs) | [Minums-$VERSION-Windows.msi]($url/Minums-$VERSION-Windows.msi) |

Not sure which Mac you have? Apple menu → About This Mac: "Chip: Apple M…" means Apple Silicon.

**First launch.** Minums isn't signed with a paid Apple or Microsoft certificate yet, so you'll see a warning once:
- **macOS:** if it says Minums can't be opened, go to System Settings → Privacy & Security and click **Open Anyway**.
- **Windows:** if SmartScreen appears, click **More info → Run anyway**.

Already using Minums 0.1.4 or newer? It updates itself: look for the update notice in the dashboard or the menu bar.

<details>
<summary>Files used by in-app updates (you don't need these)</summary>

\`updater-macOS-Apple-Silicon.app.tar.gz\`, \`updater-macOS-Intel.app.tar.gz\` and \`latest.json\` are downloaded automatically by Minums when it updates itself. On Windows the updater uses the installers above.
</details>
EOF
gh release edit "$TAG" --notes-file "$WORK/body.md" -R "$REPO" >/dev/null
echo "release notes written"
