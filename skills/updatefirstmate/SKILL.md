---
name: updatefirstmate
description: "Use when the user invokes /updatefirstmate to review the vendored FirstMate sources in t3-captains."
user-invocable: true
---

# /updatefirstmate

Check the pinned vendor/firstmate/REVISION in the t3-captains development checkout against kunchenguid/firstmate main. Review changes to the seven corresponding .agents/skills command files and LICENSE. Report differences and conflicts. On explicit update approval, refresh vendor copies and revision together, adapt skills and CLI, run tests and typecheck, then review the diff. Never overwrite a Skillshare-managed checkout, auto-publish or run FirstMate’s self-updater.
