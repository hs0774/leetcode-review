"""Chrome native messaging. Accept a single, paired, one-site operation per port."""

import fcntl
import json
import os
import struct
import sys
import tempfile

import archive as core


def read():
    header = sys.stdin.buffer.read(4)
    if not header:
        return None
    core.require(len(header) == 4, "Incomplete message.")
    size = struct.unpack("=I", header)[0]
    core.require(1 <= size <= 16_000_000, "Invalid message size.")
    data = sys.stdin.buffer.read(size)
    core.require(len(data) == size, "Truncated message.")
    return json.loads(data)


def write(data):
    raw = json.dumps(data, separators=(",", ":")).encode()
    core.require(len(raw) < 1_000_000, "Status message too large.")
    sys.stdout.buffer.write(struct.pack("=I", len(raw)) + raw)
    sys.stdout.buffer.flush()


def session(config):
    hello = read()
    core.require(
        isinstance(hello, dict) and hello.get("action") in ("info", "scan"),
        "Invalid operation.",
    )
    site = hello.get("site")
    core.require(
        site in core.SITES, "This site is not paired. Run the Revisit helper installer."
    )
    dest = config["sites"][site]
    identity = {
        "site": site,
        "account": dest["account"],
        "repo": dest["repo"],
        "timezone": config["timezone"],
    }
    if "visibility" in dest:
        identity["visibility"] = dest["visibility"]
    if hello["action"] == "info":
        if "visibility" in identity:
            core.check_visibility(site)
        write(dict(ok=True, **identity))
        return
    # Existing private connections predate visibility. Public always needs
    # an explicit, matching choice from both the dashboard and the helper.
    expected = dict(identity)
    if expected.get("visibility") == "private" and "visibility" not in (hello.get("identity") or {}):
        del expected["visibility"]
    core.require(
        hello.get("identity") == expected, "Pairing changed. Reconnect this site."
    )
    policy = hello["policy"]
    core.eligible(set(), None, policy)
    with tempfile.TemporaryDirectory(prefix="revisit-") as tmp:
        core.check_visibility(site)
        a = core.Archive(core.clone(tmp, site), site)
        write(dict(ok=True, **identity, since=a.since, total=len(a.files)))
        request = read()
        if request is None:
            return
        rows = request.get("rows")
        core.require(
            request.get("action") == "plan"
            and isinstance(rows, list)
            and len(rows) <= 50000,
            "Invalid scan metadata.",
        )
        public = set()
        if (
            site == "neetcode"
            and "mirror" in core.REMOTE
            and any(r.get("key") not in a.seen for r in rows)
        ):
            public = core.public_keys(core.clone(tmp, "mirror"))
        indexes = core.plan(a, rows, public, policy)
        write({"ok": True, "indexes": indexes})
        prepared = 0
        while prepared < len(indexes):
            request = read()
            if request is None:
                return
            codes = request.get("codes")
            core.require(
                request.get("action") == "batch"
                and isinstance(codes, list)
                and 0 < len(codes) <= min(500, len(indexes) - prepared),
                "Invalid source batch.",
            )
            batch = [
                dict(rows[index], code=code)
                for index, code in zip(indexes[prepared : prepared + len(codes)], codes)
            ]
            core.prepare({site: a}, batch, public, policy)
            prepared += len(codes)
            core.require(len(a.new) == prepared, "History changed. Retry the scan.")
            write({"ok": True, "prepared": prepared})
        confirm = read()
        if confirm is None:
            return
        core.require(confirm == {"action": "publish"}, "Expected publish confirmation.")
        with open(core.ROOT / ".sync.lock", "a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            a.publish()
        write(
            {
                "ok": True,
                "added": len(a.new),
                "total": len(a.files),
                "skipped": len(rows) - len(a.new),
            }
        )


if __name__ == "__main__":
    os.umask(0o077)
    config = json.loads((core.ROOT / "settings.json").read_text())
    if (
        len(sys.argv) != 2
        or sys.argv[1].rstrip("/") != "chrome-extension://" + config["extension"]
    ):
        sys.exit(1)
    try:
        core.configure(config)
        session(config)
    except BlockingIOError:
        write({"ok": False, "error": "Another sync is running. Try again shortly."})
    except ValueError as exc:
        write({"ok": False, "error": str(exc)[:160]})
    except Exception:  # noqa: BLE001 - never forward raw errors or source to Chrome
        write(
            {
                "ok": False,
                "error": "Check your connection, repository and GitHub access.",
            }
        )
