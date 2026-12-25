"""Offline-only visibility and pairing checks. All subprocesses and Git are mocks."""

import json
import subprocess
import unittest
from argparse import Namespace
from unittest.mock import patch

import archive
import host
import install


def metadata(site, visibility):
    return json.dumps({
        "full_name": "student/" + site,
        "visibility": visibility,
        "private": visibility == "private",
    }).encode()


class VisibilityTests(unittest.TestCase):
    def setUp(self):
        for key in ("GIT", "GH", "TZ", "NAME", "EMAIL"):
            self.addCleanup(setattr, archive, key, getattr(archive, key))
        for key in ("SITES", "REMOTE", "ANCHORS", "VISIBILITY"):
            mapping = patch.dict(getattr(archive, key), {}, clear=True)
            mapping.start()
            self.addCleanup(mapping.stop)
        self.get = self.stub(subprocess, "check_output")
        self.stub(subprocess, "run").side_effect = AssertionError("unexpected process")
        self.git = self.stub(archive, "git")
        self.stub(install.shutil, "which").side_effect = lambda binary: "/mock/" + binary
        self.args = Namespace(
            extension_id="a" * 32, name="Example", email="test@example.test",
            timezone="UTC", mirror=None,
            leetcode=("student", "student/leetcode"),
            neetcode=("student", "student/neetcode"),
        )
        self.args.neetcode_visibility = "public"
        self.config = install.settings(self.args)
        archive.configure(self.config)

    def stub(self, module, name):
        context = patch.object(module, name)
        self.addCleanup(context.stop)
        return context.start()

    def test_private_default_independent_public_choice_and_read_only_metadata(self):
        for public, private in [("neetcode", "leetcode"), ("leetcode", "neetcode")]:
            setattr(self.args, public + "_visibility", "public")
            if hasattr(self.args, private + "_visibility"):
                delattr(self.args, private + "_visibility")
            archive.configure(install.settings(self.args))
            for site, expected in [(private, "private"), (public, "public")]:
                self.get.return_value = metadata(site, expected)
                self.assertEqual(archive.check_visibility(site), expected)
                self.assertEqual(self.get.call_args.args[0], [
                    "/mock/gh", "api", "--hostname", "github.com",
                    "--method", "GET", "repos/student/" + site,
                ])
        self.git.assert_not_called()

    def test_unexpected_metadata_and_changed_visibility_block(self):
        for body in [
            metadata("neetcode", "public"), metadata("leetcode", "public"),
            metadata("leetcode", "internal"), b"bad JSON", b"{}",
            metadata("leetcode", "private").replace(b"true", b"false"),
        ]:
            self.get.return_value = body
            with self.assertRaises(ValueError):
                archive.check_visibility("leetcode")
        self.get.return_value = metadata("neetcode", "private")
        with self.assertRaisesRegex(ValueError, "is private"):
            archive.check_visibility("neetcode")
        self.git.assert_not_called()

    def test_unavailable_metadata_fails_closed(self):
        for error in [FileNotFoundError(), subprocess.TimeoutExpired("mock", 20),
                      subprocess.CalledProcessError(1, "mock")]:
            self.get.side_effect = error
            with self.assertRaisesRegex(ValueError, "Cannot verify"):
                archive.check_visibility("neetcode")
        archive.GH = None
        with self.assertRaises(ValueError):
            archive.check_visibility("leetcode")
        self.git.assert_not_called()

    def test_recheck_before_publish_stops_changed_destination(self):
        self.get.side_effect = [metadata("leetcode", "private"), metadata("leetcode", "public")]
        self.assertEqual(archive.check_visibility("leetcode"), "private")
        target = object.__new__(archive.Archive)
        target.site, target.new, target.original = "leetcode", ["fixture"], "prior"
        with patch.object(archive, "remote_head", return_value="prior"):
            with self.assertRaisesRegex(ValueError, "is public"):
                target.publish()
        self.assertEqual(self.get.call_count, 2)
        self.git.assert_not_called()

    def test_legacy_private_config_cannot_grant_public_access(self):
        del self.config["sites"]["leetcode"]["visibility"]
        archive.configure(self.config)
        with patch.object(archive, "check_private") as original:
            self.assertIsNone(archive.check_visibility("leetcode"))
            original.assert_called_once_with("leetcode")
        self.get.assert_not_called()
        self.git.assert_not_called()

    def test_visibility_verified_on_info_and_explicit_public_identity_required(self):
        self.get.return_value = metadata("neetcode", "public")
        request = {"action": "info", "site": "neetcode"}
        with patch.object(host, "read", return_value=request), patch.object(host, "write") as send:
            host.session(self.config)
        self.assertEqual(send.call_args.args[0]["visibility"], "public")
        self.get.assert_called_once()
        self.git.assert_not_called()
        identity = dict(site="neetcode", timezone="UTC", account="student", repo="student/neetcode")
        for attempted in [identity, dict(identity, visibility="private")]:
            with patch.object(host, "read", return_value={
                "action": "scan", "site": "neetcode", "identity": attempted,
            }), self.assertRaisesRegex(ValueError, "Pairing changed"):
                host.session(self.config)
        self.git.assert_not_called()

    def test_legacy_private_identity_accepted_but_rechecked_before_scan(self):
        self.get.return_value = metadata("leetcode", "public")
        hello = {
            "action": "scan", "site": "leetcode", "policy": {"repeat": "all"},
            "identity": dict(site="leetcode", timezone="UTC", account="student", repo="student/leetcode"),
        }
        with patch.object(host, "read", return_value=hello), self.assertRaisesRegex(ValueError, "is public"):
            host.session(self.config)
        self.get.assert_called_once()
        self.git.assert_not_called()

    def test_matching_public_and_legacy_private_scans_reach_only_their_site(self):
        for site in ["leetcode", "neetcode"]:
            visibility = self.config["sites"][site]["visibility"]
            self.get.return_value = metadata(site, visibility)
            identity = dict(site=site, timezone="UTC", account="student", repo="student/" + site)
            if visibility == "public":
                identity["visibility"] = visibility
            hello = {
                "action": "scan", "site": site, "identity": identity, "policy": {"repeat": "all"},
            }
            with patch.object(host, "read", side_effect=[hello, None]), \
                 patch.object(host, "write") as send, \
                 patch.object(archive, "clone") as clone, patch.object(archive, "Archive"):
                host.session(self.config)
            self.assertEqual(clone.call_args.args[1], site)
            self.assertEqual(send.call_args.args[0]["visibility"], visibility)
        self.git.assert_not_called()

    def test_upgrade_preserves_omitted_site_anchor_and_mirror(self):
        old = self.config
        old["sites"]["neetcode"]["anchor"] = "original"
        old["mirror"] = "student/mirror"
        self.args.neetcode = None
        del self.args.neetcode_visibility
        new = install.settings(self.args)
        with self.assertRaisesRegex(ValueError, "shared author"):
            install.keep_pairings(dict(new, email="other@example.test"), old)
        install.keep_pairings(new, old)
        self.assertEqual(new["sites"]["neetcode"], old["sites"]["neetcode"])
        self.assertEqual(new["mirror"], old["mirror"])
        self.assertEqual(new["sites"]["leetcode"]["visibility"], "private")
        new["extension"] = "b" * 32
        with self.assertRaises(ValueError):
            install.keep_pairings(new, old)
        self.git.assert_not_called()
        self.get.assert_not_called()
