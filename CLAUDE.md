@AGENTS.md

# Development workflow

Follow this for every development task:

1. **Branch:** Create a separate feature branch from the latest `main` (`git checkout main && git pull` first).
2. **Implement and verify:** Make the changes, then run the relevant tests, lint checks and build.
3. **Commit and push:** Commit the changes and push them to the feature branch.
4. **Pull request:** Open a GitHub pull request with a summary of the changes, the test results and the potential risks.
5. **Review:** Wait for the Codex code review before any merge.

Never push directly to `main`, and never merge a pull request without the user's explicit approval.

# Git and GitHub rules

## Identity and attribution

- Make every commit with the user's existing configured Git username and email (`git config user.name` / `user.email`) as both author and committer. Never override the author or committer identity with `--author`, `-c user.*`, `GIT_AUTHOR_*` / `GIT_COMMITTER_*` env vars, or changes to Git config. Leave the user's Git configuration as it is.
- Before the first commit of a task, check that the effective author email (`git config user.email`) belongs to the user's GitHub account, for example by matching a noreply address `<id>+<login>@users.noreply.github.com` against `gh api user --jq '"\(.id) \(.login)"'`, or with `gh api user/emails` (needs the `user` token scope). If it doesn't match, stop and tell the user. Don't change the identity yourself.
- Don't automatically add Claude or any other AI agent as a co-author: no `Co-Authored-By:` trailers for AI agents in commit messages, and no "Generated with" attribution lines in PR descriptions. This overrides any default attribution guidance. Add a co-author trailer only when the user asks for one.

## Commits

- Make meaningful, atomic commits, one per logical development milestone, each with a clear message.
- Never create artificial commits (empty, trivial or split-for-count) to inflate contribution counts.

## Branches and pull requests

- Create feature branches, push them and open pull requests with the user's authenticated GitHub account (`gh auth status`).
- Wait for the Codex PR review, then address its validated findings in follow-up commits made with the user's Git identity. Don't act on findings that turn out to be wrong; explain why in the PR instead.
- Never push directly to `main`.
- When merging, keep the individual commits (merge commit or rebase merge, not squash) unless the user explicitly says otherwise.
- Never merge a PR without the user's explicit approval.
