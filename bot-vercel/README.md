# PL IPTV Channel Bot

A GitHub App webhook that creates a data-only pull request for a channel suggested through the **Add a channel** issue form. No automatic merging, deletion, or issue closure. Broken-stream and EPG reports have separate forms for manual review.

## Setup

1. Deploy this directory as its own Vercel project (root directory: `bot-vercel`). The webhook is `/api/webhook`.
2. Create a GitHub App with a webhook URL for that deployment, enable Issues events, and give it **Contents: read/write**, **Pull requests: read/write** and **Issues: read-only**. Install it only on `sudormfyourmom/pl-iptv`.
3. Configure the following Production environment variables directly in Vercel: `GITHUB_APP_ID`, `GITHUB_PRIVATE_KEY` (PEM), `GITHUB_WEBHOOK_SECRET`. Never commit credentials. Redeploy.
4. GET `/api/webhook` should return `configured: true`. Test with a valid authorized channel issue; the bot opens a pull request, not a merge.

The bot validates issue fields, rejects missing authorization, credential-like URL parameters, malformed fields, duplicate playlist ID, name, stream URL, or EPG ID. The submitted URL is treated as untrusted data and never fetched. Each EPG source ID has a deterministic proposal branch; existing open proposals are checked for duplicates too. Simultaneous submissions with different EPG IDs still require maintainer review before merge. The maintainer must manually verify playback rights, source trust, logo and EPG availability before merging.

The playlist receives the channel name, ID, logo and group. The EPG mapping receives the exact source XMLTV channel ID and optional Teleman slug for artwork. A channel missing from the source guide still appears in the XMLTV channel list, but has no programme data until its source becomes available. Programme artwork falls back to the channel logo.

Run `npm test` locally for validation and mock webhook end-to-end tests, without a network or secrets.
