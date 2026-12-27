#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

BASE_REF="${1:-}"
if [[ -z "$BASE_REF" ]]; then
  if git rev-parse --verify --quiet vendor/agstack >/dev/null; then
    BASE_REF="$(git merge-base HEAD vendor/agstack)"
  elif git rev-parse --verify --quiet origin/vendor/agstack >/dev/null; then
    BASE_REF="$(git merge-base HEAD origin/vendor/agstack)"
  elif git rev-parse --verify --quiet upstream/main >/dev/null; then
    BASE_REF="$(git merge-base HEAD upstream/main)"
  else
    BASE_REF="$(git rev-parse v3.0.0)"
  fi
fi

# Regla G7 / ADR-016: Cacao Core estándar es 100% libre de Nx y sin manifiesto MFE embebido.
if [[ -e "nx.json" ]]; then
  echo "ERROR: Prohibido nx.json en inatrace-frontend (Nx solo existe en inatrace-mfe-workspace para Camarón)." >&2
  exit 1
fi
if grep -q '"@nx/' package.json; then
  echo "ERROR: Prohibido agregar paquetes @nx/* en package.json del Core estándar." >&2
  exit 1
fi
if [[ -e "src/assets/mfe-manifest.json" ]]; then
  echo "ERROR: Prohibido incluir src/assets/mfe-manifest.json en el repositorio del Core." >&2
  exit 1
fi

ALLOWED_CORE_FILES=()
while IFS='|' read -r raw_path _reason; do
  path="$(echo "$raw_path" | xargs)"
  [[ -z "$path" || "$path" == \#* ]] && continue
  ALLOWED_CORE_FILES+=("$path")
done < <(grep '|' docs/ext/UPSTREAM_DELTA.md || true)

PRE_ADOPTED_SHAS=()
if [[ -f "docs/ext/PRE_ADOPTED_UPSTREAM_PRS.tsv" ]]; then
  while IFS=$'\t' read -r pr_num commit_sha _summary; do
    [[ -z "$pr_num" || "$pr_num" == \#* ]] && continue
    if [[ "$commit_sha" =~ ^[0-9a-f]{40}$ ]] && git cat-file -e "${commit_sha}^{commit}" 2>/dev/null; then
      PRE_ADOPTED_SHAS+=("$commit_sha")
    fi
  done < docs/ext/PRE_ADOPTED_UPSTREAM_PRS.tsv
fi

is_ext_owned() {
  local f="$1"
  case "$f" in
    src/app/ext/*|\
    src/assets/ext/*|\
    src/assets/locale/ext/*|\
    docs/ext/*|\
    scripts/ext/*|\
    .github/workflows/ext-*)
      return 0
      ;;
    *)
      return 1
      ;;
  esac
}

is_allowed_core() {
  local target="$1"
  local item
  for item in "${ALLOWED_CORE_FILES[@]:-}"; do
    [[ "$item" == "$target" ]] && return 0
  done
  return 1
}

is_exact_preadopted_upstream_blob() {
  local target="$1"
  (( ${#PRE_ADOPTED_SHAS[@]} == 0 )) && return 1
  [[ -e "$target" ]] || return 1
  local current_blob
  current_blob="$(git hash-object "$target" 2>/dev/null || true)"
  [[ -z "$current_blob" ]] && return 1

  local pr_sha pr_blob
  for pr_sha in "${PRE_ADOPTED_SHAS[@]}"; do
    pr_blob="$(git rev-parse --verify --quiet "${pr_sha}:${target}" 2>/dev/null || true)"
    if [[ -n "$pr_blob" && "$current_blob" == "$pr_blob" ]]; then
      return 0
    fi
  done
  return 1
}

CHANGED_FILES=()
while IFS= read -r line; do
  [[ -n "$line" ]] && CHANGED_FILES+=("$line")
done < <(git diff --name-only "$BASE_REF"...HEAD; git diff --name-only; git diff --cached --name-only; git ls-files --others --exclude-standard)

VIOLATIONS=()
for f in "${CHANGED_FILES[@]:-}"; do
  [[ -z "$f" ]] && continue
  if is_ext_owned "$f" || is_allowed_core "$f" || is_exact_preadopted_upstream_blob "$f"; then
    continue
  fi
  VIOLATIONS+=("$f")
done

if (( ${#VIOLATIONS[@]} > 0 )); then
  printf 'ERROR: Archivos del core modificados fuera de docs/ext/UPSTREAM_DELTA.md o desviados del blob SHA-1 de PRE_ADOPTED_UPSTREAM_PRS.tsv:\n' >&2
  printf '  - %s\n' "${VIOLATIONS[@]}" | sort -u >&2
  exit 1
fi

echo "OK: check-upstream-delta (frontend) limpio contra base ${BASE_REF:0:12} (PRs upstream pre-adoptados=${#PRE_ADOPTED_SHAS[@]})."
