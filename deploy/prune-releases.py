#!/usr/bin/env python3
"""Retain the active kayaXstudio release and the newest other release.

Dry run by default. The scheduled run leaves releases younger than 24 hours
alone so a build in progress cannot be removed. Use --older-than-hours 0 only
for a supervised cleanup after checking the candidate list.
"""

import argparse
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time


ROOT = Path("/srv/kayaxstudio/releases")
CURRENT = Path("/srv/kayaxstudio/current")
SERVICES = ("kayaxstudio.service", "kayaxstudio-gmailvibe-ws.service")
RELEASE_NAME = re.compile(r"[0-9]{8}-[a-z0-9][a-z0-9-]*\Z")


def active_release() -> Path:
    if not CURRENT.is_symlink():
        raise RuntimeError(f"Missing production symlink: {CURRENT}")
    target = CURRENT.resolve(strict=True)
    if target.parent != ROOT or not target.is_dir():
        raise RuntimeError(f"Production target is outside the release root: {target}")
    return target


def assert_services_active() -> None:
    for service in SERVICES:
        result = subprocess.run(
            ("systemctl", "is-active", "--quiet", service), check=False
        )
        if result.returncode:
            raise RuntimeError(f"Required service is inactive: {service}")


def referenced_by_process(release: Path) -> bool:
    prefix = os.fsencode(str(release))
    for proc in Path("/proc").iterdir():
        if not proc.name.isdigit():
            continue
        try:
            for link in ("cwd", "exe"):
                target = os.readlink(proc / link)
                if target == str(release) or target.startswith(str(release) + "/"):
                    return True
            command = (proc / "cmdline").read_bytes()
            if prefix in command:
                return True
        except (OSError, PermissionError):
            continue
    return False


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="remove eligible old releases")
    parser.add_argument(
        "--older-than-hours", type=float, default=24,
        help="minimum age of releases to remove (default: 24)",
    )
    args = parser.parse_args()
    if args.older_than_hours < 0:
        parser.error("--older-than-hours cannot be negative")
    if ROOT.is_symlink() or not ROOT.is_dir() or ROOT.resolve() != ROOT:
        raise RuntimeError(f"Unexpected release root: {ROOT}")

    assert_services_active()
    active = active_release()
    releases = sorted(
        (entry for entry in ROOT.iterdir()
         if entry.is_dir() and not entry.is_symlink()
         and RELEASE_NAME.fullmatch(entry.name)),
        key=lambda entry: entry.stat().st_ctime_ns,
        reverse=True,
    )
    if active not in releases:
        raise RuntimeError(f"Active release has an unexpected name: {active}")
    previous = next((entry for entry in releases if entry != active), None)
    keep = {active, previous}
    print(f"active={active.name}", flush=True)
    print(f"previous={previous.name if previous else 'none'}", flush=True)

    cutoff = time.time() - args.older_than_hours * 3600
    for release in releases:
        if release in keep:
            continue
        if release.stat().st_ctime > cutoff:
            print(f"skip_recent={release.name}", flush=True)
            continue
        if referenced_by_process(release):
            print(f"skip_running={release.name}", flush=True)
            continue
        if release.resolve(strict=True).parent != ROOT:
            raise RuntimeError(f"Release escapes root: {release}")
        if os.path.ismount(release):
            raise RuntimeError(f"Release is a mount point: {release}")
        if active_release() != active:
            raise RuntimeError("Production symlink changed during cleanup")
        if args.apply:
            if not release.is_dir() or release.is_symlink():
                raise RuntimeError(f"Release changed before deletion: {release}")
            shutil.rmtree(release)
            print(f"removed={release.name}", flush=True)
        else:
            print(f"would_remove={release.name}", flush=True)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, RuntimeError) as error:
        print(f"error={error}", file=sys.stderr)
        sys.exit(1)
