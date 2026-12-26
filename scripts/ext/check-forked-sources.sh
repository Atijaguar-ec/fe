#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

TARGET_REF="${1:-HEAD}"
FAILURES=0

check_manifest() {
  local manifest="$1"
  [[ -f "$manifest" ]] || return 0
  while IFS=$'\t' read -r expected_blob core_path dependent; do
    [[ "$expected_blob" =~ ^[0-9a-f]{40}$ ]] || continue
    if ! actual_blob="$(git rev-parse --verify --quiet "${TARGET_REF}:${core_path}")"; then
      echo "ERROR: Archivo vigilado eliminado o movido en ${TARGET_REF}: ${core_path} (afecta a ${dependent})" >&2
      FAILURES=$((FAILURES + 1))
      continue
    fi
    if [[ "$actual_blob" != "$expected_blob" ]]; then
      echo "ERROR: Hash cambiado en ${core_path} (esperado ${expected_blob:0:12}, actual ${actual_blob:0:12}; afecta a ${dependent})." >&2
      echo "       Revise: git diff ${expected_blob} ${actual_blob}" >&2
      FAILURES=$((FAILURES + 1))
    fi
  done < "$manifest"
}

check_manifest "docs/ext/OVERRIDES.md"
check_manifest "docs/ext/FORKED_FILES.md"

if (( FAILURES > 0 )); then
  echo "FALLO: ${FAILURES} archivo(s) base vigilados cambiaron en upstream. Audite compatibilidad antes de actualizar hashes." >&2
  exit 1
fi

echo "OK: check-forked-sources verificado contra ${TARGET_REF}."
