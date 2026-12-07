# Database schema

Agreed MVP design, not deployed. For the guest flow, this section replaces the earlier notes about guest codes: one shared wedding link, no login, and no guest-list lookup.

## Tables and relationships

- **Weddings (`weddings`):** One host account owns each wedding; a host can own multiple weddings. Store the couple’s display names, a private UPI ID, and an unlisted guest link the host can turn off. `host_id` references the Supabase Auth user.
- **Guests (`guests`):** One wedding has many guests. `wedding_id` references `weddings.id`. Keep the guest name and optional thank-you language private to the host.
- **Wishlist items (`wishlist_items`):** One wedding has many wishlist items. `wedding_id` references `weddings.id`. Store the item name and target in whole paise (₹1,000 = 100,000 paise). A target is a goal, not a minimum contribution.
- **Contributions (`contributions`):** One wishlist item has many contributions. `wishlist_item_id` references `wishlist_items.id`, which already identifies the wedding. Store the amount in positive whole paise, an optional display name, and the payment status. No direct link to the private guest list: a typed name is not an identity match.

## Access and rollout

- **Guest access:** Anyone with an enabled link can see the couple’s display names, wishlist, and confirmed totals. They cannot see the guest list, donor names, individual amounts, or UPI ID.
- **Payment status:** Demo contributions never count toward real totals. Only a trusted server flow can confirm a real payment. Opening a UPI app is not proof of payment.
- **Rollout:** Keep the current host storage unchanged until the app is wired to the new tables. This document does not create tables, run migrations, or change the guest page.
