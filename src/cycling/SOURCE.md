# Code shared with Antogo Cycling

Everything in this folder is copied, unchanged, from Antogo Cycling (the `main` line of this repository), so that a zone,
a workout step and a folder mean the same in both apps. Do not edit these files here: change them in Cycling and copy again.

Copied from commit `2374bd3e385f755459f1a84e8a38961a6ba1d231` (release of 3 December 2026, build 418; first copied at build 414; checked unchanged against build 424, commit `a9a6fe6`). Each file sits at the same path it has under Cycling's `src/`.

`scripts/drift.mjs` lists any file here that no longer matches Cycling's.

Files:
- `data/folder/store.ts`
- `engine/profileMerge.ts`
- `engine/ridePower.ts` and `engine/ridePower.test.ts` (21 Dec 2026, Build 1: copied from Cycling's local line `build1`, not yet on `main`; until it is, run the check as `CYCLING_REF=build1 node scripts/drift.mjs`)
- `engine/types.ts`
- `engine/metrics.ts` (22 Dec 2026, Build 1, Stage 4: which figures lead, and Antogo's fixed numbers)
- `export/ownFields.ts` (the same: Antogo's added fields in a ride file)
- `engine/workout.ts`
- `engine/zones.ts`
- `library/autoCues.ts`
- `library/batch1.ts`
- `library/batch2.ts`
- `library/cueKinds.ts`
- `library/guide.ts`
- `library/indoor.ts`
- `library/names.ts`
- `library/outdoor.ts`
- `library/rework.ts`
- `library/tags.ts`
- `library/trains.ts`
- `library/workouts.ts`
- `player/timeline.ts`

On 22 Dec 2026 every file here was copied again from Antogo's local line `build1`, except `player/timeline.ts`. Antogo's now also lays out the STC test, which is ridden only on a trainer in Antogo, and needs four more of its files for it (`player/stcTest.ts`, `player/tests.ts`, `player/types.ts`, `engine/stc.ts`) and what those need. For every workout Cockpit can ride, the two give the same steps.

On 23 Dec 2026 `engine/profileMerge.ts` and `engine/types.ts` were copied again from `b1-antogo` (commit `f604813`): no threshold or zone table is ever lost because a copy lacks it. Check them with `CYCLING_REF=b1-antogo node scripts/drift.mjs`.

Later on 23 Dec 2026 the same two files were copied again from `b1-antogo`, before the change was committed there (it follows commit `d7f270a`): a number kept over a later copy also keeps when it was really set, so it never wins over one set after it on a third device. Until that change is committed, `scripts/drift.mjs` lists these two files; compared directly, they are the same.

Later still on 23 Dec 2026, before the change was committed in `b1-antogo` (it follows commit `aca7d86`), these were copied again: `engine/ridePower.ts` and its test (Effective Power's delay starts at the average of the first 30 seconds ridden, and Cockpit's "Step so far" now takes that rule from here instead of keeping its own), `engine/zones.ts` (one rule for a value at a zone boundary: `zoneAt`, `zoneEdges`), `engine/types.ts` and `engine/workout.ts` (a comment). `player/timeline.ts` has the same one-line change as Antogo's (`hrZoneOf`), and still differs from it for the STC test alone. Until the change is committed, `scripts/drift.mjs` lists the first five; compared directly, they are the same.

On 24 Dec 2026 these were copied again from `b1-antogo` (commit `80b7588`): `engine/profileMerge.ts`, `engine/types.ts`, `engine/workout.ts`, `engine/zones.ts`, `library/tags.ts` and `library/workouts.ts`. Two are new here, for the rule that a number the rider does not know is never made up: `engine/known.ts`, and `engine/units.ts`, which it needs. `player/timeline.ts` took everything new in Antogo's (the Ramp Test with no FTP) and still differs for the STC test alone.

Antogo's word check, `tools/words.cjs`, is copied to Cockpit's `scripts/words.cjs` and checked by the same script.

Also copied, as single functions inside Cockpit's own files (checked by the same script): `nameOf` from `src/data/folderRides.ts`, in `src/folderRides.ts`; and the iPhone side's `AntogoFolder` class, at the foot of `ios/App/App/SceneDelegate.swift`.
