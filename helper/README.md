# Optional GitHub sync

Use the review queue on either site without connecting GitHub. For sync, use desktop Chrome on macOS or Linux with Python 3.9+, Git, curl, IANA time zones and a [GitHub SSH connection](https://docs.github.com/en/authentication/connecting-to-github-with-ssh) that works without an interactive prompt. New pairings also need the GitHub CLI (`gh`) signed in with read access to the target's repository metadata on github.com. The helper uses a read-only metadata request and Git over SSH. It does not take a password, token or browser cookies as input.

1. Choose a separate **empty private repository** on GitHub for each site by default, with `main` as the default branch. Leave README, license and initial files unchecked. Existing compatible solution archives are supported. Other repository layouts are unsupported.
2. Turn off other publishers such as NeetCode auto-commit. Sign in to the site you want to sync. Use its exact profile username, a GitHub-linked commit email and your preferred time zone.
3. Run the installer from the project or extracted release package. Omit either site's flag if you only use one. By default the installer pairs with the unpacked extension in the project's `dist/`. For a different location, add `--extension-id` with the ID from **Dashboard → GitHub sync → Setup and privacy**.

```sh
python3 helper/install.py \
  --name "Your Name" \
  --email "you@example.com" \
  --timezone America/New_York \
  --leetcode YOUR_LEETCODE_USERNAME OWNER/leetcode \
  --neetcode YOUR_NEETCODE_USERNAME OWNER/neetcode
```

Private is required by default for both sites. To target an existing public archive, add `--leetcode-visibility public` or `--neetcode-visibility public` independently. Explicit `private` is also supported. The helper never creates a GitHub repository or changes its visibility.

**Public exposes every archived solution and its comments, problem title and link, submission link and identifier, language, dates, counts, and Git name and email to anyone.** Check your code and author identity before publishing. This includes backfilled attempts. No problem statements, review notes, personal difficulty or assistance ratings are collected for the archive.

Add `--check` for a read-only connectivity check. Add `--mirror OWNER/REPO` for an existing NeetCode auto-commit repository whose submission file IDs should be skipped. This optional repository is read only. Rerun the installer to upgrade the helper or replace a pairing. An omitted site retains its pairing, and an omitted mirror is kept. Use the same extension ID. When updating only one of two pairings, keep the shared author, email and time zone unchanged. Disconnect the affected site first if changing accounts, destinations or visibility requirements. Use a new archive for a new account.

4. Open **Dashboard → GitHub sync**. Select the required visibility for each site. For Public, acknowledge the exposure. Choosing an option does not contact GitHub. Connect each site individually and check the account, repository and verified visibility. Connections start in Manual mode. Choose your repeat rule, then use **Sync now** or save **Automatic**. Reload open problem pages for immediate signals. Keep Chrome running and stay signed in. Closing Chrome pauses checks until startup.
5. Use **Scan all history → Import history** for older attempts. It may take many minutes. An interrupted scan can be retried. Keep the temporary tab in the background. Check the status line for errors if the account or site layout changes.

## What gets committed

- One commit on the default branch per eligible acceptance, using the original submission date in the configured time zone. The archived source is stored under `solutions/` and the generated README is updated. The helper never executes submitted code. NeetCode exposes UTC times at minute precision.
- **Repeat after N days** defaults to 30 calendar days. Skips do not restart the interval. A historical import also protects newer existing commits within the interval. **First per problem** skips any problem already represented. A full import processes eligible submissions oldest first. **All accepted** preserves genuine repeats, including identical solutions submitted on the same day.
- Matching happens separately per site and problem. Previously archived LeetCode submission IDs and NeetCode problem/index pairs are skipped under every rule, including after deleting a file from the latest tree. Changing rules never deletes or rewrites commits. A new full import under looser rules may add older solutions.
- Normal scans overlap by two days. The first starts from the most recent archived solve with overlap, or the last two days for an empty archive. The account calendar and signed-in history limit what can be imported. Automatic mode looks for acceptance signals on newly loaded problem tabs, checks again after submission, and catches up on Chrome startup and every 12 hours. Reload after granting access. The dashboard reports the most recent check.
- For new pairings the installer and helper check the GitHub repository name and exact public or private visibility during setup, connection, scan and again immediately before a fast-forward push. Unknown, internal or conflicting visibility blocks the operation. The dashboard shows visibility measured at connection time. GitHub settings could still change after verification. Existing legacy pairings remain private-only and use their original anonymous 404 and SSH checks. The dashboard marks that limitation. Upgrade the helper and reconnect to record explicit visibility. A rate limit or a concurrent change may require retrying. GitHub controls contribution visibility and indexing.

## Permissions and removal

Chrome stores the selected site, account, repository, repeat choices and scan status in local extension storage. It runs the acceptance observer only in automatic mode on the chosen site's problem pages. Each scan reads the paired signed-in profile and history in a dedicated tab. Review data stays in a separate local database. Source code is passed directly to the paired helper and staged in a temporary bare clone. The helper does not have an HTTP listener. The Chrome host manifest permits only the paired extension ID.

Disconnect each site to remove its access and stop future sync. A push already dispatched may finish. To uninstall the helper, remove the following user files after disconnecting. Keep your repositories unless you intend to delete the archived code.

| OS    | Helper and settings                          | Chrome registration                                                                      |
| ----- | -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| macOS | `~/Library/Application Support/RevisitSync/` | `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/org.revisit.sync.json` |
| Linux | `~/.config/RevisitSync/`                     | `~/.config/google-chrome/NativeMessagingHosts/org.revisit.sync.json`                     |
