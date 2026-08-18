# Simplymation Platform — Phase 1

The **Recall Engine**, run by hand for one real garage. No console, no database, no
client portal yet — those are Phase 2+ and are deliberately gated on this working
first.

Spec lives in `../Portfolio/project-docs/`. Read `Architecture.md` and `Security.md`
before changing anything here.

---

## What it does

Reads a garage's job card history from their own Google Sheet, works out which vehicles
are overdue for a service **they have had before**, and writes a **Due Today** tab where
each row carries a tappable WhatsApp link with the message already written.

The owner taps send. Automated sending needs Meta's paid Business Platform — the
playbook page says so plainly and so does this README.

---

## The one idea

**Clients differ by configuration, never by code.** Everything in `clients/*.json` is
data. The same engine serves a dental clinic by changing intervals and wording — not by
forking the code.

```
recall-engine  ← one implementation
     ├── sharma-tyre-house.json   → 6mo alignment, ₹600, Hindi, 9am
     └── mehta-dental.json        → 6mo checkup,  ₹400, English, 10am
```

---

## Setup

### 1. Google Cloud (once, for all clients)

1. <https://console.cloud.google.com> → new project "Simplymation"
2. **APIs & Services → Library** → enable **Google Sheets API** and **Google Drive API**
3. **OAuth consent screen** → External. Add yourself and the garage owner as **test users**
   (that is enough until verification; see "Before client #3" below)
4. **Credentials → Create OAuth client ID → Desktop app**
5. Add redirect URI `http://localhost:5599/oauth2callback`
6. `cp .env.example .env` and paste the client ID and secret

**Scope is `drive.file` only.** It reaches files this app creates or the user explicitly
opens with it — never their whole Drive. It is not a sensitive scope, so it avoids
Google's CASA assessment (~$500–4,500/yr). Do not widen it without reading
`project-docs/Security.md` §3.

### 2. The client's sheet

In **their** Google account, create a sheet with a `Jobs` tab:

| A: Date | B: Vehicle No | C: Customer | D: Phone | E: Services | F: Odometer |
|---|---|---|---|---|---|
| 12/08/2025 | UP 14 AB 1234 | Ramesh | 98765 43210 | alignment, balancing | 45000 |
| 03/01/2026 | DL 3C AB 5678 | Sunita | 9812345678 | tyre fitting x4 | 22000 |

- **Dates are day-first.** 03/04/2026 is 3 April. Asserted in the tests.
- Vehicle numbers normalise automatically — `UP 14 AB 1234` and `up14ab1234` are one vehicle.
- Services are free text; `matches` in the config decides what counts.

Type in the last 3 months of the paper job card book. That gives the engine something to
work with on day one.

### 3. Authorise, configure, run

```bash
npm install
npm run auth -- sharma-tyre-house     # sign in as the OWNER; paste the token into .env
cp clients/example.json clients/sharma-tyre-house.json
# edit: sheetId, his real prices, his real intervals, his wording

npm run dry-run -- sharma-tyre-house  # computes everything, writes nothing
npm run run     -- sharma-tyre-house  # writes the Due Today tab
```

**Always dry-run first.** It uses an in-memory ledger, so it cannot mark anyone as
reminded.

---

## Why a re-run is safe

Every reminder is recorded in `ledger/<client>.json` under a key like
`recall:UP14AB1234:alignment:2026-08` — vehicle, service, month. No name, no phone number.

A second run in the same month skips anyone already listed. This matters more than it
looks: without it, a crash mid-run followed by a retry sends a customer the same
reminder twice, and that damages **the garage's** reputation, not ours.

The ledger is written **after** the sheet write succeeds, so a failed write leaves
everyone un-reminded and the next run picks them up. Failing in that direction is
deliberate.

---

## Testing

```bash
npm test        # 38 tests
npm run typecheck
```

The due-date logic is pure — no Google, no clock — so it is tested exhaustively.
Notable cases pinned by tests:

- Day-first date parsing (a flip here would shift every reminder by months, silently)
- Not due the day before the interval; due on the day
- Never suggests a service a vehicle has never had — that is a sales pitch, not a reminder
- Uses the latest phone number when a customer changed theirs
- Rejects landlines and malformed numbers rather than messaging a stranger
- Action keys and skip reasons contain no personal data

---

## Security

Read `project-docs/Security.md`. The rules that bite here:

- **Never persist client business data.** Run output is counts only — `"14 customers due"`,
  never a name or number. Diagnostics too: skip reasons say `bad_date`, not the row.
- **Never log a raw error.** Google errors can carry request bodies. `describeGoogleError()`
  turns them into something safe and actionable.
- **Refresh tokens are passwords.** They live in `.env`, which is gitignored. Phase 3 moves
  them to Supabase Vault.
- `clients/*.json` and `ledger/` are gitignored — not secret, but not ours to publish.

---

## What this does NOT do yet

Stated plainly so nobody is surprised:

- No console. Config is a JSON file you edit by hand.
- No schedule. You run it. Vercel Cron arrives in Phase 3.
- No automated sending. The owner taps each link.
- No client portal.
- One automation. Job Card, Casing Tracker and the rest are still only in the playbook.

---

## Before client #3

- [ ] **Verify `gmail.send` classification** if automated email is ever added — sensitive
      vs restricted decides whether CASA applies. The most expensive unverified fact here.
- [ ] Submit the OAuth consent screen for verification — takes weeks, and until then only
      test users can authorise.
- [ ] Move refresh tokens out of `.env` into Vault.

---

## Graduating into the platform

This is deliberately shaped like the monorepo it becomes:

| Phase 1 (here) | Phase 3 (platform) |
|---|---|
| `clients/*.json` | `client_automations.config` row |
| `FileLedger` | `run_actions` table |
| `npm run run` | `/api/cron/tick` |
| refresh token in `.env` | Supabase Vault |
| `console.log` | `automation_runs` row |

`AutomationDefinition` and `RunContext` do not change. Only what supplies them does.
