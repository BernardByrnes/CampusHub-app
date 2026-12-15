# AUTH-01 controlled PostgreSQL fixture

The AUTH integration test is opt-in and uses only CAMPUSHUB_AUTH_TEST_DATABASE_URL.
It does not load .env.local, fall back to DATABASE_URL, run migrations, or seed
application accounts.

Before using it, provision a separate disposable PostgreSQL database whose name
ends in auth_test or auth-test, and apply the approved CampusHub schema through
migration 0023 (engineering MFA candidate) to that database. Do not point the variable at a development,
staging, or production database. The test rejects production mode and targets
whose database name does not match the isolated Auth fixture pattern.

Run from PowerShell with the isolated connection string supplied by the test
environment owner:

- Set $env:CAMPUSHUB_AUTH_TEST_INTEGRATION to 1.
- Set $env:CAMPUSHUB_AUTH_TEST_DATABASE_URL to
  postgresql://USER:PASSWORD@HOST:5432/campushub_auth_test.
- Run npm run test:auth:integration.

The test replaces DATABASE_URL in its own process with the dedicated target
before dynamically importing the app database client. It creates a random
example.invalid account, one active Tenant, and one verified Membership. It
signs in through the app’s allowlisted route, resolves the selected Tenant,
revokes the database-backed session, and removes only its generated fixture
rows. No current test database target was available during AUTH-01, so this
integration test was added but not run.


## Engineering MFA candidate
The additional controlled test enrolls a synthetic account through the internal Better Auth handler, verifies the factor, and checks the persisted session proof for the subsequent login through the allowlisted TOTP endpoint. Older password-only sessions remain unmarked; enrollment rotation is not an MFA login. Invalid codes, challenge replay, a trusted-device bypass request, and sign-out are checked. The public enrollment, disable, and backup-code routes remain closed. This candidate does not authorize Publisher actions or production Auth: audited enrollment/recovery, factor reset and revocation semantics, and independent security review remain required. Run this migration only on the explicitly isolated auth test database until reviewed.
