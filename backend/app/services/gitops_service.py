"""GitOps repository management (Sprint 17).

The one real, reachable Git repository on this deployment is this platform's
own codebase — so rather than fabricating a fleet of repositories nobody can
verify, `repositories()` runs real `git` commands against the actual working
tree (the same "shell out to a real, inspectable tool" approach
`infrastructure_service._detect_nvidia_gpus()` uses for GPU detection) and
reports genuinely what it finds: the real current branch, the real HEAD
commit, and a real sync status derived from `git status --porcelain` — clean
means `Synced`, uncommitted changes mean `OutOfSync`. There is no second,
independently-verifiable repository to report alongside it, so none is
invented.
"""

from __future__ import annotations

import logging
import subprocess
from pathlib import Path

log = logging.getLogger(__name__)

# backend/app/services/gitops_service.py -> repo root, three parents up.
_REPO_ROOT = Path(__file__).resolve().parents[3]


def _run_git(*args: str) -> str | None:
    try:
        result = subprocess.run(
            ["git", *args],
            cwd=_REPO_ROOT,
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if result.returncode != 0:
            return None
        return result.stdout.strip()
    except (FileNotFoundError, subprocess.TimeoutExpired, OSError) as exc:
        log.warning("git command failed: %s", exc)
        return None


class GitOpsService:
    def repositories(self, db=None) -> list[dict]:
        branch = _run_git("rev-parse", "--abbrev-ref", "HEAD")
        if branch is None:
            # Not a real repo, or `git` isn't on PATH — report nothing rather
            # than inventing a repository that doesn't exist.
            return []

        commit = _run_git("rev-parse", "--short", "HEAD") or "unknown"
        remote = _run_git("remote", "get-url", "origin")
        provider = "GitHub" if remote and "github.com" in remote else "Local"
        dirty = _run_git("status", "--porcelain")
        sync_status = "Unknown" if dirty is None else ("OutOfSync" if dirty else "Synced")

        return [
            {
                "repositoryId": "repo_local_workdir",
                "provider": provider,
                "name": _REPO_ROOT.name,
                "defaultBranch": branch,
                "latestCommit": commit,
                "syncStatus": sync_status,
            }
        ]

    def sync(self, db=None) -> list[dict]:
        """"Synchronizing" here means re-reading the real, current git state
        — there is nothing to push or pull to, since this repository's own
        working tree is the thing being reported on."""
        return self.repositories(db)


gitops_service = GitOpsService()
