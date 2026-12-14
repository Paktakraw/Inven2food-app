# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Status

All 13 tasks of `docs/superpowers/plans/2026-11-27-inven2food-implementation.md` were merged into `main` (PRs #1 to #19) and the cloud database got migrations 0001 to 0009 (see `docs/deploy.md`). On 2026-12-07 the owner approved a flow revision (`docs/superpowers/specs/2026-12-07-inven2food-flow-revision-design.md`, plan `docs/superpowers/plans/2026-12-07-flow-revision.md`): five pages (หน้าหลัก, วัตถุดิบ, ซื้อจริง, คลัง, รายการอาหาร; a sixth, บันทึกสูตร, was added on 2026-12-11), buy list separate from ingredients, unit and factor entered at purchase time, recipes with a batch size, cooking history under each menu. The revision is merged into `main` (PR #22) as migrations 0010 to 0014. The owner confirmed on 2026-12-08 that the cloud database has migrations 0010 to 0014 pushed. Migration 0015 (`backfill_buy_list`) gives every existing active ingredient without a buy list row its own linked row, so ingredients that were in คลัง but missing from วัตถุดิบ and ซื้อจริง now show there. It is merged into `main` (PR #23) but not yet pushed to the cloud. Migration 0016 (`recipe_notes`, the บันทึกสูตร page) is merged into `main` (PR #25) and no record says it is pushed to the cloud yet, so treat it as not pushed until the owner confirms. PR #24 added Bootstrap Icons to menus, buttons and dialogs (no migration). `npm run db:reset` wipes the local test data first. The 10 minor findings of the 2026-12-04 reviews in `docs/reviews/` (tasks 4, 5, 5ข, 6, 7, 8, 10) were checked against the flow revision on 2026-12-14: T5-1, T5ข-1 and T6-1 are already fixed by migrations 0010, 0011 and 0013; T4-2, T7-2, T10-1 and T10-2 are fixed on branch `fix/review-minor-findings`, including migration 0017 (`cooking_zero_line`, skips a recipe line that rounds to zero) which is applied locally only and not yet pushed to the cloud; T7-1 and T8-1 were left as they are by the owner's decision (generic archive warning, remaining quantity shown beside the original purchase text); T4-1 is still open but only reachable with ingredients archived before migration 0008. Open items waiting for the owner: the owner has not yet checked the บันทึกสูตร page; the cloud install in `docs/deploy.md` (Vercel, a Supabase project, step 6 checklist) has not been done. The design docs below remain the source of truth, and the revision spec overrides them where they differ.
- `docs/superpowers/specs/2026-11-27-inven2food-design.md`: what the system does (product behavior, rules, non-goals, Thai glossary in appendix ก.).
- `docs/superpowers/specs/2026-11-27-inven2food-system-design.md`: how it is built (tech stack, data model, SQL functions, screens, build order, tests).

Both docs and the Thai glossary were approved by the owner on 2026-11-27 and updated by the 2026-12-07 revision. Docs are written in Thai, so keep new docs in Thai.

**Hard rule from the owner: everything the user sees must be 100% Thai, with no English mixed in.** That covers page names, menus, buttons, tool and feature names, labels, statuses, error messages and the browser tab title. Use the glossary in appendix ก. of the main design doc (for example Pantry = คลังวัตถุดิบ, Check-in = นำเข้าคลัง, FEFO = ใช้ของที่หมดอายุก่อน). English terms in the docs explain concepts to builders and must never reach the screen. Transliterated loanwords written in Thai script are also banned (use รอบที่ซื้อ not ล็อต, รายการอาหาร not เมนู). The only exceptions, all approved by the owner, are the app name **Inven2Food**, the words **Email** and **Password** on the login page, and the loanword **แพ็ค** as a purchase-unit name in the unit dropdown (approved 2026-12-01). Code identifiers the user never sees (tables, SQL functions, variables, files) stay in English, confirmed by the owner. The glossary was confirmed by the owner. When talking to the owner, use the same Thai terms as the docs.

## What this is

Single-user system for managing the restaurant's ingredients internally: what was bought, when, at what price and quantity; how much was made and used; what is left; which dish uses which ingredients. **Scope decision from the owner: no customer orders, no sales, no selling prices, no order management.** Making food (eating it yourself, tasting, trial recipes, or real cooking) is one single concept: pick a dish and a number of plates, and the ingredients are deducted from the recipe. There are no order statuses and no purposes to choose.

Beside them there is a separate memo page, บันทึกสูตร (`/recipes`, spec `docs/superpowers/specs/2026-12-11-recipe-notes-design.md`): free-text dish and ingredient lines, never touching stock, ingredients or menus.

Four connected parts: buy list (วัตถุดิบ) and purchase (ซื้อจริง, then "นำเข้าคลัง") → ingredient store (คลัง: lots, FEFO) → dishes and cooking records (รายการอาหาร: deduction, cost, history) → alerts (near expiry, near out of stock).

## Planned architecture (big picture)

Next.js (TypeScript) front end on Vercel, talking directly to Supabase (Postgres + Auth) with `supabase-js`. There is no separate API server.

The rule that spans the whole design: **every change to stock quantities goes through SQL functions in the database** (`check_in`, `add_opening_stock`, `record_cooking`, `cancel_cooking`, `adjust_stock`, `discard_lot`; `adjust_stock` has no screen now). The front end never edits `lots` or `stock_movements` directly. Reasons: `supabase-js` cannot run multi-statement transactions, FEFO deduction across several lots must be all-or-nothing, and `SELECT ... FOR UPDATE` guards against double clicks.

Data model invariants to preserve:
- `stock_movements` is an append-only ledger. `lots.qty_remaining` must always equal the sum of that lot's movements. A lot with movements is never deleted (set it to zero instead).
- One base unit per ingredient (g, ml, piece, egg, leaf, fruit, pod, bulb, clove, stalk; Thai names in `src/lib/th.ts`). Recipes are written in that base unit, per batch (`menus.batch_size` plates). The purchase unit name and its factor are entered at each purchase and stored on the lot.
- Costs are stored per base unit with no rounding (`numeric(18,8)`).
- FEFO skips expired lots, puts lots with no expiry last, and deducts nothing if stock is insufficient.
- Yield: deducted quantity is recipe quantity ÷ yield, and cost includes the waste. The recipe form no longer has a yield field (new lines are 100%, existing values are kept); it shows the ingredient's pantry unit read-only instead. The storage zone was removed from the screens (columns stay, always null).
- A cooking record is `done` or `cancelled` only. Cancelling returns quantities to the original lots. A wrong record is cancelled and re-entered, never edited.
- Whether a lot is expired is judged in Asia/Bangkok time, not UTC.
- Alerts, per-ingredient stock and "how many plates can be made" are views, not stored data.
- An ingredient used in the recipe of a menu that is not archived cannot be archived (trigger raises `INGREDIENT_IN_RECIPE`). Archiving goes through `archive_item` (item and ingredient together).
- A buy list item links to at most one ingredient and the other way round; the ingredient is created by the first `check_in` of the item and its base unit is locked then. `check_in` takes a `request_id` so a repeated call returns the same lot. Names are unique among non-archived items and ingredients (renames go through `rename_item`).

## Conventions from the design

- Dates are displayed and entered as dd/mm/yy with a two-digit Buddhist-era year (27/11/69, 01/12/69), set by the owner, and stored as ISO. Use the custom ThaiDateInput, never the browser date input. Currency is baht. All UI text lives in one central Thai strings file, and database functions return stable error codes that the front end maps to Thai messages.
- Add/delete feedback (owner chose option ข): deleting or reversing (archive, discard a lot, cancel a cooking record, delete a buy list item) shows a confirm modal first and a result modal after; adding or saving shows only a small auto-dismissing toast (about 2 seconds); failures show a Thai message. Shared components ConfirmDialog, ResultDialog and notify.
- Sign-ups are disabled after the owner's account is created. RLS is on for every table.
- Never put the Supabase service-role key in front-end code.
- Commands: `npm run dev`, `npm run build`, `npm run lint`, `npm test` (Vitest), `npm run test:db` (pgTAP, needs `npx supabase start`), `npm run test:e2e` (Playwright, needs `npx supabase start`). Copy `.env.example` to `.env.local` first (see README.md).
- Test stack: pgTAP for FEFO, unit conversion, yield and cancellation logic, Vitest for helpers, Playwright for the main flows and a scan that fails on Latin text in visible UI. Owner decision: Vitest and Playwright tests were written at the end, after all tasks were done (done, see Status). pgTAP tests must scope their fixtures to their own test users, because `npm run test:db` runs against the same local database that holds dev data.
