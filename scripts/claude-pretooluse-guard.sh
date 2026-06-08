#!/usr/bin/env bash
# Claude Code PreToolUse safety hook.
#
# Hooks receive the tool invocation as JSON on stdin:
#   { "tool_name": "Bash" | "Write" | "Edit" | "MultiEdit",
#     "tool_input": { "command": "...", "file_path": "...", ... } }
#
# Exit codes:
#   0  → allow the tool call
#   2  → block the tool call; stderr is shown to Claude as the reason
#
# AGENTS.md philosophy: "機械が落とせない判断系" だけドキュメントに残し、機械で
# 落とせるものはハーネスで縛る。This script is the last-resort gate for the
# small set of destructive actions that should NEVER be reached even with the
# user's permission mode set to "accept all" — git history loss, force-push to
# main, .env disclosure, package publish, recursive chmod, etc.
#
# To extend: add a new pattern + message under the case statements below.
# To bypass (one-off): the user can edit / override .claude/settings.json
# locally — never disable here.

set -euo pipefail

payload="$(cat)"
tool_name="$(printf '%s' "$payload" | jq -r '.tool_name // empty')"

block() {
  # stderr is surfaced to Claude as the block reason.
  printf '[PreToolUse guard] BLOCKED: %s\n' "$1" >&2
  printf 'If this is intentional, ask the user to run the command directly.\n' >&2
  exit 2
}

case "$tool_name" in
  Bash)
    command="$(printf '%s' "$payload" | jq -r '.tool_input.command // empty')"
    [ -z "$command" ] && exit 0

    # Recursive deletes anywhere under the repo / system root.
    # rm -rf /, rm -rf /*, rm -rf ~, rm -rf $HOME, rm -rf .
    if printf '%s' "$command" | grep -Eq '\brm[[:space:]]+(-[A-Za-z]*[rRf][A-Za-z]*[[:space:]]+)+(/|/\*|~|\$HOME|\.\s*$|\./?\s*$)'; then
      block "recursive delete of root / home / cwd (\`$command\`)."
    fi
    # rm -rf any-subdir is allowed — caller often needs it for build artefacts —
    # but `rm -rf .git` would brick the repo.
    if printf '%s' "$command" | grep -Eq '\brm[[:space:]]+(-[A-Za-z]*[rRf][A-Za-z]*[[:space:]]+)+\.git(/|$|[[:space:]])'; then
      block "deleting .git would destroy local history (\`$command\`)."
    fi

    # Force-push (in any shape) to main / master.
    if printf '%s' "$command" | grep -Eq 'git[[:space:]]+push.*(--force|--force-with-lease|[[:space:]]-f([[:space:]]|$))' \
       && printf '%s' "$command" | grep -Eq '(main|master)'; then
      block "force push to main/master (\`$command\`). Push to a feature branch and open a PR."
    fi

    # Hard reset on main / master.
    if printf '%s' "$command" | grep -Eq 'git[[:space:]]+reset[[:space:]]+(--hard|-h)' \
       && printf '%s' "$command" | grep -Eq '(main|master|origin/main|origin/master)'; then
      block "hard reset of main/master (\`$command\`)."
    fi

    # Publishing — almost never what an agent should be doing autonomously.
    if printf '%s' "$command" | grep -Eq '(^|[[:space:]])(npm|pnpm|yarn)[[:space:]]+publish([[:space:]]|$)'; then
      block "package publish (\`$command\`). Ask the user to publish manually."
    fi

    # Skipping commit hooks / signing.
    if printf '%s' "$command" | grep -Eq 'git[[:space:]]+(commit|push|merge|rebase).*--no-verify'; then
      block "--no-verify bypasses pre-commit / pre-push hooks (\`$command\`)."
    fi
    if printf '%s' "$command" | grep -Eq 'git[[:space:]]+commit.*(--no-gpg-sign|-c[[:space:]]+commit\.gpgsign=false)'; then
      block "bypassing commit signing (\`$command\`)."
    fi

    # Wide-open recursive chmod.
    if printf '%s' "$command" | grep -Eq '\bchmod[[:space:]]+(-R[[:space:]]+)?(777|a\+rwx)\b'; then
      block "recursive chmod 777 (\`$command\`)."
    fi

    # `git checkout main` followed by destructive ops — checking out main is
    # fine on its own, but `git checkout main && git reset --hard` etc. is
    # caught by the reset rule above.

    # curl | sh — pulls and runs remote code without review.
    if printf '%s' "$command" | grep -Eq '(curl|wget)[[:space:]]+[^|]+\|[[:space:]]*(sh|bash|zsh|sudo)'; then
      block "piping remote content into a shell (\`$command\`). Download, inspect, then run."
    fi
    ;;

  Write|Edit|MultiEdit)
    file_path="$(printf '%s' "$payload" | jq -r '.tool_input.file_path // empty')"
    [ -z "$file_path" ] && exit 0

    # .env* — anything matching .env but NOT .env.example.
    # Catches .env, .env.local, .env.production, .env.development, etc.
    basename_path="$(basename "$file_path")"
    case "$basename_path" in
      .env|.env.*)
        if [ "$basename_path" != ".env.example" ]; then
          block "writing to $file_path. Secrets must not enter the repo. Edit .env.example (placeholder values only) or have the user update their local .env directly."
        fi
        ;;
    esac

    # Edits to .git/ internals (config, hooks, HEAD).
    case "$file_path" in
      */.git/*|.git/*)
        block "writing inside .git/ ($file_path) — manipulating refs / config / hooks via the editor tools is too dangerous."
        ;;
    esac
    ;;
esac

exit 0
