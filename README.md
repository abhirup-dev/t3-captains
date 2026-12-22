# t3-captains

Captains are long-lived T3 Code threads that look after your thread groups and threads.

- **CLI** (`src/`): `t3-captains` creates captains, assigns work to them and spawns threads. Bun, no dependencies, no background process.
- **Sidebar** (`web/`): T3 Code's own sidebar plus a captains panel, a pill in the search row, faces beside what each captain looks after, and two movable lists in the thread details card: what a captain looks after, and who looks after a thread.
- **Skill**: `~/.config/skillshare/skills/t3-captains`.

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

## Test

```bash
bun test && bunx tsc --noEmit
```

`test/seed.ts` fills a throwaway T3 server with threads. It refuses to touch the real one.

## Credits

The pixel faces except the glasses (also the project icon, `icon.svg`), their motion and the dialog layout come from [Captains](https://github.com/SoulSniper-V2/captains) (MIT, see `web/captains/LICENSE`).
