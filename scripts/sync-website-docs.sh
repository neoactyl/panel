#!/usr/bin/env bash
# Sync docs/ to the sibling website checkout, which republishes them.
# panel/docs is the canonical copy; never edit the website copies directly.
#
# Usage:
#   scripts/sync-website-docs.sh           copy panel/docs/*.md to ../website/docs/
#   scripts/sync-website-docs.sh --check   exit 1 if the two copies differ
#
# The website location defaults to ../website relative to this repo and can
# be overridden with WEBSITE_DOCS=/path/to/website/docs.
set -euo pipefail

panel_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source_dir="$panel_root/docs"
target_dir="${WEBSITE_DOCS:-$(dirname "$panel_root")/website/docs}"

if [[ ! -d "$target_dir" ]]; then
	echo "error: website docs directory not found: $target_dir" >&2
	echo "Clone the website repo next to the panel repo, or set WEBSITE_DOCS." >&2
	exit 1
fi

if [[ "${1:-}" == "--check" ]]; then
	if diff -rq "$source_dir" "$target_dir" >/dev/null; then
		echo "docs in sync: $source_dir == $target_dir"
		exit 0
	fi
	echo "error: website docs are out of sync with panel/docs:" >&2
	diff -rq "$source_dir" "$target_dir" >&2 || true
	echo "Run 'bun run docs:sync' to copy panel/docs to the website." >&2
	exit 1
fi

cp "$source_dir"/*.md "$target_dir"/
echo "Synced $source_dir -> $target_dir"
