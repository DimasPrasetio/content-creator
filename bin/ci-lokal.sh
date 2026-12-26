#!/usr/bin/env bash
# CI lokal: langkah yang sama dengan .github/workflows/ci.yml, dijalankan di komputer sendiri
# pada salinan bersih commit HEAD (perubahan yang belum di-commit tidak ikut diuji).
#
#   bin/ci-lokal.sh               jalankan sekali
#   bin/ci-lokal.sh --pasang-hook pasang sebagai git pre-push hook (push dibatalkan bila gagal)
#   bin/ci-lokal.sh --lepas-hook  lepas hook tersebut
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
HOOK="$(git -C "$REPO" rev-parse --git-path hooks)/pre-push"
case "${1:-}" in
  --pasang-hook)
    mkdir -p "$(dirname "$HOOK")"
    printf '#!/usr/bin/env bash\nexec "%s/bin/ci-lokal.sh"\n' "$REPO" >"$HOOK"
    chmod +x "$HOOK"
    echo "Hook pre-push terpasang: CI lokal jalan otomatis sebelum setiap git push."
    exit 0 ;;
  --lepas-hook)
    rm -f "$HOOK"
    echo "Hook pre-push dilepas."
    exit 0 ;;
esac

TMP="$(mktemp -d "${TMPDIR:-/tmp}/cc-ci.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT
git -C "$REPO" archive HEAD | tar -x -C "$TMP"
cd "$TMP"

langkah() { printf '\n▶ %s\n' "$1"; }

langkah "Sintaks JavaScript (node --check)"
find . -name '*.mjs' -not -path '*/node_modules/*' -print0 | xargs -0 -n1 node --check

langkah "Sintaks Python (py_compile)"
find engine/scripts -name '*.py' -print0 | xargs -0 python3 -m py_compile

langkah "Pasang dependensi engine"
(cd engine && PUPPETEER_SKIP_DOWNLOAD=1 REMOTION_SKIP_BROWSER_DOWNLOAD=1 \
  npm ci --ignore-scripts --no-audit --no-fund --prefer-offline --loglevel=error)

langkah "TypeScript (tsc --noEmit)"
(cd engine && npx tsc --noEmit)

langkah "Skema pengaturan bawaan (style, config)"
(cd engine && node scripts/selftest.mjs --only=skema </dev/null | tail -1)

langkah "Uji unit (node --test)"
(cd engine && node --test "test/*.test.mjs" 2>&1 | tail -8)

langkah "Uji unit Python (unittest)"
(cd engine && node scripts/uji_python.mjs)

printf '\n✓ CI lokal lulus (%s)\n' "$(git -C "$REPO" rev-parse --short HEAD)"
