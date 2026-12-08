#!/usr/bin/env python3
"""Cross-platform local CI runner mirroring `.github/workflows/ci.yml`."""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
from collections.abc import Sequence
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
PIPELINE_DIR = ROOT_DIR / "pipeline"
WEB_DIR = ROOT_DIR / "web"


def resolve_executable(name: str) -> str:
    """Resolve a CLI executable across POSIX and Windows (`*.cmd`/`*.exe`)."""
    resolved = shutil.which(name)
    if resolved is None:
        raise FileNotFoundError(
            f"Required tool '{name}' was not found on PATH. "
            f"Install it before running scripts/ci.py."
        )
    return resolved


def run_step(
    cmd: Sequence[str],
    *,
    cwd: Path,
    env: dict[str, str] | None = None,
) -> None:
    """Execute a command and abort immediately if it returns non-zero."""
    executable = resolve_executable(cmd[0])
    full_cmd = [executable, *cmd[1:]]
    print(f"+ ({cwd.relative_to(ROOT_DIR)}) {' '.join(cmd)}", flush=True)
    result = subprocess.run(full_cmd, cwd=cwd, env=env, check=False)
    if result.returncode != 0:
        raise SystemExit(result.returncode)


def run_pipeline_checks() -> None:
    """Run Ruff lint/format, Pyrefly type check, and Pytest with coverage."""
    print("\n=== Python Pipeline Checks ===", flush=True)
    steps: list[list[str]] = [
        ["uv", "run", "ruff", "check", "."],
        ["uv", "run", "ruff", "format", "--check", "."],
        ["uv", "run", "pyrefly", "check"],
        [
            "uv",
            "run",
            "pytest",
            "--cov=pipeline",
            "--cov-branch",
            "--cov-report=term-missing",
            "--cov-fail-under=80",
        ],
    ]
    for step in steps:
        run_step(step, cwd=PIPELINE_DIR)


def _web_env() -> dict[str, str]:
    """Build environment variables for Astro/pnpm checks."""
    env = os.environ.copy()
    env["ASTRO_TELEMETRY_DISABLED"] = "1"
    if os.name != "nt" and "XDG_CONFIG_HOME" not in env:
        env["XDG_CONFIG_HOME"] = tempfile.gettempdir()
    return env


def run_web_checks() -> None:
    """Run ESLint, Prettier, Vitest coverage, Astro check, and Astro build."""
    print("\n=== Web Frontend Checks ===", flush=True)
    env = _web_env()
    steps: list[list[str]] = [
        ["pnpm", "lint"],
        ["pnpm", "format:check"],
        ["pnpm", "test:coverage"],
        ["pnpm", "check"],
        ["pnpm", "build"],
    ]
    for step in steps:
        run_step(step, cwd=WEB_DIR, env=env)


def run_e2e_checks() -> None:
    """Run Playwright E2E and @axe-core/playwright accessibility tests."""
    print("\n=== Playwright E2E Smoke Tests ===", flush=True)
    run_step(["pnpm", "test:e2e"], cwd=WEB_DIR, env=_web_env())


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    """Parse stage-selection CLI flags."""
    parser = argparse.ArgumentParser(
        description="Run local CI checks for Rota Energética (pipeline, web, and Playwright E2E)."
    )
    parser.add_argument(
        "--pipeline",
        action="store_true",
        help="Run Python pipeline checks (ruff, pyrefly, pytest).",
    )
    parser.add_argument(
        "--web",
        action="store_true",
        help="Run web frontend checks (eslint, prettier, vitest, astro check, build).",
    )
    parser.add_argument(
        "--e2e",
        action="store_true",
        help="Run Playwright E2E and Axe accessibility tests (assumes web/dist is built).",
    )
    parser.add_argument(
        "--skip-e2e",
        action="store_true",
        help="Skip Playwright E2E tests when running the full suite.",
    )
    return parser.parse_args(argv)


def main(argv: Sequence[str] | None = None) -> int:
    """Run selected CI stages in order."""
    args = parse_args(argv)
    explicit_stage = args.pipeline or args.web or args.e2e

    run_pipeline = args.pipeline or not explicit_stage
    run_web = args.web or not explicit_stage
    run_e2e = (args.e2e or not explicit_stage) and not args.skip_e2e

    if run_pipeline:
        run_pipeline_checks()
    if run_web:
        run_web_checks()
    if run_e2e:
        run_e2e_checks()

    print("\nAll CI checks passed!", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
