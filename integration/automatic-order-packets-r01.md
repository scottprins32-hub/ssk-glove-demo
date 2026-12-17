# SSK order production package

Pim processes orders from the CCV merchant confirmation email (confirmed 6 November 2026). Internal-note links are a fallback, not the main delivery.

`ssk-production-v1` checks transferred snapshots against the authoritative CCV order and exact stored specification/prices. Only completed, non-cancelled orders enter production delivery. It groups up to six custom designs and their actual quantities; ordinary shop items, buyer contact details and retail prices are excluded. Payment and production release remain with SSK Europe.

Each package contains an English specification, four stored view images per design, a PDF and a ZIP preserving original image bytes. A missing/representative view is identified. Unsupported PDF font glyphs are shown explicitly as Unicode codepoints; literal personalization remains in the email and UTF-8 JSON/TXT. Large attachments are grouped into numbered messages under the same order. For an exceptionally large image PDF, the mail carries a specification PDF and original image ZIPs; the full image PDF remains in private administrator storage.

A private `production_delivery` field stores optimistic claims, preparation state and per-message receipts. Unknown delivery outcomes are quarantined for manual provider reconciliation, never automatically resent. Safe rejection can retry only unaccepted parts using the exact saved packet. The native Base44 workflow `SSK-orderpakketten` is configured for every five minutes. Its manual execution completed successfully; it is paused until the sender is connected, to avoid repeated paid polling while email cannot be sent. Legacy function automations were refused by the current platform and are not used. `factory.html` is an admin-only status/download fallback (its unauthenticated gate was opened; authenticated browser access remains unverified); its API uses private-file storage and signed media URLs.

## Sender connection

No mail service is connected as of implementation. Sending is OFF by default; placing orders is independent and remains enabled. Recipient is fixed to **info@sskeurope.com**; no automatic message goes to Japan or the customer. CCV's notification API cannot accept these dynamic attachments.

Configure secrets securely in Base44, never in source/client code:

- SMTP: `SSK_PRODUCTION_MAIL_PROVIDER=smtp`, `SSK_PRODUCTION_FROM`, `SSK_SMTP_HOST`, `SSK_SMTP_PORT` (465 TLS or 587 STARTTLS), `SSK_SMTP_USER`, `SSK_SMTP_PASSWORD`.
- Or verified Resend sender: provider `resend`, `SSK_PRODUCTION_FROM`, `SSK_RESEND_API_KEY`.
- Only after the connection is configured and verified: `SSK_PRODUCTION_MAIL_ENABLED=true`.

Hosted preparation and retrieval for existing completed order 28803 were verified; all four ZIP originals match stored preview SHA256/bytes. An initial live send and mailbox receipt/attachment check are still required. A successful provider response means accepted by the provider, not confirmed inbox delivery. CCV payment notifications and payment configuration are untouched.

## Checks

Node 24: `node scripts/build-order-packet.mjs` and `node --test scripts/test_*.mjs`.
Package checks: `PYTHONPATH=scripts python3 -m unittest scripts.test_base44_package scripts.test_version_site scripts.test_static_site`.
Install generator dependencies via `npm ci --prefix commerce/production --ignore-scripts`. Build output lives in `base44/functions/ssk-production-v1/lib`; no generator dependency is added to the customer frontend.

Independent review found and then verified fixes for six-design mail limits and valid Unicode blocking PDF generation. Source/fixture approval does not establish real mail delivery. No new financial order or payment was created during this work.

## Native Base44 mail (13 November 2026)

Base44 now supports PDF/image attachments. The native provider is implemented as `SSK_PRODUCTION_MAIL_PROVIDER=base44` with the same fixed recipient, private claims, stored packets and per-part receipts. No SMTP credential is required once SSK is eligible to receive native mail.

Each design is sent as a numbered message containing one production PDF and its four unchanged original views (at most five attachments; below 5 MB each / 10 MB total). Full source-image PDF pages are preferred; a compact overview is used only if required by the native limit. Full per-view qualifications remain in both email and a PDF appendix. HTML is escaped. ZIP remains an administrator download and is not mailed because native SendEmail rejects archives.

Two initial issues found by independent review were corrected: ambiguous acknowledgements are quarantined rather than marked sent; representative-size/personalization notes are retained. A third PNG stress case was corrected by decoding PNG thumbnail pixels with the existing PDF decoder, retaining all original PNG bytes. Source and bundle pass the accepted-1000px-PNG regression.

Live native preparation for existing order 28803 succeeded. Sending was refused with HTTP 422: the recipient is not a registered app user and this app has no verified custom domain. The legitimate role-user provision alone does not satisfy this provider requirement. No user verification state was fabricated and no provider restriction was bypassed. Native sending is OFF and the workflow remains inactive while the one-time mailbox activation is pending. No successful send or inbox receipt has been established.

Activate the registered SSK recipient through the proper invitation/sign-in process, or configure a verified custom domain/SMTP sender. Only after an accepted live send, enable the sender flag and the workflow. Do not confuse app-user provisioning with successful recipient activation.

## 17 December 2026 — proposed hardening (not deployed)

Read-only investigation of [run 49924401647](https://github.com/scottprins32-hub/ssk-glove-demo/actions/runs/49924401647):
the HTTP request succeeded; the final jq assertion failed because the worker returned
`{failed:1,awaiting_checkout:2}` while both mail flags were true. The old response/log
did not include a phase or error category. A read-only query of Base44 production
function logs for 22:45–22:48 UTC on 16 December located one error at 22:46:44.203 UTC:
`phase=verify_order`, `name=Error`. The failure was during CCV order verification,
before packet building or mail delivery. No verification check or upstream status was
logged; the precise cause (e.g. transient CCV failure vs other verification error) and
specific failing row remain unconfirmed. The later [run 50020132874](https://github.com/scottprins32-hub/ssk-glove-demo/actions/runs/50020132874)
at 10:24 CET returned `{awaiting_checkout:3}` with both flags true. This is not a
mail delivery confirmation; native configuration readiness is not an inbox check.

- Scheduled results now include up to three structured, allowlisted diagnostics:
  status, phase, error code, known CCV verification check, numeric HTTP status,
  failure count and next attempt time (when applicable). No order IDs, private
  URLs, provider response text or raw stack frames go into Actions logs.
- Safe pre-send failures and explicit non-delivery use persistent backoff of
  5, 15, 60 and 180 minutes (five attempts total). `retry_exhausted` is visible in
  the admin list and fails the current workflow; it is excluded from further
  automated processing. A later successful checkout check resets cart retry
  history. Awaiting checkout remains a normal 15-minute deferral.
- Compare-and-swap checks the revision, claim and state; stale claims are revoked.
  The exact packet/signature, manifest and message index receipts are persisted
  before/through transmission. A changed packet cannot silently reuse a stale
  file pointer. After any potentially accepted send or lost receipt, stop and
  reconcile — never resend on a timeout or unknown provider response. Existing
  signatures/idempotency keys are unchanged. Existing saved packets without a
  hash must match the authoritative manifest and are hashed before transmission.
- The scheduler POST itself is never retried. A red Actions run is an alert,
  not permission to resend the job. Inspect the private admin state first.
  For `uncertain`, require provider/recipient evidence for **each** affected part
  before any manual reconciliation. For `retry_exhausted`, investigate the reason
  and confirm any partial receipts before an authorized, separately reviewed
  reset. Never delete existing delivery records, claims or receipts to force mail.

Offline checks: `node --test scripts/test_production_packets.mjs` (injects only
fictional CCV/storage/SMTP/native/Resend dependencies and blocks default fetch).
All 40 tests passed; the suite checks the committed deploy copies against their canonical sources.
The workflow shell also passed six offline mock-curl cases: awaiting checkout, failure,
uncertain, exhausted, sent, and a request timeout without replay.
Before deployment, verify the Base44 SDK's atomic nested-filter updateMany
semantics on an isolated staging entity (including claim collisions and missing
fields), then verify the exact storage/packet hash round trip in staging with
outbound mail disabled. A shared production app or live CCV orders must not be
used for this validation. Do not deploy merely because the fixture suite is green.
