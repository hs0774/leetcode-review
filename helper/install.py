"""Pair Chrome's unpacked Revisit extension with one or two GitHub archives."""

import argparse
import hashlib
import json
import os
import re
import shutil
import sys
import tempfile
from pathlib import Path

import archive

HERE = Path(__file__).resolve().parent
HOST = "org.revisit.sync"


def extension_id(path):
    digest = hashlib.sha256(os.fsencode(path.resolve())).hexdigest()[:32]
    return "".join(chr(97 + int(c, 16)) for c in digest)


def settings(args):
    config = {
        "git": shutil.which("git"),
        "gh": shutil.which("gh"),
        "timezone": args.timezone,
        "name": args.name,
        "email": args.email,
        "sites": {},
        "mirror": args.mirror,
        "extension": args.extension_id,
    }
    if not config["git"] or not re.fullmatch("[a-p]{32}", args.extension_id):
        raise ValueError("Check Git installation and Chrome extension ID.")
    if not args.name.isprintable() or not re.fullmatch(
        r"[^@<>\s]+@[^@<>\s]+", args.email
    ):
        raise ValueError("Check Git author name and email.")
    names = set()
    for site in ("leetcode", "neetcode"):
        pair = getattr(args, site)
        visibility = getattr(args, site + "_visibility", "private")
        if visibility not in ("private", "public"):
            raise ValueError("Choose private or public.")
        if not pair:
            if visibility == "public":
                raise ValueError(f"Supply --{site} with --{site}-visibility public.")
            continue
        account, repo = pair
        if not re.fullmatch("[A-Za-z0-9_-]{1,80}", account):
            raise ValueError("Check account name.")
        config["sites"][site] = {
            "account": account, "repo": repo, "visibility": visibility,
        }
    if not config["sites"] or (args.mirror and "neetcode" not in config["sites"]):
        raise ValueError(
            "Supply at least one site and use --mirror only with NeetCode."
        )
    for repo in [dest["repo"] for dest in config["sites"].values()] + (
        [args.mirror] if args.mirror else []
    ):
        if (
            not re.fullmatch(
                r"[A-Za-z0-9-]{1,39}/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}", repo
            )
            or repo.lower() in names
        ):
            raise ValueError("Use distinct GitHub owner/repo names.")
        names.add(repo.lower())
    return config


def verify(config):
    archive.configure(config)
    with tempfile.TemporaryDirectory() as tmp:
        for site, dest in config["sites"].items():
            actual = archive.check_visibility(site)
            a = archive.Archive(archive.clone(tmp, site), site)
            dest["anchor"] = a.tip
            print(f"{site} · {dest['repo']} · {len(a.seen)} known IDs · {actual} verified")
        if config["mirror"]:
            archive.public_keys(archive.clone(tmp, "mirror"))


def keep_pairings(config, previous):
    # Re-pairing one site must not drop the other or its read-only mirror.
    if previous.get("extension") != config["extension"]:
        raise ValueError("Existing helper belongs to another extension. Check the pairing.")
    if previous["sites"].keys() - config["sites"].keys() and any(
        previous.get(key) != config[key] for key in ("name", "email", "timezone")
    ):
        raise ValueError("Keep the shared author and time zone when updating only one site.")
    for site, dest in previous["sites"].items():
        config["sites"].setdefault(site, dest)
    if not config["mirror"] and "neetcode" in config["sites"]:
        config["mirror"] = previous.get("mirror")
    repos = [dest["repo"].lower() for dest in config["sites"].values()]
    if config["mirror"]:
        repos.append(config["mirror"].lower())
    if len(set(repos)) != len(repos):
        raise ValueError("Use distinct repositories for each site and mirror.")


def install(config):
    if sys.platform == "darwin":
        base = Path.home() / "Library/Application Support"
        chrome = base / "Google/Chrome"
    elif sys.platform.startswith("linux"):
        base = Path.home() / ".config"
        chrome = base / "google-chrome"
    else:
        raise ValueError("This helper supports Chrome on macOS and Linux.")
    root = base / "RevisitSync"
    settings_file = root / "settings.json"
    if settings_file.exists():
        keep_pairings(config, json.loads(settings_file.read_text()))
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    manifest = chrome / "NativeMessagingHosts" / (HOST + ".json")
    manifest.parent.mkdir(parents=True, exist_ok=True)
    binary = root / "host.py"
    origin = "chrome-extension://" + config["extension"] + "/"
    data = {
        "name": HOST,
        "description": "Revisit GitHub sync",
        "type": "stdio",
        "path": str(binary),
        "allowed_origins": [origin],
    }
    interpreter = str(Path(sys.executable).absolute())
    if any(c.isspace() for c in interpreter):
        raise ValueError("Use a Python install path without spaces.")
    for target, content in [
        (root / "archive.py", (HERE / "archive.py").read_text()),
        (root / "settings.json", json.dumps(config)),
        (binary, "#!" + interpreter + " -Es\n" + (HERE / "host.py").read_text()),
        (manifest, json.dumps(data, indent=2)),
    ]:
        with tempfile.NamedTemporaryFile(
            dir=target.parent, mode="w", delete=False
        ) as f:
            f.write(content)
            os.fchmod(f.fileno(), 0o700 if target == binary else 0o600)
        os.replace(f.name, target)
    print(
        "Paired with",
        config["extension"],
        "· Enable each site in Dashboard → GitHub sync.",
    )


def main():
    os.umask(0o077)
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--extension-id", default=extension_id(HERE.parent / "dist"))
    for flag in ("name", "email", "timezone"):
        p.add_argument("--" + flag, required=True)
    for site in ("leetcode", "neetcode"):
        p.add_argument("--" + site, nargs=2, metavar=("USERNAME", "OWNER/REPO"))
        p.add_argument(
            "--" + site + "-visibility", choices=("private", "public"), default="private",
            help="Required existing visibility. Public shares accepted source, links, dates "
                 "and Git name/email with everyone. This never changes a repository.",
        )
    p.add_argument(
        "--mirror",
        help="Optional existing NeetCode public repo to check for duplicates (read only).",
    )
    p.add_argument(
        "--check",
        action="store_true",
        help="Only check access and archive compatibility.",
    )
    args = p.parse_args()
    config = settings(args)
    verify(config)
    if not args.check:
        install(config)


if __name__ == "__main__":
    main()
