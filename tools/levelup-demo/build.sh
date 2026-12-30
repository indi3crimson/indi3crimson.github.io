#!/bin/sh
# Rebuilds /levelup from a temporary copy of the app, which is left untouched.
# Usage: tools/levelup-demo/build.sh [path to levelup_daily]
set -eu
here=$(cd "$(dirname "$0")" && pwd)
site=$(cd "$here/../.." && pwd)
app=$(cd "${1:-$site/../levelup_daily}" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

rsync -a --exclude build --exclude .git --exclude .dart_tool "$app/" "$work/"
cd "$work"
fvm flutter create --platforms web --project-name levelupdaily . >/dev/null
rsync -a "$here/overlay/" "$work/"
# Desktop browsers would otherwise get desktop behaviour, such as drag handles over the profiles.
sed -i.bak 's/ThemeData(/ThemeData(platform: TargetPlatform.android, /' lib/theme/app_theme.dart
grep -q 'platform: TargetPlatform.android' lib/theme/app_theme.dart
fvm flutter build web --release --no-wasm-dry-run --base-href /levelup/

# The SQLite binary has to match the sqlite3 package version.
version=$(awk '/^  sqlite3:/{found=1} found && /version:/{gsub(/"/, "", $2); print $2; exit}' pubspec.lock)
curl -fsSL -o build/web/sqlite3.wasm "https://github.com/simolus3/sqlite3.dart/releases/download/sqlite3-$version/sqlite3.wasm"

# Flutter loads its renderer from Google's CDN, so the 36 MB local copy is unused.
rm -rf build/web/canvaskit
mkdir -p "$site/levelup"
rsync -a --delete build/web/ "$site/levelup/"
