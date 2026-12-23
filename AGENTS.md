# Project checkpoints

In this repository, “go back to state 1” means restore `refs/tags/state-1`. “Go back to state 2” means restore `refs/tags/state-2`, which includes the approved gate-to-seat walkthrough. “Go back to state 3” means restore `refs/tags/state-3`, the simulated checkout and signup code checkpoint. “Go back to state 4” means restore `refs/tags/state-4`, the Atlas AI and day/night checkpoint before Phase 4. Keep all four annotated tags fixed as development continues on `main`.

“Go back to state 5” means restore `refs/tags/state-5`, the deployed waypoint focus version before the graphical upgrades. Keep this fifth tag fixed too. Its root commit is `c5ab58de6e8d7ff41f110a95484dc941a0458dc2` and its website tree is `35c61e3946098d0f82c243698e1cfbc477dcb8bb`.

The State 4 website has tree ID `ef57b4f6f33a81864909cc88b23a672e3e8c3a4c`.

- Work from the root repository. The website in the State 1 snapshot has tree ID `2fa731c4b6a1d1286837a91128148285d33cc729`. Its original private deployment source commit was `2934852e569476f139da834b54d9c058507b6ef4`.
- The State 2 website has tree ID `4a273598cb8c8bf3021edf32b34de9e040e9811e` and private deployment source commit `8d1ecab52104b1320e3ed6109ce4ae38a4c7e3fd`. Verify the walking routes with `node_modules/.bin/jiti tests/walk.ts` from `website/` for versions containing this feature.
- Before a requested rollback, save subsequent work, including uncommitted changes and new project files, on a separate recovery branch or in a local backup. Preserve local secrets, databases and reference materials.
- Restore the tracked project tree from the tag, verify the tree ID against the tag, and record the rollback as a new commit on the working branch. Preserve subsequent history and avoid force pushes.
- On the original Mac, `website/` also has a separate Git checkout used for private deployments. Keep its Git metadata intact. GitHub tracks the actual website files. When saving future checkpoints, compare the root commit's `website` tree with the website checkout's tree so new files are included.
- Verify the section and seat tests and production build. For a rollback of the running site, publish the restored source to the same private site with the existing access policy. Check compatibility with the current database and preserve existing bookings.

“Go back to state 6” means restore the fixed local annotated tag `refs/tags/state-6` before the cinematic matchday changes. Its website tree is `36a40f606547e428e3faf130bcca394de80b345e`. Preserve the reference recording locally.

“Go back to state 7” means restore the fixed local annotated tag `refs/tags/state-7` at `34295da0f9f7a1293650915ec2a1ad6cdf3ebfe3` (VIP lounge before the realism pass). Its website tree is `235df20edf42279f25d33aa4da884cda8ba047b3`. Read REALISM_HANDOFF.md and the latest PROGRESS.md entries before resuming the realism pass.

“Go back to state 8” means restore the fixed annotated tag `refs/tags/state-8` for the six-venue realism release, before any Unreal Engine work. Its website tree is `844eb7d6ac733682b43fe50b7758bbc1e9c8d429`. Follow the same recovery and verification rules above.
