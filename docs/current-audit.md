# FormFlow audit — current status

## Fixed and checked

- The advertised `/r/<id>` participant link now opens the participant form; the server prints a canonical `/f/<slug>` link.
- A newly seeded demo event accepts registrations instead of incorrectly showing as closed.
- Read retries no longer automatically repeat writes. A lost or failed submission response warns that the outcome is uncertain.
- A server failure while loading a form no longer automatically says the link is invalid.
- The participant form now shows the older event date when a newer start date is missing, avoids a blank date icon, and marks required fields for assistive technology.
- Removed a stray border on the sign-in form and changed default phone wording to avoid implying WhatsApp delivery.
- A reminder pass records successfully accepted recipients. A partial failure remains due, and lists beyond 500 are processed in later passes. This is not exactly-once delivery: a lost SMTP response, process crash or lost database write may still result in an uncertain delivery or duplicate.
- The scheduled endpoint now requires the token in a header, not the URL. GitHub Actions has enough time for its configured retries and checks for a missing token.
- Deployment guidance now warns that free Render storage is ephemeral, its SMTP restrictions mean email is not ready there, and backups are not a substitute for durable live data. Old onboarding guides are marked outdated.

## Tests

- Existing test command: 357 passing checks on a local demo server. These include live API tests that modify the server database; never run them against real participant data.
- Mobile participant flow: required-field validation, a refused POST without automatic repetition, and a successful registration through to a ticket.
- Reminder retry with a local SMTP test server: first recipient failed; 12 succeeded; the next pass sent only the outstanding recipient; a further pass sent none.
- Organiser sections, reduced-motion navigation and Excel download were checked locally. A simulated Google provider verified the OAuth flow; no real Google account was tested.

## Not yet solved or verified

1. Reliable, free live data storage and restore. The JSON file on Render free is ephemeral; the Drive webhook backup is periodic, not a live database.
2. Outbound email on Render free. The current mailer is SMTP-based, and Render free blocks common outbound SMTP ports. An HTTPS email provider integration or another verified host is required.
3. Per-user, Gmail-linked Drive storage is not implemented. The shared club Drive backup is different and must not be described as fulfilling it.
4. Real Google login, deployment, outbound mail and backups/restoration require actual account configuration and testing.
5. A complete review of every feature, browser, mobile device and accessibility condition has not been completed.
6. The old GitHub ZIP is out of date and must not be uploaded. Prepare a new, secret-free archive only after the review and deployment decisions.
