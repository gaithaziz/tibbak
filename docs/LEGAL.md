# Legal pages: what exists, what was assumed, what is still open

Written 2026-12-01. **Update, same day: the data processing agreement page (`dpa.html`) was removed at the owner's
request, and the pages no longer name the hosting and storage companies or the storage country.** The commitments
that mattered (roles, instructions, confidentiality, security, 24-hour breach notice, help with patient requests,
return and deletion) now sit in Terms §8 and §11. What this costs: PDPL Art. 9 expects people to be told which
processors take part in processing their data, and Art. 15 restricts moving data abroad, so each clinic will have to
say these things to its patients itself, and you should confirm with the lawyer that the public pages may leave
them out. The sections below that mention the DPA describe the earlier version; the original is in git history
(commit `5a4d980`).

**These are drafts. A lawyer has not reviewed them and they are not legal advice.** They were
written from how the product really works (`docs/ARCHITECTURE.md`, `docs/DOMAIN.md`) and from the official English
text of Jordan's Personal Data Protection Law No. 24 of 2023 (the ministry's translation at
`modee.gov.jo/EBV4.0/Root_Storage/EN/1/PDP_Law_-_English_Version-_officail_translation.pdf`). The English text is a
translation: the Arabic text is the law.

## The pages

All are in Arabic, in `landing/`, linked from the footer of the landing page and from each other. The Arabic text is
stated to prevail. The pages are built from the drafts in the page files themselves (edit the HTML directly).

| Page | File | Covers |
|---|---|---|
| Terms of use | `landing/terms.html` | the service, accounts, plans and payment, late payment and suspension (the lifecycle in DOMAIN), cancellation and refunds, data ownership, acceptable use, WhatsApp, ending the subscription, liability, governing law |
| Privacy policy | `landing/privacy.html` | what is collected from visitors, leads, clinic staff and (as processor) patients; legal basis; sharing (by category, no names); security; retention; the rights in Art. 4; breaches |
| ~~Data processing agreement~~ | removed | its key commitments are in Terms §8 and §11 |
| Cookies | `landing/cookies.html` | the landing page uses none (no cookies, no local storage, no analytics); what the app uses |

The lead form (`landing/index.html`) says that sending a request accepts the terms and privacy policy.

## Points of the law the pages rely on

Article numbers are from the official English translation.

| Article | What it says | Where it shows |
|---|---|---|
| 2 | Health data is *sensitive personal data*. "Controller" is whoever has the data in custody; "processor" is whoever processes it. | DPA §1, §2 |
| 4 | The data subject's rights: access, withdraw consent, correct, restrict, erase or hide, object, move a copy between processors, be told of a breach | Privacy §8 |
| 5 | Consent must be explicit, authenticated, specific as to purpose and duration, in clear language | DPA §4, Privacy §3 |
| 6(A)(2) | Processing needed for preventive medicine, diagnosis or care by a licensed practitioner needs no prior consent | Privacy §3 |
| 6(B) | Data is not kept after its purpose ends, unless a law says otherwise | Privacy §7 |
| 9 | Before processing, tell the person what data, why, how long, **which processors take part**, and the security controls | Privacy §4, DPA §4 and §6 |
| 11 | A controller must appoint a data protection officer when it processes sensitive data, or personal data as its main activity, or moves databases abroad | DPA §4, open item below |
| 12 | The processor must stay within purpose and duration, and erase or hand back the data when it ends | DPA §3, §5, §10 |
| 13 | Processed data is confidential | DPA §5 |
| 15 | No transfer abroad if protection is lower than Jordan's, except (among others) medical data exchange needed for treatment, or consent after being told | Privacy §5, DPA §7 |
| 18(D), 17(C) | The unit keeps a registry of controllers, processors and DPOs; the council issues licences and permits for retention, processing and transfer | open item below |
| 20 | After a breach likely to cause severe harm: tell the affected people within **24 hours** and the unit within **72 hours** | Privacy §9, DPA §4 and §8 |
| 21–22 | Fines up to 500 JD a day (max 3% of annual revenue) and 1,000–10,000 JD, doubled on repeat | not on the pages |

## Decisions I assumed (the owner decides; change the page if you disagree)

| Assumption | Page | Why it is a decision |
|---|---|---|
| We notify the clinic of a breach within 24 hours of discovering it | DPA §8, Privacy §9 | The clinic's own 24-hour clock under Art. 20 starts when it learns of it. A solo operator must be able to keep this. |
| Export window of 90 days after the subscription ends; permanent deletion only on the clinic's written request, after the retention period | Terms §11, DPA §10 | DOMAIN says medical records are never auto-deleted and archive waits for the retention period (open). The 90 days and the manual deletion are mine. |
| No refund for a period already started, except for our own failure | Terms §7 | With the free trial gone, you may want a refund window on the first payment (14 days is common). |
| Liability capped at the fees paid in the last 12 months | Terms §14 | Standard, but its enforceability in Jordan is for the lawyer. |
| Jordanian law, courts of Amman | Terms §18 | Your choice. |
| Prices include sales tax | Terms §5 | PLAN §10 says all prices include 16%, still waiting for the accountant. |
| Lead data kept 12 months from the last contact | Privacy §2 | Not in the plan. |
| Answers to privacy requests within 30 days | Privacy §8 | The bylaw may set a different time. |
| Price changes announced 30 days ahead; terms changes 30 days ahead | Terms §5, §17 | |
| 7-day grace, then read-only, then login blocked; the length of read-only is not set | Terms §6 | DOMAIN gives the 7 days and the order, not the later durations. |
| The free trial is no longer offered on the website or in the terms | all | Removed on 2026-12-01 at the owner's request. The `trial` state still exists in the app's lifecycle until you decide about it. |

## Things the pages say that must be true at launch

If one is not true by then, change the page, not the product's behaviour quietly.

| Claim | Check |
|---|---|
| Data is stored in Germany (Render, Neon, Cloudflare R2 EU) | not deployed yet; `docs/RUNBOOK.md` |
| Encryption in transit and at rest | Neon and R2 settings |
| One clinic cannot read another's data, tested | `src/server/db/rls.test.ts` |
| Receptionist cannot read clinical notes | permission tests |
| Every view or change of a patient record is audited | DOMAIN › Audit |
| Owners must use two-step login | `src/server/permissions/two-factor.ts` |
| File download links last at most 5 minutes | `src/server/storage` |
| Patient data is kept out of logs, URLs, email subjects, error reports | `src/server/monitoring.ts` |
| Support staff access needs a reason, is time-limited, audited and shown in the clinic | ARCHITECTURE › security; check it is built |
| Medical and financial records cannot be deleted in the app | `drizzle/` REVOKE migrations |
| Periodic backups with a restore that was rehearsed | `docs/LAUNCH-CHECKLIST.md` |
| The session cookie is the only cookie, plus the language preference | check `Set-Cookie` on the staging site |

## Only a person can fill these in

1. **A registered company.** The terms name only «طبّ ديسك». A contract needs a named party (PLAN §11).
2. **A data protection officer.** Art. 11 requires one for sensitive data. The privacy page names no one yet; there is a `TODO(legal)` in the HTML.
3. **Registration with the unit and any licence or permit** (Art. 17(C), 18(D)): ask the lawyer whether a processor of clinic data needs it.
4. **A domain and a legal email address**, so privacy requests do not rely on the WhatsApp number only.
5. **Where data may be stored**: the open questions in PLAN §11 (hosting abroad, the 2025 cloud policy). If the answer is Jordan only, rewrite Privacy §5, DPA §7 and the processor tables.
6. **How long a clinic must keep medical records**, which decides DPA §10.
7. **The patient-facing wording** a clinic shows its patients (Art. 9) and the consent text on the booking page (TRACKER 1.11).

## Follow-ups in the product (not done)

- A tick box in the app on the owner's first sign-in: «I accept the terms, privacy policy and data processing agreement», with the date stored.
- The patient registration consent wording and the storage-location line (TRACKER 1.11).
- A written breach runbook with the 24-hour and 72-hour steps.
- The manual process for a clinic's written deletion request (who runs it, how it is confirmed).
- Self-host the two fonts so the landing page makes no request to Google (the pages now disclose it).

## What to give a lawyer

These pages, this file and PLAN §11. A review of two or three hours should answer: hosting in Germany, whether you need a DPO and registration, who is controller and who is processor, the liability cap, the deletion promise and the governing court. That is cheaper than having them write the pages from nothing.
