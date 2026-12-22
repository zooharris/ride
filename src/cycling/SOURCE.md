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

Also copied, as single functions inside Cockpit's own files (checked by the same script): `nameOf` from `src/data/folderRides.ts`, in `src/folderRides.ts`; and the iPhone side's `AntogoFolder` class, at the foot of `ios/App/App/SceneDelegate.swift`.
