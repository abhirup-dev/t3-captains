---
name: stow
description: Use /stow to save a local handoff in a T3 captain thread.
user-invocable: true
---

Merge current priorities, dates, owners, evidence and unresolved decisions with `t3-captains bearings`.
Replace the checkpoint via literal stdin to `t3-captains stow -` (8000 characters maximum, no secrets). Read it back with bearings before confirming a reset is safe.
