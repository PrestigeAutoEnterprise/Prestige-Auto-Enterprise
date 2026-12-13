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
