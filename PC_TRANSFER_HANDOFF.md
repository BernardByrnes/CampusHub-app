# CampusHub Windows PC transfer handoff

## Checkpoint and scope

- Transfer branch `codex/pc-transfer-2026-12-14` in the CampusHub Next.js application repository. The commit containing this handoff identifies the exact candidate to resume.
- This checkpoint comes from the isolated `CampusHub-App-Work` checkout. It starts from `12f3ab7` (`Snapshot verified CampusHub Student candidate for local work`), on top of upstream `d1f07f7`. It includes the accumulated Student implementation and regression tests reviewed in the local Sol/Luna workflow.
- The local coordinator recorded 136 approvals in its history. The last approved task restored keyboard focus to the RSVP retry button after a transport failure replaces the form. The supervisor then reached `no_work`. The queue was empty and there was no active implementation, pending review, or blocked turn to replay. A new coordinator should start with a fresh approved objective.
- The static prototype belongs to a separate `CampusHub` repository. The original `CampusHub-app` checkout has its own working changes and requires a comparison if any of those changes are needed. Use this checkpoint branch as the starting point for the reviewed app candidate.

## Set up on the new PC

1. Sign in to GitHub with an account that can access the transfer repository. Use the repository URL supplied with the handoff. From a new parent directory, run the following in PowerShell.

   ```powershell
   git clone --branch codex/pc-transfer-2026-12-14 https://github.com/BernardByrnes/CampusHub-app.git CampusHub-App-Work
   Set-Location CampusHub-App-Work
   git status --short --branch
   git log -1 --oneline
   ```

   A fresh checkout should have no local changes. Compare the commit to the one supplied with the handoff.

2. Install Git and Node.js 24. The source PC used Node `24.12.0` and npm `11.6.2`. Install locked dependencies and run the local checks.

   ```powershell
   npm.cmd ci
   npm.cmd run test:unit
   npm.cmd run typecheck
   npm.cmd run lint
   ```

3. For database-backed journeys, provision a fresh local PostgreSQL database with synthetic data. Copy `.env.example` to `.env.local` and fill it with values for that local environment. Follow the environment schema and the controlled authentication fixture documentation for local sign-in setup. Keep the database URL, authentication secret, audit keys, and any real records on the local machine. Apply migrations with `npm.cmd run db:migrate` only after confirming the connection targets the local test database. See [the app README](README.md) and [the controlled auth fixture](docs/security/auth-01-controlled-test-fixture.md).

4. Start the app with `npm.cmd run dev` and verify `/api/health`. Test sign-in, university selection, Campus Home and Publication detail, Events and RSVP, and Sports Fixtures and Results with the controlled fixture. Record the exact commit, browser, viewport, observed results, and any failures. PostgreSQL integration is opt-in. Follow the documented `CAMPUSHUB_DB_INTEGRATION` setting and CI workflow before running it. See [the CI workflow](.github/workflows/campushub-ci.yml).

## Resume engineering

1. Begin with the [repo instructions](AGENTS.md), the checked-in product and governance material, and the status below. Read the installed Next.js documentation before changing App Router behavior.
2. Start with the tenant-surface inventory failure in `tests/tenant-isolation-meta.test.ts`. A focused rerun reported 18 diagnostics. Review the missing Publication `layout.tsx` and `not-found.tsx` surface declarations, the affected `generateMetadata` operations in Campus Home, Event detail and Publication detail, and the analyzer's unresolved module-load and metadata title expressions. Keep existing tenant guard coverage and require independent review of the fix. After the inventory passes, verify normal CI for the exact candidate commit before merge or Pilot signoff. Browser/device and manual screen-reader coverage remain open.
3. Obtain the outstanding decisions before implementing Events pagination. The current Events list requests at most 50 items. Campus Home section ordering and caps and broader Sports scope also require the relevant decisions. Keep authority, tenant isolation, publication access, and existing lifecycle rules intact. See [Events governance](docs/governance/fg05-events-lifecycle-gate.md) and [Sports Results governance](docs/governance/fg13-sports-results-gate.md).
4. Give Luna one approved change at a time. Sol writes a numbered Markdown guide with exact paths, test cases, expected results, and the report format. Luna opens that guide before editing and returns the incremental diff and actual evidence. Sol reviews the same candidate and sends either corrections or approval.

## Optional coordinator setup

The app can be resumed directly from this branch. To reuse the Windows coordinator, copy `coordinator.py`, `codex_rpc.py`, `config.json`, `test_coordinator.py`, and `app-mailbox/FOLLOW_UP.md` from the old PC's `CodexLocalCoordinator` directory through a trusted transfer. Keep the coordinator and mailbox outside the app checkout. Install Python 3.11+ and sign in to Codex independently on the new PC. Configure the installed `codex.exe` path for that PC, initialize a fresh mailbox, and verify the configured models before submitting the next approved objective. Retain the follow-on scope file outside the app repository. Start `start --watch --follow-up <scope-file>` after submission. The old mailbox, session IDs, account credentials, database files, and generated test caches are machine-local and do not need to move.

```powershell
python -B -m unittest -q test_coordinator
python -B coordinator.py --mailbox app-mailbox init --project 'C:\path\to\CampusHub-App-Work' --config config.json
python -B coordinator.py --mailbox app-mailbox models
# After a new objective is approved and saved locally:
python -B coordinator.py --mailbox app-mailbox submit --file 'C:\path\to\objective.md'
python -B coordinator.py --mailbox app-mailbox start --watch --follow-up 'C:\path\to\FOLLOW_UP.md'
```

## Local transfer checks

TypeScript and the scoped Git whitespace check passed. The focused tenant-surface inventory test failed as described above. The full local Vitest run also reported failures in `src/server/auth/auth.behavior.test.ts` for the shared sign-in limit and persisted session behavior. Rerun that suite on the destination with normal CI settings and inspect its diagnostics before changing auth code. This branch is a transfer checkpoint with open verification failures. Apply the regular CI, PostgreSQL, browser and Pilot gates before release. Application secrets, databases, dependency directories, Codex logs, and mailbox state are outside the transfer branch.
