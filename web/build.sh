#!/usr/bin/env bash
# Builds T3 Code's web app with captains in the sidebar, into ../dist.
#   web/build.sh [T3 Code source folder]
# The folder must be a checkout of the same version as the installed app, with its packages
# installed. The first run adds the small edits in t3.patch; later runs only copy our files.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
src=${1:-$HOME/t3code-captains}
components="$src/apps/web/src/components"

if ! grep -q CaptainPanel "$components/Sidebar.tsx"; then
  git -C "$src" apply --3way "$here/t3.patch"
fi
mkdir -p "$components/captains"
cp "$here"/captains/*.* "$here/../src/model.ts" "$components/captains/"

cd "$src/apps/web"
T3CODE_WEB_SOURCEMAP=0 node_modules/.bin/vp build --outDir "$here/../dist" --emptyOutDir
echo "Built $(cd "$here/../dist" && pwd)"
