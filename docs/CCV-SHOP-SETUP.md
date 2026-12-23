# SSK Europe: configurator → CCV Shop

> Since 22 December 2026 `ssk-commerce-v17` is the only order function. v14, v15 and v16 are removed from Base44 and from this repository; mentions of them below are history. v17 still reads the `CCV_LIVE_ORDERING_V15_ENABLED` and `CCV_ACCEPTANCE_V15_TESTS_ENABLED` settings: do not delete those.
>
> Live ordering was approved and activated on 4 November 2026. The current execution pin is `ssk-commerce-v15` / `ccv-r03-01`; see [current activation and rollback instructions](CCV-LIVE-2026-11-04.md). The v14 approval-pending details below describe the earlier setup, not the current activation state.

## Verified shop entry and return page

- Product: https://sskeurope.ccvshop.nl/SSK-Custom-Glove
- Product ID: `896372573`; displayed custom price €374.95.
- Configurator: https://ssk-glove-configurator-da8db964.base44.app/
- Admin: configurator URL + `merchant.html`, restricted to Base44 role `admin`.
- Current product description points to a Google Form. Its replacement snippet is below. Do not remove the form until the real checkout acceptance checks pass.

```html
<p>Stel jouw SSK Custom Glove samen met onze configurator. Kies je maat, web, kleuren en personalisatie. Je controleert je ontwerp voordat je in onze webshop afrekent.</p>
<p><a href="https://ssk-glove-configurator-da8db964.base44.app/">Ontwerp jouw SSK-handschoen</a></p>
<p>Custom handschoen: €374,95. Een vlag kost €5 extra. Crocodile pattern heeft geen meerprijs. De verzendkosten zie je bij het afrekenen.</p>
```

## Remaining merchant configuration

Create a CCV API key for the **SSK Europe shop** with permissions:

- GET `/api/rest/v1/products/896372573/`
- POST `/api/rest/v1/orders/`
- GET `/api/rest/v1/orders/:id/`
- GET `/api/rest/v1/orders/:id/orderrows/` (verify the product, price and complete specification separately from shipping)

Store only on the dedicated Base44 backend as secrets `CCV_SHOP_API_KEY` (public API key) and `CCV_SHOP_API_SECRET` (HMAC secret). Never put them in HTML, JavaScript, GitHub, a shared design link, or a chat message. Use the Base44 project's Secrets settings. No customer data is requested until CCV checkout.

The app/function ID is `6acecad7d76f2c87da8db964`; function name `ssk-commerce-v14`. Entity RLS permits only admins; the function exposes separate random read/checkout capabilities, storing only their hashes. A shared read link cannot reopen another buyer's cart. Owning checkout capability is kept in sessionStorage, so a different browser creates its own fixed copy. Do not use the visible SSK reference code as authorization.

## Several gloves in one order

A customer can park a saved glove on the review step ("Bewaren en nog een handschoen bouwen") and build the next; the order page then lists every glove. Each glove stays its own snapshot with its own design code, view capability and checkout capability. The order page fragment lists them comma separated (`#id.token,id.token`), and `checkout` takes `items: [{id, token}, …]` (one glove still sends `id`/`token`, so the deployed function keeps working for single orders until it is redeployed). The service claims every snapshot, creates **one** CCV order with **one orderrow per glove**, each row's memo carrying that glove's reference, `Glove n of N in this order`, `Snapshot: <id>`, its merchant link and its full specification, so Pim gets every glove in the usual format and can forward each one to SSK Japan separately. The reservation number names the first glove's snapshot; every snapshot records the `bundle` (the ordered ids) and the shared `ccv_order_id`. Row verification requires exactly one row per glove, matched on its snapshot id, price and specification lines. If any glove cannot be claimed, the ones already claimed are released and the request reports `checkout_processing`; an interrupted POST marks all of them `uncertain` together. At most six gloves per order.

## The flag as a product of its own

CCV can put an order row back to the price of its own product during checkout. Order 28990 (17 December 2026) lost its €5 flag that way: the basket was made and checked at €379.95 and completed at €374.95. To prevent it, the flag becomes a separate row with its own product:

1. In CCV, create a product for exactly **€5.00 including VAT**, no discount, no weight, the same package and VAT as the glove, and keep it out of the shop's categories.
2. Set the Base44 secret `CCV_FLAG_PRODUCT_ID` to its product ID. Both `ssk-commerce-v17` and `ssk-production-v1` read it.
3. Make one unpaid basket with a flag and check that it shows €374.95 + €5.00.

Without the setting nothing changes: the surcharge stays in the glove row, and an order that loses it is still refused by the mail worker. A flag product with another price blocks checkout for gloves with a flag. Baskets made before the setting stay valid.

## Customer remarks

What a customer types under "Opmerkingen" in the CCV checkout (`customer.billingaddress.comment`, `customer.deliveryaddress.comment`) is printed at the top of the production mail, in its subject and on the PDF overview. The mail goes to SSK Europe, which checks it before forwarding to SSK Japan. The remark is never applied to the specification. Below it the mail says per glove whether the customizer offers what is asked (size, web, throwing hand, finger protection, flag, text length, and a colour when one part and one colour are named). `commerce/production/remark-check.js` reads these rules from the customizer's own catalogue. What it does not recognise with certainty is marked "zelf controleren".

## Separate approval and test switches

Credentials establish a connection only. `CCV_LIVE_ORDERING_V14_ENABLED` defaults to off; only the exact server value `true` permits public checkout. Keep it `false` until Pim approves the ordering flow. Public request fields cannot override it, and pausing also blocks requests to resume ready snapshots through the configurator API. CCV bearer URLs already issued remain a separate capability and must be invalidated/cancelled in CCV if they also need to stop. Saving, sharing and downloads remain available.

`CCV_ACCEPTANCE_V14_TESTS_ENABLED` is a separate temporary server switch, off by default. With this switch enabled, only an authenticated Base44 administrator can call `admin-test-checkout`, and must also provide the snapshot's checkout capability, `confirmed: true`, and `purpose: "acceptance-test"`. Test baskets use the real quote and specification but are created unpaid and incomplete with an explicit **ACCEPTANCE TEST — DO NOT FULFIL** memo. Never complete or pay them without separate authorization. Disable this switch immediately after the bounded test. Keep the legacy unversioned switches `CCV_LIVE_ORDERING_ENABLED` and `CCV_ACCEPTANCE_TESTS_ENABLED` false permanently; they must not activate retired handlers. Public checkout remains blocked throughout.

Legacy functions used different credential names. **Never install `CCV_API_KEY` or `CCV_API_SECRET`**: a retired endpoint was observed serving cached old code after deletion. The isolated `CCV_SHOP_*` names prevent that code from acquiring CCV credentials. Verify secret names, active function/revision and the public checkout rejection after every deployment; a successful CLI deployment/deletion alone is insufficient.

## Acceptance after keys are installed

1. Sign in to `merchant.html` as admin; use **Winkelaansluiting controleren**. Verify product ID and price. A mismatched price must block creating a cart.
2. With Pim, run one agreed unpaid checkout test: normal €374.95, then flag €379.95. Confirm CCV order row, VAT, shipping, customer details, and full specification including exact personalization. Browser code must never mark paid/completed. Choose an explicitly agreed payment test before paying.
3. Double-click/retry and reload: only one unfinished order for the fixed snapshot. Test a deliberate interrupted API response; admin must reconcile the existing CCV order ID, never blindly create a new order.
4. Verify the order memo opens the matching admin snapshot and four preview notes. Personalization specification governs; not all personalization is drawn. Some non-native thumb views remain intentionally unavailable. Proofs are representative, not manufacturing patterns.
5. Confirm checkout/basket URLs are on `https://sskeurope.ccvshop.nl`. The product page remains the explicit return link. Payment return routing is controlled by CCV and has not been changed by this integration.
6. Only after the above, replace the Google Form link on the product page with the snippet. Keep the old form URL in shop-admin history for rollback.

## Build, tests and deployment

Run from the repository root:

```sh
node scripts/build_commerce_catalog.mjs
node scripts/build-commerce-function.mjs
node scripts/build-commerce-admin.mjs
node --test scripts/test_commerce.mjs
node scripts/build_commerce_catalog.mjs --check
node scripts/build-commerce-function.mjs --check
PYTHONPATH=scripts python3 -m unittest scripts.test_base44_package scripts.test_version_site
python3 scripts/build-base44.py
node scripts/serve-commerce-preview.mjs
```

Preview: http://127.0.0.1:8892/ . It is visibly test-labelled, proxies only config/create/copy/read/status to the deployed function, and blocks checkout and admin calls. Synthetic designs are saved on Base44; it is not an offline simulator.

Deploy only the named `ssk-commerce-v14` function from the linked dedicated Base44 project. Its generated `lib/` contains canonical dependencies because the platform rejects imports outside the function directory. Never use full entity push or `--force` on an existing app. New private schemas were installed individually. Global rate singleton ID `6ad0d87a4f12d75db8726165` must exist: admission fails closed if missing. It bounds saved snapshots at 100/hour across the app, not per visitor. This is a resource bound, not DDoS protection.

Order links expire after 30 days. Expiry blocks capability access; records remain private for administrator support. There is no scheduled deletion yet. Maximum proof payload is 2.6 MB base64; individual image limit 1.1 MB. Source glove images and lace bytes are unchanged. Admin SDK is loaded on the separate admin page; ordering modules load only at review.

## Protocol sources

Official API: https://demo.ccvshop.nl/API/Docs/ (API v1, incomplete orders, order rows, HMAC authentication), linked by https://www.ccv.eu/en/service-contact/developer-portal/webshop-api . Current specification is also recorded in `docs/superpowers/specs/2026-10-15-ccv-commerce-design.md`.

## Proof storage and execution pin

Images are losslessly split into fields of at most 8192 characters within the private snapshot, then reconstructed only after a view-capability or admin check. This avoids the observed Base44 large-string field rejection. A direct 650,000-character storage round trip matched exactly. Private file upload was tested but signed URL creation did not finish; production does not depend on it. No public file hosting is used for customer proofs. The client rejects any API response with a different revision from `ccv-r02-04`. Function `ssk-commerce-v14` is the current execution pin; previous task-created experimental names are retired in the remote inventory. Cached older executions may still respond, so verify the returned revision and approval gates rather than inferring invalidation from retirement. Do not assume a successful function deploy means the public runtime switched versions; verify the returned revision.

Proof images originate in the browser and are supporting illustrations, not independently verified production geometry. Server-validated choices and exact personalization are authoritative. Stored proofs are bounded to 2.6 MB base64 per snapshot; the global 100/hour admission limit bounds incoming storage, and is not a per-user limit.

## Current delivery status

The original v10/revision14 preparation and 74-test report are historical evidence under `outputs/ccv-commerce-r01/`. Current connection, approval controls and executed acceptance results are recorded in the dated CCV connection release report. Do not treat the historical integration review as current checkout acceptance.

The production store adapter uses equality-based conditional updates. Observed Base44 no-match HTTP500 responses are handled with bounded rate retries; checkout claim ambiguity fails closed after reading current state. There is no automatic retry of an external order POST. Real interrupted-CCV reconciliation still requires the agreed credentialed acceptance test.

## Executed connection acceptance

See [19 October 2026 acceptance](CCV-ACCEPTANCE-2026-10-19.md) for actual tests, amounts, remaining payment/merchant gates and activation instructions.
