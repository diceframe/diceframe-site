# Privacy Policy

_Last updated: 2026-12-01_

## Overview & Boundary

DiceFrame distinguishes between two separate activities:

1. **Self-hosted DiceFrame software**: Open-source software you run on your own machine or server. The DiceFrame project does not receive telemetry, saves, API keys, or chat logs from your self-hosted instance.
2. **Official website & online Honors service (`diceframe.com`, `/honors`, `/redeem`)**: Operates project documentation and optional commemorative honors (badge redemption, recovery, community honors wall, and work submissions).

## Self-Hosted Instances

When you deploy DiceFrame on your own server, all data — game saves, character sheets, LLM API keys, and chat logs — stays entirely on your infrastructure. You are solely responsible for the data handling and privacy practices of your own deployment. Connections to third-party LLM providers are made directly from your server under those providers' privacy policies.

## Official Website & Online Honors Service

The website does not use advertising cookies or third-party analytics trackers. When you voluntarily use the optional Honors features, we process only the minimum information needed:

### 1. Public Information (only if you opt in and pass review)
- **Public Honors Wall**: Your chosen display name, awarded badges, collector edition numbers, and plaque ID (`DF-xxxx`). Display names are user-chosen handles, not verified real-world identities.
- **Revocation Status**: If a plaque is revoked, only the minimal revocation record needed for verification is kept, without publishing display names or emails.

### 2. Non-Public Information (not displayed publicly)
- **Redemption, recovery & review records**: Redemption and recovery history, basic anti-abuse and duplicate-claim verification records, and display-name review status, used solely to operate the Honors service.
- **Work submissions (`/honors#submit`)**: The work link, contact email, badge category, and optional note you submit are handled privately by maintainers solely to review your submission and deliver a redemption code. They are never published or used for marketing.

### 3. Credential Safety Reminder
- **`DFB1.` badge credentials** and **personal redemption codes** can authorize merging badges onto your plaque or recovering it. **Do not share or screenshot them publicly.**
- Public shared campaign codes cannot prove individual ownership and cannot be used to recover a plaque.

## Third-Party Infrastructure

- **Cloudflare** (website hosting, network delivery, and Turnstile bot verification) — see [Cloudflare's privacy policy](https://www.cloudflare.com/privacypolicy/).
- **GitHub** (documentation hosting and maintainer collaboration) — see [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

## Data Retention

- **Issuance, plaque ownership, anti-duplicate claim, and revocation records**: Retained for as long as the official Honors service operates, to preserve credential verification, recovery, and revocation validity and prevent plaque ID reuse. While issued credentials remain valid, these records are not bulk-cleared on a fixed schedule.
- **Work submissions, review records, and standard operational logs**: Cleaned up periodically according to routine service retention cycles.
- **Backups**: Automatically expire under standard backup retention cycles.
- **Your choices**: You may request hiding or de-identification of your public display name at any time through the contact channels described below.

## Privacy Requests (Hide, Correct, or Delete)

Because DiceFrame Honors has no user account system, privacy requests are handled manually by maintainers:

1. Contact the maintainers privately via the contact channels listed on `/contact`. **Do NOT post your `DFB1.` credential or personal redemption code in public pages or group chats.**
2. After verifying control of the plaque privately, maintainers can hide, correct, or de-identify the record (keeping only minimal markers needed to prevent plaque ID and edition reuse) and clean up associated submission and review records; historical backups expire naturally.

## Contact & Changes

If you have questions about this policy, reach us via <https://diceframe.com/contact> or <https://github.com/diceframe/diceframe/issues> (without posting private credentials or emails publicly). Changes are committed to this repository and the "Last updated" date is revised accordingly.
