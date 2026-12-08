#!/usr/bin/env bash
# The local gate that replaces "passes in CI". Uses only what the repo already has (pnpm, Playwright).
# Needs PostgreSQL and Redis (see TEST_DATABASE_URL, TEST_REDIS_URL in .env) and port 4000 free for the full e2e.
#
#   scripts/check-local.sh             run every step, print a summary
#   scripts/check-local.sh --record    also write docs/audit/ci/local-runs/<commit>.md
#   scripts/check-local.sh --quick     skip the two browser suites (pnpm check and audit only)
set -uo pipefail
cd "$(dirname "$0")/.."

record=0; quick=0
for arg in "$@"; do
  case "$arg" in
    --record) record=1 ;;
    --quick) quick=1 ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

if [ -f .env ]; then set -a; . ./.env; set +a; fi
[ -d node_modules ] || { echo "node_modules is missing: run pnpm install first." >&2; exit 2; }
[ -n "${TEST_DATABASE_URL:-}" ] || { echo "TEST_DATABASE_URL is not set: copy .env.example to .env and start PostgreSQL and Redis." >&2; exit 2; }
if [ "$quick" -eq 0 ] && (exec 3<>/dev/tcp/127.0.0.1/4000) 2>/dev/null; then
  echo "Port 4000 is in use (probably pnpm dev). The full e2e needs it free: stop that process or use --quick." >&2
  exit 2
fi
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Uncommitted changes: the result would not describe a commit. Commit or stash first." >&2
  exit 2
fi

commit="$(git rev-parse HEAD)"
branch="$(git rev-parse --abbrev-ref HEAD)"
log_dir="$(mktemp -d)"
rows=""; failed=0

step() {
  local name="$1"; shift
  echo "==> $name"
  if "$@" >"$log_dir/$name.log" 2>&1; then
    rows+="| $name | lulus |"$'\n'; echo "    lulus"
  else
    rows+="| $name | **gagal** |"$'\n'; failed=1; echo "    GAGAL (log: $log_dir/$name.log)"
  fi
}

step "pnpm-check" pnpm check                      # agents copy, lint, typecheck, unit tests, build
step "pnpm-audit" pnpm audit --prod --audit-level high
if [ "$quick" -eq 0 ]; then
  # Visible browser when a screen is available (Product Owner request); headless otherwise, e.g. over SSH.
  headed=(); [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] && headed=(--headed)
  step "e2e-360px" pnpm --filter @bakulanku/web test:e2e "${headed[@]}"
  step "e2e-penuh" pnpm --filter @bakulanku/web test:e2e:full "${headed[@]}"
fi

summary="# Hasil gerbang lokal

- Commit: \`$commit\`
- Cabang: \`$branch\`
- Waktu: $(date -u +%Y-%m-%dT%H:%M:%SZ)
- Node: $(node -v), pnpm: $(pnpm -v)
- Mode: $([ "$quick" -eq 1 ] && echo 'cepat (tanpa e2e)' || echo 'penuh')

| Langkah | Hasil |
|---|---|
$rows"
echo; echo "$summary"

if [ "$record" -eq 1 ]; then
  mkdir -p docs/audit/ci/local-runs
  printf '%s\n' "$summary" > "docs/audit/ci/local-runs/${commit:0:12}.md"
  echo "Written: docs/audit/ci/local-runs/${commit:0:12}.md (commit it in its own change)"
fi
exit "$failed"
