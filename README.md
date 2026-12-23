# t3-captains

Captains are long-lived T3 Code threads that look after your thread groups and threads.

- **CLI** (`src/`): `t3-captains` creates captains, assigns work to them and spawns threads. Bun, no dependencies, no background process.
- **Sidebar** (`web/`): T3 Code's own sidebar plus a captains panel, a pill in the search row, faces beside what each captain looks after, and two movable lists in the thread details card: what a captain looks after, and who looks after a thread.
- **Skills** live in [skills](skills). Track with `skillshare install abhirup-dev/t3-captains --track`, then `skillshare sync`. Install the CLI separately as below. Command discovery depends on the host.

### FirstMate adaptations

[FirstMate](https://github.com/kunchenguid/firstmate) command sources are preserved as inert Markdown in [vendor/firstmate](vendor/firstmate), pinned by REVISION under the included MIT license. Only the T3 adaptations are registered.

- /bearings and /ahoy use `t3-captains bearings [captain] [--since ISO-time]` and T3 thread reads. The snapshot includes local workers only and marks changed rows without hiding old decisions.
- /quiet and /afk use `t3-captains mode normal|quiet|afk`. The captain applies this preference on its next turn. No background service, permission changes or automatic wake.
- /stow replaces a local checkpoint using `t3-captains stow -` with stdin. Mode and checkpoint live under `$XDG_STATE_HOME/t3-captains` (default `~/.local/state/t3-captains`), keyed by environment and captain.
- /lavish-url uses an existing Crit installation. /updatefirstmate reviews upstream changes for a manual port. Neither installs FirstMate.

Everything is stored as tags on the captain's own thread (see `src/model.ts`). Stock T3 Code and the phone app show captains as one pinned group, "Captains", with titles like `CAPTN: genai`.

## Install the CLI

```bash
ln -s ~/Codes/Personal/t3-captains/src/cli.ts ~/.local/bin/t3-captains
```

Thread groups must be on (Settings → Labs). The CLI keeps a 7-day access token in `~/.cache/t3-captains`.

## Build the sidebar

It must be built from the same T3 Code version as the installed app (now 0.1.17). `~/t3code-captains` is that checkout, on branch `abhirup/captains-stock`.

```bash
web/build.sh
```

Then in T3 Code: **View → Use Custom Frontend…** → pick `dist`. T3 remembers it. **View → Restore Bundled Frontend** goes back.

After a T3 Code update: check out the new version's tag in `~/t3code-captains`, install its packages, and run `web/build.sh` again. If `web/t3.patch` no longer applies, the stock sidebar changed there; the edits are small.

## A captain's own thread

The bar on top shows its face, a "Captain" label and one line: the step, goal or request it is on, or its job while it is idle. Renaming there keeps the `CAPTN:` prefix.

## Groups with a captain

A captain of a whole group shows on its heading, not on every thread. The group's rail takes its color, or the first one's if there are several. A theme that draws its own rail can use `--captain-rail` and `--captain-rail-dot`.

A folded group, with or without a captain, also shows the icons of up to three projects in it before its name, most used first. A group with its own icon keeps just that. Point at them for all the names.

## When a captain runs out of work

Settle or snooze the last thread or group a captain looks after, and a pop-up offers to do the same to the captain. A snoozed captain wakes when those threads do. It only asks after your own clicks, not when an agent settles something.

## Right-click a captain

You get T3's own thread menu, with "Edit and assign…" and "Turn back into a thread" on top. A few actions go a little further for captains:

- **Settle / Snooze**: the captain leaves the panel for T3's Settled or Snoozed shelf (in its Captains group), and comes back on Un-settle, Wake, its snooze time or a new message. Settling unpins, as in T3; Un-settle from the sidebar pins it again, a new message does not.
- **Rename…** opens the captain's dialog, and **Regenerate title** puts `CAPTN:` back.
- **Organize**: a captain outside the Captains group also gets an ordinary row in the list.
- **Continue on another machine…**: the captain's tags follow it once that machine's threads are loaded here.

## Test

```bash
bun test && bunx tsc --noEmit
```

`test/seed.ts` fills a throwaway T3 server with threads. It refuses to touch the real one.

## Credits

The pixel faces except the glasses (also the project icon, `icon.svg`), their motion, the dialog layout and the planet behind the conversation (dark mode only) come from [Captains](https://github.com/SoulSniper-V2/captains) (MIT, see `web/captains/LICENSE`).
