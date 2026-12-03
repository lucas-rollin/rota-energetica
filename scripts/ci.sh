#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "=== Python Pipeline Checks ==="
(
  cd "$ROOT_DIR/pipeline"
  uv run ruff check .
  uv run ruff format --check .
  uv run pyrefly check
  uv run pytest --cov=pipeline --cov-branch --cov-report=term-missing --cov-fail-under=80
)

echo "=== Web Frontend Checks ==="
(
  cd "$ROOT_DIR/web"
  export ASTRO_TELEMETRY_DISABLED=1
  export XDG_CONFIG_HOME="${XDG_CONFIG_HOME:-/tmp}"
  pnpm lint
  pnpm format:check
  pnpm test:coverage
  pnpm check
  pnpm build
)

echo "=== Playwright E2E Smoke Tests ==="
(
  cd "$ROOT_DIR/web"
  pnpm test:e2e
)

echo "All CI checks passed!"
