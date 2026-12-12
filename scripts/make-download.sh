#!/usr/bin/env bash
# Ouroboros: package a built site (vite build output) as the ready-to-run download Ouroboros.zip.
# Usage: scripts/make-download.sh <built-site-folder> <output-zip>
# The zip holds one folder "Ouroboros" with the launchers from download/ and the site in "app".
set -euo pipefail
site="$1"
out="$2"
here="$(cd "$(dirname "$0")/.." && pwd)"
stage="$(mktemp -d)"
pkg="$stage/Ouroboros"
mkdir -p "$pkg/app"
cp -R "$site"/. "$pkg/app/"
rm -f "$pkg/app/Ouroboros.zip"
cp "$here/download/serve.ps1" "$here/download/Start Ouroboros.cmd" "$here/download/start-ouroboros.command" \
   "$here/download/READ ME.txt" "$pkg/"
cp "$here/LICENSE" "$pkg/LICENSE.txt"
chmod +x "$pkg/start-ouroboros.command"
sha="${GITHUB_SHA:-$(git -C "$here" rev-parse HEAD)}"
printf 'Ouroboros %s\nbuilt %s\n' "${sha:0:7}" "$(date -u +%Y-%m-%d)" > "$pkg/app/ouroboros-version.txt"
(cd "$stage" && zip -qr -X out.zip Ouroboros)
mkdir -p "$(dirname "$out")"
mv "$stage/out.zip" "$out"
rm -rf "$stage"
echo "made $out ($(du -h "$out" | cut -f1))"
