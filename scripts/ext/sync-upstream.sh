#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

CHANNEL="release"
REF=""
DRY_RUN=false
OPEN_PR=false
BASE_BRANCH="agstack_ec"

while (( $# > 0 )); do
  case "$1" in
    --channel) CHANNEL="$2"; shift 2 ;;
    --ref) REF="$2"; shift 2 ;;
    --base) BASE_BRANCH="$2"; shift 2 ;;
    --dry-run) DRY_RUN=true; shift ;;
    --open-pr) OPEN_PR=true; shift ;;
    *) echo "Argumento desconocido: $1" >&2; exit 2 ;;
  esac
done

UPSTREAM_URL="https://github.com/agstack/inatrace-frontend.git"
if ! git remote get-url upstream >/dev/null 2>&1; then
  git remote add upstream "$UPSTREAM_URL"
fi
git remote set-url --push upstream DISABLED

echo "[sync-upstream:frontend] Consultando upstream (${UPSTREAM_URL})..."
git fetch upstream main --tags --quiet

if [[ "$DRY_RUN" == "false" ]]; then
  git branch -f vendor/agstack upstream/main
fi

resolve_latest_release_tag() {
  git tag -l 'v[0-9]*.[0-9]*.[0-9]*' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -n 1
}

if [[ -z "$REF" ]]; then
  case "$CHANNEL" in
    release) REF="$(resolve_latest_release_tag)" ;;
    edge|main) REF="upstream/main" ;;
    *) echo "Canal inválido: $CHANNEL (use release, edge o main)" >&2; exit 2 ;;
  esac
fi

if [[ -z "$REF" ]]; then
  echo "ERROR: No se encontró etiqueta oficial vX.Y.Z en upstream." >&2
  exit 1
fi

TARGET_SHA="$(git rev-parse "$REF")"
echo "[sync-upstream:frontend] Canal=${CHANNEL} Ref=${REF} (${TARGET_SHA:0:12}) DryRun=${DRY_RUN}"

if git merge-base --is-ancestor "$TARGET_SHA" HEAD; then
  echo "OK: HEAD ya contiene ${REF} (${TARGET_SHA:0:12}). Sin cambios pendientes desde AgStack."
  bash scripts/ext/check-upstream-delta.sh
  bash scripts/ext/check-forked-sources.sh "$REF"
  exit 0
fi

if [[ "$DRY_RUN" == "true" ]]; then
  TREE_OUT="$(git merge-tree --write-tree HEAD "$TARGET_SHA" 2>&1)" || {
    NON_LOCK_CONFLICTS="$(echo "$TREE_OUT" | grep '^CONFLICT' | grep -v 'package-lock.json' || true)"
    if [[ -n "$NON_LOCK_CONFLICTS" ]]; then
      echo "ERROR: Conflicto fuera de package-lock.json contra ${REF}:" >&2
      echo "$NON_LOCK_CONFLICTS" >&2
      exit 1
    fi
    echo "INFO: Solo package-lock.json difiere; sync-upstream lo reconcilia automáticamente."
  }
  echo "OK: Simulación merge-tree limpia contra ${REF}."
  bash scripts/ext/check-forked-sources.sh "$TARGET_SHA"
  exit 0
fi

if [[ "$CHANNEL" == "edge" ]]; then
  TARGET_BRANCH="integration/agstack-edge"
else
  SAFE_NAME="${REF//\//-}"
  TARGET_BRANCH="upgrade/${SAFE_NAME}"
fi

git checkout -B "$TARGET_BRANCH" "$BASE_BRANCH"
if ! git merge --no-ff --no-commit "$REF"; then
  CONFLICTS="$(git diff --name-only --diff-filter=U)"
  if [[ "$CONFLICTS" == "package-lock.json" ]]; then
    echo "[sync-upstream:frontend] Reconciliando package-lock.json automáticamente..."
    git checkout --theirs package-lock.json
    npm install --package-lock-only --ignore-scripts
    git add package-lock.json
  else
    echo "ERROR: Conflictos manuales detectados: $CONFLICTS" >&2
    exit 1
  fi
fi
if git rev-parse -q --verify MERGE_HEAD >/dev/null; then
  git commit --no-edit
fi

npm ci --ignore-scripts
bash scripts/ext/check-upstream-delta.sh "$TARGET_SHA"
bash scripts/ext/check-forked-sources.sh "$TARGET_SHA"

if [[ "$OPEN_PR" == "true" ]] && command -v gh >/dev/null 2>&1; then
  git push -u origin "$TARGET_BRANCH"
  gh pr create --base "$BASE_BRANCH" --head "$TARGET_BRANCH" \
    --title "chore(upstream): sync AgStack ${REF}" \
    --body "Sincronización automatizada desde \`agstack/inatrace-frontend\` (\`${REF}\`, commit \`${TARGET_SHA:0:12}\`)."
fi

echo "OK: Rama ${TARGET_BRANCH} sincronizada y validada con ${REF}."
