# Prestige Enterprise

Serve this folder with VS Code Live Server or run `python3 -m http.server 8000`
from the folder and open http://localhost:8000. Use the same origin in the
same browser for the homepage and demo-admin.html. No packages are needed.

## Test a reservation

Use a sample vehicle and a rental of three days or longer. Use fictional
renter information and a dummy file. Reservations have a 9 a.m. Eastern
pickup and a return date that frees the vehicle for the next rental.
The quote includes a simulated $100 deposit credited to the total,
optional $30 delivery, and the assumption that the $8 coverage add-on is
charged per day. The demo tax rate starts at 0% and is editable in admin.
City and ZIP lookup use an editable service-area list in rental.js.

Open My booking and enter the confirmation code and renter name.
Cancel 36 hours or more before pickup to release the vehicle and record a
simulated refund. Late changes show a contact message. The 30-minute
no-show grace period and early return terms are displayed as policy text.

The admin workspace manages fleet listings, photos, key page copy, contact
links, booking extensions, cancellations, review statuses, simulated balance
payments and earnings. Booking history can be exported as CSV.

## Local demo boundary

This build stores data in browser localStorage. The admin page is open for
testing. Demo account creation and sign-in use a salted password hash.
Use a fictional email and a password reserved for the demo. The browser
checks sample file selection without uploading or retaining the files.

Production work still includes Supabase authentication, account verification
and password recovery, role-based staff invitations and access controls,
private document storage and real ID review. A backend must own availability,
payments and booking state before public bookings go live. Stripe checkout,
payment/refund webhooks, DocuSign envelopes, confirmation emails and delivery
balance payment links are integration points. No external services are
connected. Contact and social links only appear after configuration.

## Staff management

Open demo-admin.html on localhost and create the demo owner account. The owner
can create Manager, Fleet, and Finance accounts and revoke or restore access.
Use fictional credentials. These permissions and accounts live in browser
storage and are bypassable by anyone with access to that storage. Production
requires server-side authentication, authorization, and private data storage.

Fleet forms accept up to eight pictures. A new upload replaces the gallery,
and the first picture is the listing cover. Reports use Eastern dates and
the simulated payment ledger. The history CSV includes all reservations.

## DocuSign handoff

Create and send the booking's agreement in DocuSign. Paste an existing HTTPS
DocuSign signing link into the reservation when one is available. The renter
can open it from My booking. Treat browser-stored links as demo data and use
only test links here. The app does not create envelopes or verify signatures.
The admin's signed status is a demo record. A production connection requires
server-side envelope creation, private signing links and verified callbacks.

## Supabase staff portal

Open `admin.html` to sign in with a Supabase Auth account with an active
`prestige_staff` membership in the Prestige project. The portal reads
bookings from Supabase and lets authorized staff create and edit live vehicle
records. It uses the project's publishable key.

Use `demo-admin.html` for the original local-only management dashboard.
The public reservation flow, payment
simulation, and document selection still use the original demo flow. The
live portal does not import browser data or submit public bookings.

## Website content editor

Owners can publish branding, hero copy and images, About and contact details,
additional menu and footer links, and custom homepage sections from
`admin.html`. The SQL migration is included for new environments and has
already been applied to the connected Prestige project. Use publicly hosted
HTTPS URLs for photos. Clear text or links to remove optional content, and
use Remove on a custom section or link followed by Publish.

The public fleet displays the published
Supabase listings instead of demo inventory. Clear Published on a vehicle to
remove it from the public display while retaining its record. Live listings
use Contact for availability. Public booking, checkout, renter sign-in, and
document processing still require separate production integration.

## Operations dashboard

The operations migration is already applied to the connected project. It adds
public-facing vehicle specifications and owner-only staff RPCs. Public vehicle
details come from the live fleet. Uncheck Published to take a listing offline.

Under Staff access, assign or revoke Manager, Fleet, or Finance access for a
confirmed Supabase Auth user. Create that Auth user independently under
Authentication → Users. Managers edit fleet and booking status and view reports.
Fleet staff edit vehicles. Finance staff view bookings and reports. The owner
can additionally publish website content and manage staff. The booking report
covers booked value, not collected payments.

## Live reservations and DocuSign

The reservation migration is already applied to the linked Prestige
project. Deploy the updated site files. Add the deployed index.html URL
to Supabase Auth redirect URLs and use a configured email provider for
public signup verification. Keep email verification enabled.

Published vehicles now offer Reserve vehicle. The renter signs in with
a verified account, selects dates, and receives a confirmation code.
The database calculates the vehicle rental subtotal and rejects overlaps.
Bookings start as pending and appear in Admin → Bookings and My booking.
“Queued” means the agreement is awaiting dispatch. Booking status and
agreement status are separate. Checkout and payments are outside this flow.

To activate automatic sending, prepare a DocuSign eSignature template
from the company's approved rental agreement. Set up the recipient as a
remote signer, add signature fields and the text tab labels
ConfirmationCode, Vehicle, PickupDate, ReturnDate and RentalSubtotal.
Configure any completion notifications in DocuSign. Signed agreements
remain in the business DocuSign account.

Deploy supabase/functions/docusign-worker as an Edge Function named
docusign-worker. Configure the following server-side secrets:

- DOCUSIGN_AUTH_HOST (account-d.docusign.com for demo or account.docusign.com for production)
- DOCUSIGN_INTEGRATION_KEY, DOCUSIGN_USER_ID and DOCUSIGN_ACCOUNT_ID
- DOCUSIGN_PRIVATE_KEY (PEM PKCS#8; convert PKCS#1 locally if necessary)
- DOCUSIGN_TEMPLATE_ID and DOCUSIGN_SIGNER_ROLE
- DOCUSIGN_WORKER_SECRET (random private value shared with the scheduler)

Grant JWT consent for the sender with signature and impersonation scopes.
Run the worker from a trusted scheduler using an HTTPS POST every minute and
the x-prestige-worker-secret header. When deploying with gateway JWT
verification disabled, the function authenticates every request using
that private header. Keep the scheduler secret in its secret store.
Do not put any of these credentials in website files or a public repository.

Verify the template with a controlled test recipient in the DocuSign demo
environment before production. The worker records returned envelope IDs
and polls DocuSign for signature completion. Ambiguous send failures are
marked needs_review; reconcile the booking ID (transactionId in DocuSign)
before requeuing to avoid duplicate contracts.

The original public search and fleet filters remain available with live
inventory. The listing-date filter compares the vehicle's configured
start date against the requested pickup. The server verifies actual
availability against reservations on submission. A location on a fleet
record allows the public location search to match it.

## Full rental application rollout

Apply booking-application-migration.sql together with deploying this
version of the website. It replaces the old renter reservation RPC and
requires the earlier Prestige migrations. The latest upgrade is not
pre-applied. Verify in staging before accepting real documents.

Set the Supabase Auth email template for passwordless login to include
{{ .Token }} and configure a sender that can deliver verification codes
to customer addresses. Guests verify their email without a password or
a registration form. The verified email controls My booking access.
An email link contains only the confirmation code and still requires
the associated verified email to access booking details.

Owners and managers can review application documents via short-lived
download links. Finance can read booking summaries without document
access. Configure a retention policy for completed and abandoned
application documents before launch.

The existing coverage assumption is USD $8 per day. Delivery adds $30
and the $100 deposit is credited toward the estimate. The site does
not collect or charge the deposit. Staff may mark it received only
after confirming the payment independently. Confirmation and DocuSign
dispatch require staff review and deposit recording as applicable:
the receipt email is sent after submission and the signing request
after ID, coverage and deposit checks. Signed status is shown when
DocuSign reports the envelope completed.

The worker also needs RESEND_API_KEY, PRESTIGE_FROM_EMAIL (verified
sender), and PRESTIGE_BOOKING_URL (public index.html URL) for receipt
emails. The corresponding DocuSign template text tabs are BookingID,
ConfirmationCode, Vehicle, PickupDate, ReturnDate, RenterName and
AgreedPrice. Use exactly the configured Renter signer role and add the
signature, initials and date tabs required by the approved agreement.
The renter signs and clicks Finish in DocuSign.

## Frontend update from the Prestige specification

This build preserves the current Supabase API and existing site styles.
Do not run the SQL files or deploy the worker for a frontend-only update.
When the full application API is already installed, the browser uses
its existing private upload and application flow. When that API is
absent, the browser uses the existing pending-reservation API and shows
a summary of the information that API actually saves. It does not ask
for private files in that mode. Confirmation codes still require
authentication to view a reservation.

The existing Auth settings control whether guest verification emails
and password resets are delivered. The guest fallback uses the
configured magic-link template and the current website redirect.
The full application uses the email-code template already described.

Under Fleet, the six vehicles from the specification are available as
form presets. Add the actual pictures, pickup location, and any other
details, then publish intentionally. The presets do not write to the database.
The PDF's 36-hour cancellation window, 30-minute pickup grace period,
and early-return language are shown in Rental policies. Customer
cancellations route through the site's existing contact options.

The weekly report uses recorded booked value and booking status. Bank
receipts, refunds, and card payments cannot be inferred from that value.
Online checkout, automated contract/email delivery, customer cancellation
execution, and agreement-aware booking extensions need their existing
services or server support before they can be offered.

## Booking sequence

For the installed full application API, the order is vehicle and dates,
verified renter details, coverage and private documents, then review and
submission. My booking shows the reference, verification, deposit, and
agreement states separately. The current checkout presents the deposit
requirement and routes renters to Prestige for payment. Rates are shown
before tax where the current API supplies no tax calculation.

For the older reservation API, the site offers a pending request and a
review screen using the fields the server can accept. The database and
provider files are identical to the previous build and do not need
redeployment for this frontend update.

## Stripe deposit and pickup balance

Deploy rental-payments-migration.sql after the application migration.
Deploy rental-checkout and stripe-rental-webhook on Supabase. The
checkout function validates the signed-in renter using Supabase Auth.
The Stripe webhook is deployed without Supabase gateway JWT verification
and authenticates Stripe's requests using its signed raw payload.

Set STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET and PRESTIGE_BOOKING_URL in
Supabase Edge Function secrets. Configure Stripe's webhook endpoint to
send checkout.session.completed and checkout.session.expired. Use the
same Stripe mode for the secret key and webhook endpoint. Do not put
either secret in site files or GitHub.

Run a test-mode checkout and verify the payment state in My booking,
then enable prestigeOnlinePayments in payments-config.js. Card entry
happens on Stripe. The balance becomes payable at pickup for confirmed
or active bookings. Amounts come from the existing booking records.

The $100 deposit is recorded by the verified webhook. The contract
email is sent by the separate DocuSign worker after the existing
review prerequisites. Once DocuSign reports the agreement sent,
My booking tells the renter to check their email to sign. The Stripe
return URL cannot mark a payment as received.

Prestige production already has the payment migration and the three Edge
Functions deployed. Configure provider credentials and webhook settings
before activating online payments in the frontend.
