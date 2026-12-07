# Shagun

A mobile-first digital shagun envelope for weddings. Couples share a wishlist, and guests can put any amount toward a gift instead of carrying cash or guessing what to buy.

## Try the prototype

No dependencies or API keys. From the repository root:

```sh
python3 -m http.server 8000
```

Open http://localhost:8000 for the host flow or http://localhost:8000/#guest for the guest flow.

- **Host:** Start at the demo login, set up your guest list and optional language preferences, add wishlist items and target amounts, and enter a sample UPI ID.
- **Guest:** Open the wishlist without signing in. Leave your name if you'd like, choose a gift, enter an amount, and simulate a contribution. A matching guest can get a thank-you in Kannada or Gujarati.

This is a browser-only prototype. Login and UPI payments are simulated, and the setup and gift ledger stay in the current browser. Use sample details only; no money moves.
