# Privacy Policy

_Last updated: 2026-12-01_

## Overview & Boundary

DiceFrame distinguishes between two separate activities:

1. **Self-hosted DiceFrame software**: Open-source software you run on your own machine or server. The DiceFrame project does not receive telemetry, saves, API keys, or chat logs from your self-hosted instance.
2. **Official website & online Honors service (`diceframe.com`, `/honors`, `/redeem`, `/badge/api/*`)**: Hosted on Cloudflare to display project documentation and operate optional commemorative honors (badge redemption, recovery, community honors wall, and work submissions).

## Self-Hosted Instances

When you deploy DiceFrame on your own server, all data — game saves, character sheets, LLM API keys, and chat logs — stays entirely on your infrastructure. You are solely responsible for the data handling and privacy practices of your own deployment. Connections to third-party LLM providers are made directly from your server under those providers' privacy policies.

## Official Website & Online Honors Service

The website does not use advertising cookies or third-party analytics trackers. When you use the optional Honors features, we process only the data needed to run those features:

### 1. Public Data (only if you opt in and pass review)
- **Public Honors Wall**: Your chosen display name, awarded badges, collector edition numbers, and plaque ID (`DF-xxxx`). Display names are user-chosen handles, not verified real-world identities.
- **Revoked ID List**: Revoked plaque IDs (`holder_id`) are exposed as a minimal ID list (without display names or emails) so offline clients can verify revocation status.

### 2. Private Data (not displayed publicly)
- **Redemption, recovery & moderation records (Cloudflare D1)**: Display name, publicity choice, moderation status (`pending` / `approved` / `rejected` / `private` / `revoked`), redemption/operation records, hashed redemption codes (SHA-256), encrypted self-claim recovery secrets, and SHA-256 hashes of IP addresses and submission URLs used for rate-limiting and anti-duplicate claims. **Note:** IP hashes are weak anti-abuse/deduplication identifiers, not true anonymization.
- **Work submissions (`/honors#submit`)**: The work URL, contact email, badge category, and optional note you submit are forwarded to the maintainers' **private GitHub review repository** (`diceframe/honors-ops`) as a private issue so maintainers can review your work and send a redemption code. Note that closing a GitHub issue does not automatically erase personal data inside it; removal requires explicit manual handling.

### 3. Credential Safety Reminder
- **`DFB1.` badge credentials** and **personal redemption codes** can authorize merging badges onto your plaque or recovering it. **Do not share or screenshot them publicly.**
- Public shared campaign codes cannot prove individual ownership and cannot be used to recover a plaque.

## Third-Party Processors

- **Cloudflare** (hosting, Workers, D1 database, standard HTTP access logs) — see [Cloudflare's privacy policy](https://www.cloudflare.com/privacypolicy/).
- **Cloudflare Turnstile** (bot/abuse verification on redemption, self-claim, and submission forms).
- **GitHub** (private maintainer repository receiving wall-review and work-submission issues) — see [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

## Data Retention

- **Issuance ledger, claim identifiers, anti-duplicate claim hashes, and revocation records**: Retained for as long as the official Honors service operates, to preserve credential verification, recovery, and revocation constraints — preventing plaque ID reuse and duplicate claims. These records cannot be bulk-deleted on a fixed schedule without breaking issued credentials.
- **Short-term operational data (temporary submission records, private review notifications, server logs, and code-issuance artifacts)**: Cleaned up periodically according to the platform's and the operations team's default retention cycles.
- **Controlled backups**: Retained until natural expiration under the standard backup lifecycle.
- **Your choices**: You may request hiding or de-identification of your public attribution at any time through the privacy contact channel described below.

## Privacy Requests (Hide, Correct, or Delete)

Because DiceFrame Honors has no user account system, privacy requests are handled manually by maintainers:

1. Contact the maintainers privately via the contact channels listed on `/contact` (or private security/maintainer email). **Do NOT post your `DFB1.` credential or personal redemption code in public GitHub issues or group chats.**
2. Maintainers verify control of the plaque via a private channel, then hide/de-identify the entry (setting `private` / clearing public display) or process targeted removal while preserving necessary tombstones so plaque IDs and collector edition numbers are never reused.
3. Associated private GitHub review/submission issues and pending outbox rows are updated or removed according to the manual runbook in `workers/honors/README.md`; historical encrypted backups expire naturally.

## Contact & Changes

If you have questions about this policy, reach us via <https://diceframe.com/contact> or <https://github.com/diceframe/diceframe/issues> (without posting private credentials or emails publicly). Changes are committed to this repository and the "Last updated" date is revised accordingly.
