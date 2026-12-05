#!/usr/bin/env bash
#
# Package the current data pack and attach it to an existing GitHub
# release. Run this for every release: the Android updater reads
# /releases/latest/download, so a release without these assets disables phone
# data updates.
#
# Usage:
#   scripts/mobile-pack/release.sh v0.9.2
#
# Environment:
#   API_URL  running desktop API (default http://127.0.0.1:4310)
#   VERSION  release version for the asset names (default: tag without "v")
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TAG="${1:-}"
if [ -z "$TAG" ]; then
    echo "usage: $0 <release-tag>   (for example v0.9.2)" >&2
    exit 1
fi

API_URL="${API_URL:-http://127.0.0.1:4310}"
VERSION="${VERSION:-${TAG#v}}"
OUT="$ROOT/dist/mobile-pack"
ZIP="$OUT/NEPSE-Terminal-$VERSION-mobile-pack.zip"
MANIFEST="${ZIP%.zip}.json"
STABLE="$OUT/NEPSE-Terminal-mobile-pack.json"

if ! command -v gh >/dev/null 2>&1; then
    echo "ERROR: gh is required to upload release assets." >&2
    exit 1
fi
if ! command -v zip >/dev/null 2>&1; then
    echo "ERROR: zip is required." >&2
    exit 1
fi
if ! curl -fsS "$API_URL/api/meta" >/dev/null 2>&1; then
    echo "ERROR: no API at $API_URL. Start the desktop API first." >&2
    exit 1
fi

mkdir -p "$OUT"
cd "$ROOT"
echo "==> generating pack and release manifest for $TAG ($VERSION)"
pnpm exec tsx scripts/mobile-pack/generate.ts \
    --api-url "$API_URL" \
    --zip "$ZIP"

if [ ! -f "$MANIFEST" ]; then
    echo "ERROR: the generator did not write $MANIFEST" >&2
    exit 1
fi
cp "$MANIFEST" "$STABLE"

if [ "${DRY_RUN:-0}" = "1" ]; then
    echo "==> dry run: release assets are ready"
    ls -lh "$ZIP" "$MANIFEST" "$STABLE"
    exit 0
fi

echo "==> uploading to $TAG"
gh release upload "$TAG" "$ZIP" "$MANIFEST" "$STABLE" --clobber

echo "==> verifying the stable manifest on the latest release"
CODE="$(curl -sIL -o /dev/null -w '%{http_code}' \
    "https://github.com/Shadow-ops-alt/Nepse-intelligene/releases/latest/download/NEPSE-Terminal-mobile-pack.json")"
echo "stable manifest HTTP $CODE"
if [ "$CODE" != "200" ]; then
    echo "WARNING: /releases/latest does not resolve the pack manifest yet." >&2
    echo "The uploaded asset is on $TAG; mark it as the latest release." >&2
fi
