"""All writes stay in a temporary directory. No GitHub connection is used."""

import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo

import archive as sy

sy.SITES.update(leetcode="student", neetcode="learner")
sy.NAME, sy.EMAIL = "Test", "person@example.test"
sy.TZ = ZoneInfo("America/New_York")
sy.GIT = shutil.which("git")


def example(site, number, slug="two-sum"):
    url = (
        f"https://leetcode.com/submissions/detail/{number}/"
        if site == "leetcode"
        else f"https://neetcode.io/problems/{slug}/history?submissionIndex={number}"
    )
    return {
        "site": site,
        "account": sy.SITES[site],
        "status": "Accepted",
        "title": "Two Sum",
        "slug": slug,
        "id": number,
        "lang": "JavaScript",
        "epoch": 1770003600,
        "url": url,
        "code": "const answer = 1;\n",
    }


class Tests(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.root = Path(d.name)
        self.dests = {}
        for site in sy.SITES:
            p = self.root / site
            p.mkdir()
            sy.git(p, "init", "-b", "main")
            r = sy.parse(example(site, 11))
            (p / r["path"]).parent.mkdir(parents=True)
            (p / r["path"]).write_bytes(r["code"])
            (p / "README.md").write_text(
                "# Test\n\n**1 problem**\n\nSample\n\n| Problem | Accepted | Latest solution |\n| --- | ---: | --- |\n| [Two Sum](https://example.org) | [1](solutions/two-sum/) | [2026-02-01 · JavaScript](solutions/two-sum/a.js) |\n"
            )
            sy.git(p, "add", ".")
            sy.git(p, "commit", "-m", r["url"], stamp=r["dt"].isoformat())
            self.dests[site] = str(self.root / (site + ".git"))
            sy.git(self.root, "clone", "--bare", str(p), self.dests[site])
        remotes = patch.dict(sy.REMOTE, self.dests)
        remotes.start()
        self.addCleanup(remotes.stop)
        chk = patch.object(sy, "check_private")
        self.privacy = chk.start()
        self.addCleanup(chk.stop)

    def load(self, label):
        out = {}
        for site in sy.SITES:
            p = self.root / (label + site)
            sy.git(self.root, "clone", "--bare", self.dests[site], str(p))
            out[site] = sy.Archive(p, site)
        return out

    def test_replay_and_race(self):
        a = self.load("first")
        b = self.load("concurrent")
        rows = [example(s, n) for s in sy.SITES for n in [11, 12, 12, 13]]
        # Same code and time, distinct submission IDs. NeetCode indexes are scoped per problem.
        rows.append(example("neetcode", 12, "another-problem"))
        for batch in [a, b]:
            summary = sy.prepare(batch, rows, set())
            self.assertEqual(summary["new"], {"leetcode": 2, "neetcode": 3})
            self.assertEqual(summary["skipped"], 4)
        for s in sy.SITES:
            a[s].publish()
            with self.assertRaisesRegex(ValueError, "Concurrent"):
                b[s].publish()
        c = self.load("retry")
        self.assertEqual(sy.prepare(c, rows, set())["skipped"], len(rows))
        for s in sy.SITES:
            c[s].publish()
            self.assertEqual(sy.remote_head(s), a[s].tip)
            self.assertIn("2026-02-01_", next(iter(c[s].files.values())))
            self.assertIn("[3](solutions/two-sum/)", c[s].index)
            self.assertEqual(len(c[s].seen), 3 if s == "leetcode" else 4)

    def test_no_public_duplicates_or_invalid_inputs(self):
        a = self.load("reject")
        r = example("neetcode", 16)
        self.assertEqual(sy.prepare(a, [r], {"two-sum:16"})["public_conflicts"], 1)
        self.assertFalse(a["neetcode"].new)
        for field, value in [
            ("status", "Wrong Answer"),
            ("account", "other"),
            ("slug", "../etc"),
            ("code", ""),
            ("url", "https://example.org"),
        ]:
            with self.assertRaises(ValueError):
                sy.prepare(a, [{**r, field: value}], set())
        sy.prepare(a, [r], set())
        self.privacy.side_effect = ValueError("Privacy changed")
        with self.assertRaisesRegex(ValueError, "Privacy changed"):
            a["neetcode"].publish()
        self.assertEqual(sy.remote_head("neetcode"), a["neetcode"].original)

    def test_partial_retry(self):
        rows = [example(s, 15) for s in sy.SITES]
        a = self.load("first")
        sy.prepare(a, rows, set())
        a["leetcode"].publish()
        b = self.load("retry")
        self.assertEqual(
            sy.prepare(b, rows, set())["new"], {"leetcode": 0, "neetcode": 1}
        )
        b["neetcode"].publish()
        self.assertEqual(sy.prepare(self.load("complete"), rows, set())["skipped"], 2)

    def test_repeat_rules(self):
        a = self.load("rules")
        for site, arch in a.items():
            rows = [
                dict(example(site, 20 + i), epoch=1770003600 + d * 86400)
                for i, d in enumerate([1, 29, 30, 31, 59, 60])
            ]
            rows.append(example(site, 22, "other"))
            self.assertEqual(
                sy.plan(arch, rows, set(), {"repeat": "all"}),
                list(range(7)) if site == "neetcode" else list(range(6)),
            )
            self.assertEqual(sy.plan(arch, rows, set(), {"repeat": "first"}), [6])
            interval = {"repeat": "interval", "days": 30}
            self.assertEqual(
                sy.plan(arch, rows, set(), interval),
                [2, 5, 6] if site == "neetcode" else [2, 5],
            )
            self.assertEqual(sy.prepare(a, rows[:-1], set(), interval)["new"][site], 2)
            self.assertFalse(sy.plan(arch, rows[:-1], set(), interval))
            with self.assertRaises(ValueError):
                sy.plan(arch, rows, set(), {"repeat": "interval", "days": 0})

    def test_empty_archive_and_local_midnight(self):
        site = "leetcode"
        path = self.root / "new.git"
        sy.git(self.root, "init", "--bare", "-b", "main", str(path))
        sy.REMOTE[site] = str(path)
        (self.root / "first").mkdir()
        a = sy.Archive(sy.clone(self.root / "first", site), site)
        rows = [dict(example(site, n), epoch=1735793940 + (n - 1) * 60) for n in (1, 2)]
        sy.prepare({site: a}, rows, set(), {"repeat": "interval", "days": 1})
        self.assertEqual(len(a.new), 2)
        a.publish()
        self.assertEqual(sy.remote_head(site), a.tip)
        self.assertEqual(a.days, {"2025-01-01", "2025-01-02"})

    def test_native_plan_and_publish(self):
        import host

        site = "neetcode"
        config = {
            "sites": {site: {"repo": "student/archive", "account": sy.SITES[site]}},
            "timezone": "America/New_York",
        }
        identity = dict(site=site, timezone=config["timezone"], **config["sites"][site])
        hello = {
            "action": "scan",
            "site": site,
            "identity": identity,
            "policy": {"repeat": "interval", "days": 30},
        }
        accepted = dict(example(site, 12), epoch=1770003600 + 31 * 86400)
        code = accepted.pop("code")
        reqs = [
            hello,
            {"action": "plan", "rows": [example(site, 11), accepted]},
            {"action": "batch", "codes": [code]},
            {"action": "publish"},
        ]
        with (
            patch.object(sy, "ROOT", self.root),
            patch.object(host, "read", side_effect=reqs),
            patch.object(host, "write") as send,
        ):
            host.session(config)
        self.assertEqual(send.call_args_list[1].args[0]["indexes"], [1])
        self.assertEqual(send.call_args.args[0]["added"], 1)
        self.assertEqual(len(self.load("published")[site].seen), 2)
        with (
            patch.object(
                host,
                "read",
                return_value=dict(hello, identity=dict(identity, repo="other")),
            ),
            self.assertRaisesRegex(ValueError, "Pairing changed"),
        ):
            host.session(config)

    def test_only_paired_accounts(self):
        from argparse import Namespace

        import install

        for site in sy.SITES:
            args = Namespace(
                timezone="UTC",
                name="Test",
                email="test@example.test",
                mirror=None,
                extension_id="a" * 32,
                leetcode=None,
                neetcode=None,
            )
            setattr(args, site, ("student", "student/archive"))
            self.assertEqual(list(install.settings(args)["sites"]), [site])
            setattr(args, site, ("student", "../archive"))
            with self.assertRaises(ValueError):
                install.settings(args)


if __name__ == "__main__":
    unittest.main()
