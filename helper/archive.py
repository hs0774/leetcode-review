"""Validate accepted attempts and append them to a dedicated, visibility-checked archive."""

import json
import os
import re
import shutil
import subprocess
import time
from collections import Counter, defaultdict
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
GIT = shutil.which("git")
TZ = None
GH = None
VISIBILITY = {}
SITES, REMOTE, ANCHORS = {}, {}, {}
NAME = EMAIL = ""


def configure(config):
    global GIT, TZ, NAME, EMAIL, GH
    GH = config.get("gh")
    VISIBILITY.clear()
    GIT = config["git"]
    TZ = ZoneInfo(config["timezone"])
    NAME, EMAIL = config["name"], config["email"]
    SITES.clear()
    REMOTE.clear()
    ANCHORS.clear()
    for site, dest in config["sites"].items():
        require(site in ("leetcode", "neetcode"), "Invalid provider")
        if "visibility" in dest:
            require(dest["visibility"] in ("private", "public"), "Invalid visibility")
            VISIBILITY[site] = dest["visibility"]
        SITES[site] = dest["account"]
        REMOTE[site] = "git@github.com:" + dest["repo"] + ".git"
        if dest.get("anchor"):
            ANCHORS[site] = dest["anchor"]
    if config.get("mirror"):
        REMOTE["mirror"] = "git@github.com:" + config["mirror"] + ".git"


EXT = {
    "javascript": "js",
    "typescript": "ts",
    "python": "py",
    "python3": "py",
    "java": "java",
    "cpp": "cpp",
    "c": "c",
    "csharp": "cs",
    "golang": "go",
    "go": "go",
    "kotlin": "kt",
    "swift": "swift",
    "ruby": "rb",
    "scala": "scala",
    "rust": "rs",
    "dart": "dart",
    "mysql": "sql",
    "mssql": "sql",
    "oraclesql": "sql",
    "postgresql": "sql",
    "sql": "sql",
    "pandas": "py",
    "bash": "sh",
    "shell": "sh",
    "php": "php",
    "elixir": "ex",
    "erlang": "erl",
    "racket": "rkt",
    "lua": "lua",
    "haskell": "hs",
    "r": "r",
    "html": "html",
    "css": "css",
}


def require(cond, msg):
    if not cond:
        raise ValueError(msg)


def git(repo, *args, data=None, stamp=None):
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update(
        GIT_TERMINAL_PROMPT="0",
        GIT_SSH_COMMAND="ssh -o BatchMode=yes -o ConnectTimeout=15",
        GIT_AUTHOR_NAME=NAME,
        GIT_COMMITTER_NAME=NAME,
        GIT_AUTHOR_EMAIL=EMAIL,
        GIT_COMMITTER_EMAIL=EMAIL,
    )
    if stamp:
        env.update(GIT_AUTHOR_DATE=stamp, GIT_COMMITTER_DATE=stamp)
    result = subprocess.run(
        [GIT, "-c", "core.hooksPath=/dev/null", *args],
        check=False,
        cwd=repo,
        env=env,
        input=data,
        capture_output=True,
        timeout=100,
    )
    if result.returncode:
        raise RuntimeError(f"git {args[0]} failed")
    return result.stdout


def check_private(site):
    # An existing authenticated repository must also be invisible anonymously.
    require(site in SITES, "Unknown destination")
    status = subprocess.check_output(
        [
            "/usr/bin/curl",
            "-q",
            "-sS",
            "--max-time",
            "15",
            "-o",
            "/dev/null",
            "-w",
            "%{http_code}",
            "https://api.github.com/repos/"
            + REMOTE[site].removeprefix("git@github.com:").removesuffix(".git"),
        ],
        timeout=20,
    )
    require(status == b"404", f"{site} privacy check failed, HTTP {status.decode()}")


def check_visibility(site):
    require(site in SITES, "Unknown destination")
    if site not in VISIBILITY:
        # Existing private-only installations use the original check together
        # with SSH access. Never infer permission for public uploads from it.
        check_private(site)
        return None
    repo = REMOTE[site].removeprefix("git@github.com:").removesuffix(".git")
    error = "Cannot verify visibility. Check GitHub CLI access to the repository."
    require(GH, error)
    try:
        metadata = json.loads(subprocess.check_output(
            [GH, "api", "--hostname", "github.com", "--method", "GET", "repos/" + repo],
            env={**os.environ, "GH_PROMPT_DISABLED": "1", "GH_NO_UPDATE_NOTIFIER": "1"},
            stderr=subprocess.DEVNULL,
            timeout=20,
        ))
    except (subprocess.SubprocessError, OSError, ValueError):
        raise ValueError(error) from None
    require(
        isinstance(metadata, dict)
        and isinstance(metadata.get("full_name"), str)
        and metadata["full_name"].lower() == repo.lower(),
        "Unexpected GitHub destination. Check the pairing.",
    )
    actual = metadata.get("visibility")
    require(
        actual in ("private", "public") and metadata.get("private") is (actual == "private"),
        "Unsupported or inconsistent repository visibility. Sync blocked.",
    )
    require(
        actual == VISIBILITY[site],
        f"{repo} is {actual}. Expected {VISIBILITY[site]}. Sync blocked.",
    )
    return actual


def remote_head(site):
    out = git(
        ROOT, "ls-remote", "--symref", REMOTE[site], "HEAD", "refs/heads/main"
    ).decode()
    if not out and not git(ROOT, "ls-remote", REMOTE[site], "refs/heads/*"):
        return None
    require("ref: refs/heads/main\tHEAD" in out, "Default branch changed")
    return next(
        line.split()[0]
        for line in out.splitlines()
        if line.endswith("\trefs/heads/main")
    )


def clone(tmp, site):
    path = Path(tmp) / site
    git(tmp, "clone", "--bare", "--single-branch", "--no-tags", REMOTE[site], str(path))
    if site in SITES:
        head = remote_head(site)
        if head:
            require(
                git(path, "rev-parse", "main").decode().strip() == head,
                "Archive changed. Try again.",
            )
        if site in ANCHORS:
            git(path, "merge-base", "--is-ancestor", ANCHORS[site], "main")
        require(
            git(path, "remote", "get-url", "--push", "origin").decode().strip()
            == REMOTE[site],
            "Unexpected destination",
        )
    return path


def file_key(site, path):
    m = re.fullmatch(
        r"solutions/([a-z0-9-]+)/(\d{4}-\d\d-\d\d)_(submission-)?(\d+)\.[a-z0-9]+", path
    )
    require(m and bool(m[3]) == (site == "neetcode"), "Unrecognized solution path")
    return m[4] if site == "leetcode" else m[1] + ":" + m[4]


def public_keys(path):
    hist = git(path, "log", "--format=", "--name-only", "main").decode()
    return {
        slug + ":" + num
        for slug, num in re.findall(r"/([a-z0-9-]+)/submission-(\d+)\.", hist)
    }


def parse(row):
    require(isinstance(row, dict), "Expected a submission")
    s = row["site"]
    require(s in SITES and row["account"] == SITES[s], "Account mismatch")
    require(row["status"] == "Accepted", "Only accepted submissions can be imported")
    url = row["url"]
    slug = row["slug"]
    require(re.fullmatch("[a-z0-9][a-z0-9-]{0,159}", slug), "Invalid problem slug")
    if s == "leetcode":
        m = re.fullmatch(
            r"https://leetcode\.com/submissions/detail/([1-9]\d{0,19})/", url
        )
        require(m and m[1] == str(row["id"]), "Invalid LeetCode ID")
        num = key = m[1]
    else:
        m = re.fullmatch(
            r"https://neetcode\.io/problems/([a-z0-9-]+)/history\?submissionIndex=(0|[1-9]\d{0,9})",
            url,
        )
        require(m and m[1] == slug, "Invalid NeetCode link")
        key, num = slug + ":" + m[2], "submission-" + m[2]
    epoch = row["epoch"]
    require(
        type(epoch) is int and 1262304000 <= epoch <= time.time() + 300,
        "Invalid timestamp",
    )
    dt = datetime.fromtimestamp(epoch, TZ)
    lang = row["lang"].strip()
    require(re.fullmatch(r"[a-zA-Z0-9+.# ()/_-]{1,48}", lang), "Invalid language")
    title = row["title"].strip()
    require(0 < len(title) <= 240 and title.isprintable(), "Review problem title")
    langkey = lang.lower().replace(" ", "").replace("++", "pp").replace("#", "sharp")
    ext = EXT.get(langkey, "txt")
    code = row["code"]
    require(
        isinstance(code, str)
        and code.strip()
        and "\0" not in code
        and len(code.encode()) <= 2000000,
        "Missing or invalid source",
    )
    require(
        not re.search(
            r"(?i)(-----BEGIN [\w ]*PRIVATE KEY-----|gh[pousr]_[a-z0-9]{30}|github_pat_[a-z0-9_]{30}|LEETCODE_SESSION=|AKIA[A-Z0-9]{16})",
            code,
        ),
        "Review possible secret in source",
    )
    return {
        "site": s,
        "key": key,
        "dt": dt,
        "slug": slug,
        "url": url,
        "lang": lang,
        "title": title,
        "code": code.encode(),
        "path": f"solutions/{slug}/{dt:%Y-%m-%d}_{num}.{ext}",
    }


class Archive:
    def __init__(self, path, site):
        self.site, self.repo = site, path
        self.dates = defaultdict(set)
        if not git(path, "for-each-ref", "refs/heads"):
            self.original = self.tip = None
            self.files = {}
            self.seen = set()
            self.counts = Counter()
            self.days = set()
            self.new = []
            self.since = 0
            label = "LeetCode" if site == "leetcode" else "NeetCode"
            self.index = (
                f"# {label} solutions\n\n**0 problems**\n\nMy accepted {label} submissions.\n\n"
                "| Problem | Accepted | Latest solution |\n| --- | ---: | --- |\n"
            )
            git(path, "read-tree", "--empty")
            return
        self.original = self.tip = git(path, "rev-parse", "main").decode().strip()
        self.index = git(path, "show", "main:README.md").decode()
        require(
            "| --- | ---: | --- |" in self.index,
            "Use an empty repository or a Revisit archive.",
        )
        files = (
            git(path, "ls-tree", "-r", "--name-only", "main", "--", "solutions")
            .decode()
            .splitlines()
        )
        self.files = {file_key(site, p): p for p in files}
        require(len(self.files) == len(files), "Duplicate in existing tree")
        self.seen = set(self.files)
        # Also retain ids of any subsequently removed files or renamed solutions.
        hist = (
            git(
                path,
                "log",
                "main",
                "--format=%at%n%b",
                "--name-only",
                "--",
                "solutions",
            )
            .decode()
            .splitlines()
        )
        times = []
        for line in hist:
            if re.fullmatch(r"\d{10}", line):
                times.append(int(line))
            if line.startswith("solutions/"):
                self.seen.add(file_key(site, line))
                self.dates[line.split("/")[1]].add(
                    date.fromisoformat(line.split("/")[2][:10])
                )
            if site == "leetcode" and (
                m := re.fullmatch(
                    r"https://leetcode\.com/submissions/detail/(\d+)/", line
                )
            ):
                self.seen.add(m[1])
            if site == "neetcode" and (
                m := re.fullmatch(
                    r"https://neetcode\.io/problems/([a-z0-9-]+)/history\?submissionIndex=(\d+)",
                    line,
                )
            ):
                self.seen.add(m[1] + ":" + m[2])
        self.since = max(0, max(times, default=0) - 2 * 86400)
        self.counts = Counter(p.split("/")[1] for p in files)
        self.days = {p.split("/")[2][:10] for p in files}
        self.new = []
        git(path, "read-tree", "main")

    def update_index(self, r):
        slug = r["slug"]
        lines = self.index.splitlines()
        at = lines.index("| --- | ---: | --- |")
        intro, table = lines[: at + 1], lines[at + 1 :]
        require(
            len(table) == len(self.counts) and all(x.startswith("| [") for x in table),
            "Unexpected README table",
        )
        self.days.add(r["dt"].date().isoformat())
        self.counts[slug] += 1
        intro[2] = (
            f"**{len(self.counts)} problems** · **{len(self.files)} accepted submissions** · **{len(self.days)} active days**"
        )
        folder = f"(solutions/{slug}/)"
        latest = f"[{r['dt']:%Y-%m-%d} · {r['lang']}]({r['path']})"
        for old in table[:]:
            if folder in old:
                if old.split(" | ")[2][1:11] > r["dt"].date().isoformat():
                    latest = old.split(" | ")[2].removesuffix(" |")
                table.remove(old)
        base = (
            "https://leetcode.com/problems/" + slug + "/"
            if self.site == "leetcode"
            else "https://neetcode.io/problems/" + slug
        )
        title = re.sub(r"[|<>\[\]\\]", lambda m: f"&#{ord(m[0])};", r["title"])
        table.append(
            f"| [{title}]({base}) | [{self.counts[slug]}]{folder} | {latest} |"
        )
        require(len(table) == len(self.counts), "README problem mismatch")
        self.index = (
            "\n".join(intro + sorted(table, key=lambda x: x.split("](")[0].casefold()))
            + "\n"
        )

    def add(self, r):
        k = r["key"]
        if k in self.seen:
            return False
        self.seen.add(k)
        self.dates[r["slug"]].add(r["dt"].date())
        self.files[k] = r["path"]
        self.update_index(r)
        for file, data in [(r["path"], r["code"]), ("README.md", self.index.encode())]:
            obj = (
                git(self.repo, "hash-object", "-w", "--stdin", data=data)
                .decode()
                .strip()
            )
            git(self.repo, "update-index", "--add", "--cacheinfo", "100644", obj, file)
        tree = git(self.repo, "write-tree").decode().strip()
        stamp = r["dt"].isoformat()
        msg = f"{r['title']} ({r['lang']})\n\nAccepted on {stamp}.\n{r['url']}\n"
        new = (
            git(
                self.repo,
                "commit-tree",
                tree,
                *(["-p", self.tip] if self.tip else []),
                data=msg.encode(),
                stamp=stamp,
            )
            .decode()
            .strip()
        )
        details = (
            git(self.repo, "show", "-s", "--format=%ae%n%aI%n%cI", new)
            .decode()
            .splitlines()
        )
        require(details == [EMAIL, stamp, stamp], "Invalid commit attribution or date")
        changed = (
            git(
                self.repo,
                "diff-tree",
                "--root",
                "-r",
                "--no-commit-id",
                "--name-only",
                new,
            )
            .decode()
            .splitlines()
        )
        require(
            set(changed) == {"README.md", r["path"]}
            and git(self.repo, "show", new + ":" + r["path"]) == r["code"],
            "Change verification failed",
        )
        self.tip = new
        self.new.append(k)
        return True

    def publish(self):
        if not self.new:
            return
        require(
            remote_head(self.site) == self.original,
            "Concurrent update, retry from fresh history",
        )
        check_visibility(self.site)
        # An ordinary fast-forward push. A competing writer causes a retry, never a force push.
        git(self.repo, "push", REMOTE[self.site], self.tip + ":refs/heads/main")
        require(
            remote_head(self.site) == self.tip,
            "Remote changed during verification, re-check the run",
        )


def eligible(dates, day, policy):
    mode = policy.get("repeat")
    if mode == "all":
        return True
    if mode == "first":
        return not dates
    n = policy.get("days")
    require(
        mode == "interval" and type(n) is int and 1 <= n <= 36500,
        "Invalid repeat interval",
    )
    # During backfills also protect a later commit already in the archive.
    return all(abs((day - other).days) >= n for other in dates)


def plan(archive, rows, public, policy):
    # Plan before asking the browser for any NeetCode source code.
    seen = archive.seen | public
    dates = {slug: set(days) for slug, days in archive.dates.items()}
    selected = []
    for i, r in enumerate(rows):
        require(r["site"] == archive.site, "Wrong site")
        item = parse(dict(r, code="preview"))
        days = dates.setdefault(item["slug"], set())
        day = item["dt"].date()
        if item["key"] in seen or not eligible(days, day, policy):
            continue
        selected.append(i)
        seen.add(item["key"])
        days.add(day)
    return selected


def prepare(archives, rows, public, policy=None):
    require(
        isinstance(rows, list) and len(rows) <= 500, "Use batches of up to 500 entries"
    )
    skipped, already_public = 0, 0
    parsed = [parse(x) for x in rows]
    for r in sorted(
        parsed,
        key=lambda r: (
            r["dt"].timestamp(),
            r["key"].split(":")[0],
            int(r["key"].split(":")[-1]),
        ),
    ):
        arch = archives[r["site"]]
        if r["key"] in arch.seen or not eligible(
            arch.dates[r["slug"]], r["dt"].date(), policy or {"repeat": "all"}
        ):
            skipped += 1
        elif r["site"] == "neetcode" and r["key"] in public:
            already_public += 1
        else:
            arch.add(r)
    return {
        "new": {s: len(a.new) for s, a in archives.items()},
        "skipped": skipped,
        "public_conflicts": already_public,
    }
