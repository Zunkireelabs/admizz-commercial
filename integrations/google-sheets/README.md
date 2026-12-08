# Site forms → Google Sheet + email

One Apps Script handles both forms (`contact-form.gs`):

| Form | Sheet tab | Extra |
|---|---|---|
| `/contact/` enquiry | **Submissions** | — |
| `/careers/` application dialog (`form=careers`) | **Applications** | optional CV saved to a private Drive folder ("Admizz — Career application CVs"), linked in the row and attached to the email |

A copy of each is emailed to `NOTIFY_EMAIL`, with Reply-To set to the sender.
The address lives only in the Apps Script, never in the public site code.

## Updating an existing deployment for careers (2026-12-07)

1. Replace the whole Apps Script code with the current `contact-form.gs`, set
   `NOTIFY_EMAIL` back to the real inbox, save.
2. Run **`testApplication`** once and approve the new **Google Drive**
   permission. Check: an "Applications" tab with a test row, a CV folder in
   your Drive, and a test email with `test-cv.pdf` attached.
3. **Deploy → Manage deployments → pencil → Version: New version → Deploy.**
   Same URL, so `.env` doesn't change. Until this step the live web app runs
   the old code and careers applications fail.

## One-time setup (~5 minutes)

1. Create a new Google Sheet (e.g. "Admizz — Contact submissions").
2. In the sheet: **Extensions → Apps Script**. Delete the starter code, paste the
   whole of `contact-form.gs`, then set `NOTIFY_EMAIL` to the real inbox (the
   repo copy holds a placeholder — this repo is public), save.
3. In the editor, pick **`testSubmission`** in the function dropdown and press
   **Run**. Approve the permission prompt (Sheets + send email as you).
   Check: a "Submissions" tab with one test row, and a test email in your inbox.
4. **Deploy → New deployment → type: Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Deploy, and copy the **Web app URL** (ends in `/exec`).
5. Give the site that URL as `CONTACT_FORM_ENDPOINT`:
   - local: `CONTACT_FORM_ENDPOINT="https://script.google.com/macros/s/…/exec" npm run dev`
     (or put it in `.env`, see `.env.example`)
   - production: set the same env var wherever the site is built (Docker / host).

Without `CONTACT_FORM_ENDPOINT` the form still validates, but shows the honest
"this form isn't connected yet" panel instead of sending.

## Changing the script later

Edit in Apps Script, then **Deploy → Manage deployments → edit (pencil) →~
Version: New version → Deploy**. Editing the existing deployment keeps the same
URL; creating a *new* deployment gives a new URL you'd have to update.

## Notes

- Spam: a hidden honeypot field (`website`) silently drops most bots. If spam
  becomes a problem, add reCAPTCHA/Turnstile.
- Quotas: a consumer Gmail account can send ~100 emails/day from Apps Script
  (Workspace accounts: ~1,500). Rows are still saved past the email quota.
- CVs: PDF/DOC/DOCX, 5 MB max — checked in the browser and again in the
  script. Files stay private to the script owner's Drive.
- CLAUDE.md §7 names the Zunkiree CRM (`/api/public/submit/admizz/…`) as the
  long-term destination for leads. This sheet is the simpler interim route;
  `submitEnquiry()` in `src/pages/contact/index.njk` is still the single seam
  to swap.
