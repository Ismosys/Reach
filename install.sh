#!/usr/bin/env bash
# Install the skill into ~/.claude/skills.
#
#   ./install.sh                   copy it in
#   ./install.sh --link            symlink it, so edits here take effect immediately
#   ./install.sh --with-adapters   also install the four worked discovery adapters
#   ./install.sh --help
#
# The skill itself has no dependencies: everything it needs is in Node's standard
# library. --with-adapters copies the discovery adapters in and runs their npm installs,
# which is what gives you a tool for step 2 of the workflow, finding prospects. Without
# it the skill can qualify, research, write, guard and draft, but cannot enumerate a
# platform. Its market is independent musicians; the code transfers to any market.

set -euo pipefail

NAME="outreach-engine"
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/skill"
DEST_DIR="${CLAUDE_SKILLS_DIR:-$HOME/.claude/skills}"
DEST="$DEST_DIR/$NAME"
LINK=0
ADAPTERS=0

for a in "$@"; do
  case "$a" in
    --link) LINK=1 ;;
    --with-adapters) ADAPTERS=1 ;;
    --help|-h)
      sed -n '2,13p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) echo "unknown option: $a" >&2; exit 1 ;;
  esac
done

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is required and was not found. Install Node 18 or newer, then run this again." >&2
  exit 1
fi
MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$MAJOR" -lt 18 ]; then
  echo "Node $MAJOR found; this needs Node 18 or newer." >&2
  exit 1
fi

mkdir -p "$DEST_DIR"

# Never overwrite an existing skill silently: move it aside with a timestamp.
if [ -e "$DEST" ] || [ -L "$DEST" ]; then
  BACKUP="$DEST.backup-$(date +%Y%m%d-%H%M%S)"
  mv "$DEST" "$BACKUP"
  echo "moved the existing $NAME skill to $(basename "$BACKUP")"
fi

if [ "$LINK" -eq 1 ]; then
  ln -s "$SRC" "$DEST"
  echo "linked  $DEST -> $SRC"
else
  cp -R "$SRC" "$DEST"
  echo "copied  $SRC -> $DEST"
fi

# Discovery adapters. A linked install already sees them one level up from the skill,
# so only a copied install needs them copied; either way the npm installs are ours to
# run, because an adapter whose dependencies are missing is indistinguishable from a
# capability the skill does not have.
if [ "$ADAPTERS" -eq 1 ]; then
  ADAPTER_SRC="$(dirname "$SRC")/adapters"
  if [ ! -d "$ADAPTER_SRC" ]; then
    echo "no adapters/ directory next to the skill; skipping --with-adapters" >&2
  else
    if [ "$LINK" -eq 0 ]; then
      rm -rf "$DEST/adapters"
      cp -R "$ADAPTER_SRC" "$DEST/adapters"
      echo "copied  adapters -> $DEST/adapters"
      TARGET_ADAPTERS="$DEST/adapters"
    else
      TARGET_ADAPTERS="$ADAPTER_SRC"
      echo "adapters stay in the repository; the linked skill finds them there"
    fi
    while IFS= read -r pkg; do
      d="$(dirname "$pkg")"
      printf 'npm install in %s ... ' "${d#"$TARGET_ADAPTERS"/}"
      if (cd "$d" && npm install --silent --no-audit --no-fund >/dev/null 2>&1); then
        echo ok
      else
        echo "FAILED (run it yourself: cd \"$d\" && npm install)"
      fi
    done < <(find "$TARGET_ADAPTERS" -name package.json -not -path "*/node_modules/*" 2>/dev/null)
  fi
fi

echo
echo "Checking the install, including the proof that it cannot send mail:"
echo
node "$DEST/scripts/doctor.mjs" --offline || true

cat <<'NEXT'

Next, in Claude Code:

  1. Restart Claude Code so it picks up the skill.
  2. Say: "set up outreach" and answer the questions. Nothing is guessed for you.
  3. Add a mailbox:
       node ~/.claude/skills/outreach-engine/scripts/accounts.mjs \
         add --email you@gmail.com --name "Your Name" --stdin-password
  4. Confirm everything:
       node ~/.claude/skills/outreach-engine/scripts/doctor.mjs
  5. See which discovery adapters you have:
       node ~/.claude/skills/outreach-engine/scripts/scouts.mjs list
     If that lists none, re-run this installer with --with-adapters. Without an
     adapter the skill cannot enumerate a platform, and asking it to "find artists
     on YouTube" will correctly tell you there is no tool for it.

Your configuration and your credentials live in ~/.outreach-engine, outside this
repository, and are never committed. Nothing in this skill can send email: you review
and send every message yourself.
NEXT
