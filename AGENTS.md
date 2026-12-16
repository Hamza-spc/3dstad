# Project checkpoints

In this repository, “go back to state 1” means restore the project at the annotated tag `refs/tags/state-1`. Keep this tag fixed as development continues on `main`.

- Work from the root repository. The website in the State 1 snapshot has tree ID `2fa731c4b6a1d1286837a91128148285d33cc729`. Its original private deployment source commit was `2934852e569476f139da834b54d9c058507b6ef4`.
- Before a requested rollback, save subsequent work, including uncommitted changes and new project files, on a separate recovery branch or in a local backup. Preserve local secrets, databases and reference materials.
- Restore the tracked project tree from the tag, verify the tree ID against the tag, and record the rollback as a new commit on the working branch. Preserve subsequent history and avoid force pushes.
- On the original Mac, `website/` also has a separate Git checkout used for private deployments. Keep its Git metadata intact. GitHub tracks the actual website files. When saving future checkpoints, compare the root commit's `website` tree with the website checkout's tree so new files are included.
- Verify the section and seat tests and production build. For a rollback of the running site, publish the restored source to the same private site with the existing access policy. Check compatibility with the current database and preserve existing bookings.
