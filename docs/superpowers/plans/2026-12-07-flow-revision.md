# Flow Revision Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **ข้อตกลงเรื่อง commit:** เจ้าของร้านรัน `git commit` และ `git push` เอง ขั้น "Commit" ในทุก task หมายถึง **หยุดแล้วเสนอข้อความ commit** ห้ามรันคำสั่ง commit/push เอง ทำงานบน branch `docs/flow-revision-design` หรือ branch ใหม่ที่เจ้าของร้านบอก

> **หมายเหตุหลังสร้างเสร็จ:** แผนนี้เป็นบันทึกของการสร้างตอนแรก เจ้าของร้านสั่งปรับเพิ่มภายหลัง (เอาช่องเก็บและปุ่มปรับยอดออก เปลี่ยนช่องอัตราที่ใช้ได้จริงเป็นหน่วยในคลัง และมี migration 0013) ฉบับจริงดูรายการที่หัวเอกสาร `2026-12-07-inven2food-flow-revision-design.md`

**Goal:** ปรับระบบเหลือ 5 หน้า (หน้าหลัก, วัตถุดิบ, ซื้อจริง, คลัง, รายการอาหาร) โดยหน่วยซื้อและตัวคูณกรอกตอนซื้อ วัตถุดิบเกิดตอนนำเข้าคลังครั้งแรก และประวัติการทำอยู่ในหน้ารายการอาหาร

**Architecture:** แยกตาราง `buy_list_items` (รายการที่จะซื้อ) ออกจากตาราง `ingredients` ฟังก์ชัน SQL `check_in` ตัวใหม่รับหนึ่งการซื้อต่อหนึ่งครั้งเรียก สร้างวัตถุดิบ รอบที่ซื้อ และการเคลื่อนไหวในธุรกรรมเดียว ฟังก์ชันตัดของเดิม (`consume_fefo`, `adjust_stock`, `discard_lot`, `cancel_cooking`) ใช้ต่อ `record_cooking` และมุมมองสูตรเพิ่มการหารด้วย `batch_size` หน้าเว็บอ่านตาราง/view ตรงและเขียนยอดผ่าน RPC เท่านั้น

**Tech Stack:** เดิมทั้งหมด: Next.js App Router, TypeScript, Tailwind, React Hook Form + Zod, Supabase (Postgres + RLS), pgTAP, Vitest, Playwright, ใช้ `npm`

**Spec:** `docs/superpowers/specs/2026-12-07-inven2food-flow-revision-design.md` (ฉบับอนุมัติ 2026-12-07) แก้เอกสารเดิม `2026-11-27-inven2food-design.md` และ `2026-11-27-inven2food-system-design.md` ผู้ปฏิบัติต้องอ่านทั้งสามฉบับ

## Global Constraints

กติกาของแผนเดิม (`2026-11-27-inven2food-implementation.md`, หัวข้อ Global Constraints) ยังใช้ทั้งหมด ที่เปลี่ยนหรือเพิ่ม:

- ข้อความหน้าจอเป็นภาษาไทยล้วน ห้ามคำทับศัพท์ ข้อยกเว้น `Inven2Food`, `Email`, `Password`, "แพ็ค" และข้อมูลที่ผู้ใช้พิมพ์เอง ข้อความทั้งหมดอยู่ใน `src/lib/th.ts`
- ชื่อหน้าเมนู (เรียงตามนี้): `หน้าหลัก`, `วัตถุดิบ`, `ซื้อจริง`, `คลัง`, `รายการอาหาร` เส้นทาง: `/`, `/ingredients`, `/purchase`, `/pantry`, `/menus` ไม่มีหน้า `/shopping` และ `/cooking-history` (ส่งต่อไป `/purchase` และ `/menus`)
- ช่องเก็บ: `type Zone = 'freezer' | 'fridge' | 'dry'` (ย้ายจาก `DraftZone` เดิมใน `shopping.ts` ที่ถูกลบ ไปไว้ใน `src/lib/format.ts`)
- รหัสหน่วยฐาน → คำไทย: `g` กรัม, `ml` มิลลิลิตร, `piece` ชิ้น, `egg` ฟอง, `leaf` ใบ, `fruit` ลูก, `pod` ฝัก, `bulb` หัว, `clove` กลีบ, `stalk` ต้น ลำดับในดรอปดาวตามนี้
- ชื่อหน่วยซื้อในดรอปดาวใช้รายการเดิม (แพ็ค ถาด โหล ขวด ถุง กล่อง กระป๋อง กิโลกรัม กรัม ลิตร มิลลิลิตร ชิ้น และ อื่น ๆ พิมพ์เอง)
- วันหมดอายุตอนซื้อกรอกเป็น "อีกกี่วัน" (จำนวนเต็ม ≥ 0 ว่าง = ไม่มีวันหมดอายุ) `expires_on = purchased_on + จำนวนวัน`, `purchased_on = today_bkk()` รอบหมดอายุเมื่อ `expires_on < today_bkk()`
- ต้นทุนต่อหน่วยฐาน = ราคารวม ÷ (จำนวนที่ซื้อ × ตัวคูณต่อหน่วยซื้อ) เก็บ `numeric(18,8)` ไม่ปัดเศษ
- ฟังก์ชันที่แก้ยอดยัง `SECURITY DEFINER` + `set search_path = public` และตรวจ `auth.uid()` เอง รหัสผิดพลาดใหม่: `DUPLICATE_NAME`, `INVALID_DAYS` (ต้องมีข้อความไทยใน `th.errors` และทดสอบ)
- migration เป็นไฟล์ใหม่ `0010_` ขึ้นไป ห้ามแก้ `0001`–`0009` ไม่ลบข้อมูลใน migration ไม่มีโค้ดย้ายข้อมูลเก่า (ข้อมูลที่มีเป็นข้อมูลทดสอบ ล้างด้วย `npm run db:reset` ในเครื่อง ห้ามรันคำสั่งใดที่แก้ฐานข้อมูลบนคลาวด์)
- ติ๊ก/ปลดติ๊ก/เพิ่ม/ลบรายการที่จะซื้อเรียกตารางตรงได้ (ไม่กระทบยอด) ส่วนเปลี่ยนชื่อและเก็บถาวรต้องผ่าน RPC
- การแจ้งผลเพิ่ม/ลบ (ConfirmDialog, ResultDialog, notify) ตามเดิม
- ใช้ `npx supabase start` ก่อนรัน `npm run test:db` / `npm run test:e2e` pgTAP แต่ละไฟล์ต้องจำกัดข้อมูลทดสอบไว้กับผู้ใช้ทดสอบของไฟล์นั้น

## Review Focus

เรื่องที่สเปกไม่ได้พูดตรง ๆ แต่ผู้ใช้น่าจะเจอ (แต่ละข้อมีเทสต์ใน task ที่ระบุ)

1. กดนำเข้าคลังซ้ำจากการกดสองครั้งหรือเน็ตสะดุด ต้องได้รอบที่ซื้อเดียว ไม่ใช่สองรอบ (Task 2: `check_in` รับ `p_request_id` และคืนรอบเดิมถ้าเคยใช้แล้ว)
2. ราคา 0 บาท (ของแถม) ต้นทุน 0 ได้, จำนวนที่ซื้อเป็นทศนิยม (0.5 แผง) ได้, จำนวนวัน 0 หมายถึงหมดอายุวันนี้ (ยังใช้ได้วันนี้), จำนวนวันติดลบหรือทศนิยมต้องถูกปฏิเสธเป็น `INVALID_DAYS` (Task 2)
3. ชื่อซ้ำที่ต่างกันแค่ตัวพิมพ์หรือช่องว่างต้น/ท้าย ต้องถูกปฏิเสธเป็น `DUPLICATE_NAME` ทั้งตอนเพิ่มและตอนเปลี่ยนชื่อ และเปลี่ยนชื่อแล้วชื่อวัตถุดิบเปลี่ยนตาม (Task 2, Task 5)
4. สูตรที่ `batch_size` ไม่ใช่ 1 (เช่น 1 ฟองต่อ 3 จาน) ทำ 3 จานต้องตัด 1 ฟองพอดี ไม่ปัดเศษผิด และ `ทำได้กี่จาน` ต้องตรงกัน (Task 3)
5. ซื้อซ้ำวัตถุดิบเดิมด้วยตัวคูณต่างกัน (แผงละ 30 แล้วแผงละ 10) หน่วยฐานต้องล็อก ส่งหน่วยฐานอื่นมาต้องได้ `UNIT_MISMATCH` (Task 2) และหน้าจอไม่ให้เปลี่ยน (Task 6)

---

## ไฟล์ที่เกี่ยวข้อง

| ไฟล์ | ทำอะไร |
|---|---|
| `supabase/migrations/0010_flow_revision_schema.sql` (ใหม่) | ตาราง/คอลัมน์/ดัชนี/RLS ใหม่ ลบของเก่า |
| `supabase/migrations/0011_check_in_v2.sql` (ใหม่) | `check_in`, `rename_item`, `archive_item`, view `ingredient_last_purchase` |
| `supabase/migrations/0012_cooking_batch.sql` (ใหม่) | `save_menu`, `record_cooking`, `menu_shortage`, `menu_ingredient_plates` ที่ใช้ `batch_size` |
| `supabase/tests/0010_*.sql`, `0011_*.sql`, `0012_*.sql` (ใหม่) | pgTAP ของสามไฟล์ข้างบน และแก้/ลบเทสต์เก่าที่อ้างของที่ถูกลบ |
| `src/lib/format.ts`, `src/lib/th.ts` | ขยาย `Unit` และข้อความไทยทั้งหมด |
| `src/lib/purchase.ts`, `src/lib/purchase-draft.ts` (ใหม่) | ฟังก์ชันช่วยหน้าซื้อจริง และฉบับร่างในเบราว์เซอร์ (แทน `shopping.ts`, `shopping-draft.ts`) |
| `src/lib/buy-list-schema.ts` (ใหม่) | Zod ของฟอร์มรายการที่จะซื้อ |
| `src/components/buy-list.tsx`, `purchase-card.tsx`, `pantry-card.tsx`, `menu-card.tsx` (ใหม่) | คอมโพเนนต์ของแต่ละหน้า |
| `src/app/(app)/{ingredients,purchase,pantry,menus}/page.tsx`, `src/app/(app)/page.tsx`, `layout.tsx`, `next.config.ts` | หน้าและเมนู |
| `e2e/*.spec.ts`, `e2e/support/seed.ts` | เทสต์เส้นทางหลักและรายการตารางที่ล้าง |
| `docs/superpowers/specs/2026-11-27-*.md`, `CLAUDE.md`, `README.md`, `docs/user-guide.md` | เอกสาร (Task 10) |

---

### Task 1: โครงสร้างข้อมูลใหม่ (migration 0010)

**Files:**
- Create: `supabase/migrations/0010_flow_revision_schema.sql`
- Create: `supabase/tests/0010_flow_revision_schema.test.sql`
- Modify/Delete: เทสต์ pgTAP เก่าที่อ้างตาราง `shopping_items` / `purchase_units` (หาด้วย `npm run test:db`)

**Interfaces:**
- Produces: ตาราง `buy_list_items(id, owner_id, created_at, updated_at, name text not null, unit_name text, ticked boolean not null default false, ticked_at timestamptz, ingredient_id uuid unique null references ingredients(id) on delete restrict, archived boolean not null default false)`; ดัชนีไม่ซ้ำ `(owner_id, lower(btrim(name))) where not archived` บน `buy_list_items` และ `ingredients`; `ingredients.base_unit` check ครอบคลุมรหัสหน่วยทั้ง 10; `lots` เพิ่ม `purchase_unit_name text`, `purchase_factor numeric(14,4) check > 0`, `request_id uuid unique`; `menus.batch_size numeric(14,4) not null default 1 check > 0`

- [ ] **Step 1: เขียนเทสต์ที่ล้มก่อน** `supabase/tests/0010_flow_revision_schema.test.sql` (pgTAP): (ก) `buy_list_items` มีอยู่ เปิด RLS และผู้ใช้ B มองไม่เห็นแถวของผู้ใช้ A (ข) แทรกชื่อ `'ไข่ '` ซ้ำกับ `'ไข่'` ของเจ้าของเดียวกันต้องล้มด้วย unique violation (ค) แทรก `base_unit = 'egg'` ผ่าน แต่ `'xx'` ล้ม (ง) `menus.batch_size = 0` ล้ม (จ) ไม่มีตาราง `shopping_items` และ `purchase_units` และไม่มีคอลัมน์ `ingredients.default_shelf_life_days`
- [ ] **Step 2: รัน** `npx supabase db reset && npm run test:db` ต้องล้มเฉพาะไฟล์ใหม่
- [ ] **Step 3: เขียน migration** ตามบล็อก Interfaces ลำดับ: ลบ trigger/ฟังก์ชัน/ดัชนีที่ผูกกับ `shopping_items` (จาก 0009) และ `check_in(jsonb)` + view `ingredient_last_purchase` (จะสร้างใหม่ใน Task 2) → ลบ `lots.purchase_unit_id` → ลบตาราง `shopping_items`, `purchase_units` → แก้ check ของ `ingredients.base_unit` และลบ `default_shelf_life_days` → เพิ่มคอลัมน์ใหม่ → สร้าง `buy_list_items` พร้อม RLS (`owner_id = auth.uid()` select/insert/update/delete), trigger `set_updated_at`, `grant` ให้ `authenticated`
- [ ] **Step 4: รัน** `npx supabase db reset && npm run test:db` เทสต์ใหม่ผ่าน ส่วนเทสต์เก่าที่ล้มเพราะของถูกลบ ให้ลบหรือแก้ให้ตรงโครงสร้างใหม่ (ไฟล์ที่เกี่ยวกับ `check_in` เก่า, `shopping_items`, `purchase_units`) ต้องเหลือเทสต์ที่ผ่านทั้งหมดยกเว้นของ Task 2–3 ที่ยังไม่ทำ (บันทึกรายการที่ปิดไว้ชั่วคราวใน commit message)
- [ ] **Step 5: Commit (เสนอข้อความ)** `feat(db): buy list table, new base units, lot purchase info, batch size; drop shopping_items and purchase_units`

### Task 2: `check_in` ตัวใหม่ เปลี่ยนชื่อ เก็บถาวร

**Files:**
- Create: `supabase/migrations/0011_check_in_v2.sql`, `supabase/tests/0011_check_in_v2.test.sql`

**Interfaces:**
- Consumes: ตารางจาก Task 1, `today_bkk()`, รูปแบบ insert `stock_movements` และ `lots` จาก `add_opening_stock` ใน `0002_stock_functions.sql`
- Produces:
  - `check_in(p_request_id uuid, p_item_id uuid, p_unit_name text, p_qty numeric, p_factor numeric, p_total_price numeric, p_days integer, p_base_unit text, p_zone text default null, p_opening boolean default false) returns uuid` (คืน id ของรอบที่ซื้อ)
  - `rename_item(p_item_id uuid, p_name text) returns void`
  - `archive_item(p_item_id uuid) returns void`
  - view `ingredient_last_purchase(ingredient_id, purchase_unit_name, purchase_qty, purchase_factor, purchase_total_price)` (รอบล่าสุดที่มีข้อมูลการซื้อ)

- [ ] **Step 1: เขียนเทสต์ที่ล้มก่อน** (pgTAP, ผู้ใช้ทดสอบของไฟล์นี้เท่านั้น) ชื่อเทสต์และค่าที่ยืนยัน:
  - `first check-in creates ingredient and lot`: รายการ "ไข่ไก่" ซื้อ 1 แผง ตัวคูณ 30 ราคา 120 วัน 14 หน่วยฐาน `egg` → วัตถุดิบ `base_unit = 'egg'`, รอบ `qty_remaining = 30`, `unit_cost = 4`, `expires_on = today_bkk() + 14`, `purchased_on = today_bkk()`, movement `purchase` `+30`, รายการ `ticked = true` และ `ingredient_id` ถูกตั้ง
  - `unit cost is not rounded`: ราคา 100 ซื้อ 1 ตัวคูณ 3 → `unit_cost = 33.33333333`
  - `zero price and fractional qty ok`: ราคา 0 → `unit_cost = 0`; qty 0.5 ตัวคูณ 30 → `qty_remaining = 15`
  - `days 0 means expires today and still usable`: `ingredient_stock.qty_available` นับรอบนี้; `p_days = -1` และ `1.5` → `INVALID_DAYS`; `p_days` null → `expires_on` null
  - `second purchase with different factor`: ตัวคูณ 10 ผ่าน ได้รอบที่สอง; `p_base_unit = 'g'` → `UNIT_MISMATCH`
  - `request id makes check_in idempotent`: เรียกซ้ำด้วย `p_request_id` เดิมคืน lot id เดิม จำนวนรอบเท่าเดิม ยอดเท่าเดิม
  - `opening flag`: `p_opening = true` → movement `reason = 'opening'`
  - `invalid input`: qty ≤ 0, factor ≤ 0, price < 0 → `INVALID_QTY`; รายการที่ archived หรือของคนอื่น → `NOT_FOUND`
  - `rename_item`: เปลี่ยนชื่อแล้ว `buy_list_items.name` และ `ingredients.name` เปลี่ยนทั้งคู่; ชื่อซ้ำ (ต่างตัวพิมพ์/มีช่องว่าง) → `DUPLICATE_NAME`
  - `archive_item`: ตั้ง archived ทั้งรายการและวัตถุดิบ; ถ้าวัตถุดิบอยู่ในสูตรของเมนูที่ไม่ archived → `INGREDIENT_IN_RECIPE`
  - `last purchase view` คืนค่าจากรอบล่าสุด
- [ ] **Step 2: รัน** `npm run test:db` ต้องล้มเฉพาะไฟล์นี้
- [ ] **Step 3: เขียนฟังก์ชันตามลายเซ็น** ล็อกแถวรายการด้วย `for update` ตรวจ `p_request_id` ก่อน (คืนรอบเดิมถ้ามี) เก็บ `request_id` ในรอบ ล็อกหน่วยฐานของวัตถุดิบที่มีอยู่ (ถ้า `p_base_unit` ไม่ตรงและไม่ใช่ null → `UNIT_MISMATCH`) `revoke ... from public, anon` และ `grant execute ... to authenticated` ตามรูปแบบเดิม
- [ ] **Step 4: รัน** `npm run test:db` ผ่านทั้งหมด
- [ ] **Step 5: Commit (เสนอข้อความ)** `feat(db): check_in v2 with idempotency, rename_item, archive_item`

### Task 3: สูตรแบบหลายจานต่อชุด (`batch_size`)

**Files:**
- Create: `supabase/migrations/0012_cooking_batch.sql`, `supabase/tests/0012_cooking_batch.test.sql`
- Modify: เทสต์ `0003`/`0007` เดิมถ้าลายเซ็นเปลี่ยน

**Interfaces:**
- Consumes: ฟังก์ชันและ view เดิมจาก `0003_cooking.sql`, `0007_save_menu.sql`
- Produces: `save_menu(p_menu_id uuid, p_name text, p_batch_size numeric, p_items jsonb) returns uuid` (แทนลายเซ็นเดิม ลบตัวเก่า); `record_cooking`, `menu_shortage`, `menu_ingredient_plates` และ view `menu_availability` ใช้สูตรปริมาณที่ตัด = `ri.qty × จำนวนจาน ÷ batch_size ÷ (yield_pct ÷ 100)` ไม่ปัดเศษ

- [ ] **Step 1: เขียนเทสต์ที่ล้มก่อน** (pgTAP):
  - `acceptance example`: ไข่ไก่ซื้อ 30 ฟอง ราคา 120 เมนู "ไข่เจียว" batch 1 ใช้ 2 ฟอง → `record_cooking(menu, 1)` ทำให้ `ingredient_stock` = 28, `cooking_logs.total_cost = 8`; `cancel_cooking` ทำให้กลับเป็น 30
  - `batch size 3`: สูตร 1 ฟองต่อ 3 จาน ทำ 3 จานตัด 1 ฟองพอดี, `menu_availability.plates_possible` ของไข่ 30 ฟอง = 90
  - `yield with batch`: yield 50% batch 2 ใช้ 1 → ทำ 2 จานตัด 2
  - `batch_size <= 0` → `INVALID_QTY` ที่ `save_menu`
  - `insufficient stock` ยังไม่ตัดเลยและ `menu_shortage` คืนปริมาณที่ขาดตามสูตรใหม่
- [ ] **Step 2: รัน** `npm run test:db` ล้มเฉพาะที่ใหม่
- [ ] **Step 3: เขียน migration** `create or replace` ฟังก์ชันที่มีลายเซ็นเดิม และ `drop function` + `create function` สำหรับ `save_menu`; สำรองสิทธิ์ `grant/revoke` ตามเดิม
- [ ] **Step 4: รัน** `npm run test:db` ผ่านทั้งหมด (รวมเทสต์เก่าของ 0003/0007 ที่ปรับแล้ว)
- [ ] **Step 5: Commit (เสนอข้อความ)** `feat(db): recipe batch size in cooking, shortage and availability`

### Task 4: ฐานโค้ดหน้าเว็บ: หน่วย ข้อความไทย ฟังก์ชันช่วย

**Files:**
- Modify: `src/lib/format.ts`, `src/lib/th.ts`, `src/lib/th.test.ts`, `src/lib/db.ts`, `src/lib/cost.ts`
- Create: `src/lib/purchase.ts`, `src/lib/purchase.test.ts`, `src/lib/purchase-draft.ts`, `src/lib/purchase-draft.test.ts`, `src/lib/buy-list-schema.ts`, `src/lib/buy-list-schema.test.ts`
- Delete: `src/lib/shopping.ts`, `src/lib/shopping.test.ts`, `src/lib/shopping-add.test.ts`, `src/lib/ingredient-schema.ts` (+test), `src/components/shopping-draft.ts` (+test)

**Interfaces:**
- Produces:
  - `type Unit = 'g'|'ml'|'piece'|'egg'|'leaf'|'fruit'|'pod'|'bulb'|'clove'|'stalk'`; `UNIT_ORDER: Unit[]` ใน `format.ts` ตามลำดับในข้อกำหนดรวม; `th.units` ครบ 10 รหัส
  - `unitCostPerBase(totalPrice: number, qty: number, factor: number): number`
  - `expiresOnFromDays(days: number | null, today?: string): string | null`
  - `daysLeft(expiresOn: string | null, today?: string): number | null` (วันนี้ = 0, เมื่อวาน = -1)
  - `type CheckInArgs` = ตัวถอดจากลายเซ็น `check_in` (ชื่อพารามิเตอร์ `p_*` ตรงกับ SQL) และ `checkIn(args: CheckInArgs): Promise<string>` ใน `db.ts`
  - `type PurchaseDraft = { itemId: string; requestId: string; unitName: string; qty: string; factor: string; baseUnit: Unit | ''; totalPrice: string; days: string; zone: Zone | ''; opening: boolean }`
  - `validatePurchase(d: PurchaseDraft, lockedBase: Unit | null): { errors: Partial<Record<'unit'|'qty'|'factor'|'base'|'price'|'days', string>>; args: CheckInArgs | null }` (ข้อความผิดพลาดมาจาก `th`)
  - `loadDrafts(): PurchaseDraft[]`, `saveDrafts(d: PurchaseDraft[]): void` (ห่อ `try/catch` ใช้ localStorage), `newDraft(itemId: string, defaults?: Partial<PurchaseDraft>): PurchaseDraft` (สร้าง `requestId` ด้วย `crypto.randomUUID()`)
  - `buyListSchema` (Zod): `name` ตัดช่องว่างแล้วไม่ว่าง, `unit_name` ไม่บังคับ
  - `th`: `nav` ห้าคีย์ตามชื่อเมนู; กลุ่มใหม่ `buyList`, `purchase`; กลุ่ม `pantry`, `menus`, `home` ปรับตามสเปกข้อ 5; ลบกลุ่ม `shopping`, `cookingHistory`, `ingredients` เดิม; `errors` เพิ่ม `DUPLICATE_NAME`, `INVALID_DAYS`

- [ ] **Step 1: เขียนเทสต์ Vitest ที่ล้มก่อน**: `unitCostPerBase(120, 1, 30) === 4`, `unitCostPerBase(100, 1, 3)` ได้ 33.333333333… (ไม่ปัดเศษ), `unitCostPerBase(0, 2, 30) === 0`; `expiresOnFromDays(14, '2026-12-07') === '2026-12-21'`, `expiresOnFromDays(0, ...)` คือวันนี้, `expiresOnFromDays(null) === null`; `daysLeft('2026-12-07', '2026-12-07') === 0`; `validatePurchase` ให้ `args = null` และมีข้อความเมื่อ qty ว่าง/≤ 0, factor ≤ 0, วันติดลบหรือทศนิยม, ไม่ได้เลือกหน่วยฐานตอนซื้อครั้งแรก, และให้ `args` ตรงลายเซ็นเมื่อกรอกครบ (`lockedBase` ไม่ใช่ null → `p_base_unit` เป็น null); ฉบับร่างอ่าน/เขียนได้และไม่พังเมื่อ localStorage ใช้ไม่ได้; `th.test.ts` ตรวจว่าไม่มีตัวอักษรละตินในข้อความที่ผู้ใช้เห็น (ยกเว้นข้อยกเว้นที่อนุญาต) และมีรหัสผิดพลาดใหม่
- [ ] **Step 2: รัน** `npm test` เทสต์ใหม่ล้ม
- [ ] **Step 3: เขียนโค้ดตามลายเซ็น** ลบไฟล์ที่ระบุออก และลบ `addShoppingItems` ออกจาก `db.ts`; แก้ `cost.ts` ให้ประมาณต้นทุนต่อจานหารด้วย `batch_size` (เพิ่มฟิลด์ `batch_size` ใน `CostItem` หรือพารามิเตอร์แยก ตามที่เทสต์ใน `cost.test.ts` กำหนด)
- [ ] **Step 4: รัน** `npm test` และ `npm run lint` ผ่าน (ไฟล์หน้าเว็บที่ยังอ้างของที่ลบจะ build ไม่ผ่านจนกว่า Task 5–9 เสร็จ ให้บันทึกไว้)
- [ ] **Step 5: Commit (เสนอข้อความ)** `feat: units, Thai strings and purchase helpers for the revised flow`

### Task 5: หน้าวัตถุดิบ (รายการที่จะซื้อ) และเมนู

**Files:**
- Modify: `src/app/(app)/ingredients/page.tsx`, `src/app/(app)/layout.tsx`, `next.config.ts`, `e2e/ingredients.spec.ts`
- Create: `src/components/buy-list.tsx`
- Delete: `src/components/ingredient-form.tsx`, `src/components/purchase-units.tsx`, `src/app/(app)/shopping/`, `src/app/(app)/cooking-history/`, `e2e/shopping.spec.ts`, `e2e/cooking-history.spec.ts`

**Interfaces:**
- Consumes: `buyListSchema`, `th.buyList`, `UnitNameField` (`src/components/unit-name-field.tsx` ดรอปดาวหน่วยซื้อเดิม), RPC `rename_item`, `archive_item`
- Produces: เมนู 5 รายการตามลำดับ; `next.config.ts` `redirects()`: `/shopping` → `/purchase`, `/cooking-history` → `/menus`; หน้า `/ingredients` ตามสเปกข้อ 5.2

- [ ] **Step 1: เขียน e2e ที่ล้มก่อน** `e2e/ingredients.spec.ts` (ใช้ `loginAs`, `resetData`): เมนูมี 5 ชื่อตามลำดับ; เพิ่ม "ไข่ไก่" หน่วย แผง แล้วเห็นแถวและ toast; เพิ่ม ` ไข่ไก่` (ซ้ำ) ขึ้นข้อความ `th.errors.DUPLICATE_NAME`; ติ๊กแล้วแถวขีดฆ่า (`line-through`) และไม่หาย ปลดติ๊กได้ และเรียงยังไม่ติ๊กก่อน; ลบรายการที่ยังไม่เคยซื้อ ต้องมี ConfirmDialog แล้ว ResultDialog; เปลี่ยนชื่อรายการ; `/shopping` ส่งต่อไป `/purchase`
- [ ] **Step 2: รัน** `npx playwright test e2e/ingredients.spec.ts` ล้ม
- [ ] **Step 3: สร้างหน้าและคอมโพเนนต์** ตามสเปก 5.2 (ฟอร์มสองช่อง ติ๊ก/ปลดติ๊ก อัปเดต `ticked`/`ticked_at` ตรง ลบแถวที่ `ingredient_id` เป็น null ตรง ส่วนที่มีวัตถุดิบใช้ `archive_item`) เปลี่ยนชื่อผ่าน `rename_item` ข้อความผิดพลาดผ่าน `errorMessage`
- [ ] **Step 4: รัน** `npx playwright test e2e/ingredients.spec.ts` ผ่าน
- [ ] **Step 5: Commit (เสนอข้อความ)** `feat: buy list page, 5-item nav, remove old shopping and history pages`

### Task 6: หน้าซื้อจริง

**Files:**
- Create: `src/app/(app)/purchase/page.tsx`, `src/components/purchase-card.tsx`, `e2e/purchase.spec.ts`

**Interfaces:**
- Consumes: `PurchaseDraft`, `validatePurchase`, `unitCostPerBase`, `checkIn`, `loadDrafts/saveDrafts/newDraft`, view `ingredient_last_purchase`, `UnitNameField`, `UNIT_ORDER`
- Produces: หน้า `/purchase` ตามสเปก 5.3

- [ ] **Step 1: เขียน e2e ที่ล้มก่อน** ใช้ตัวอย่างของเจ้าของร้าน: เตรียมรายการ "ไข่ไก่" แล้วเลือกที่ดรอปดาวจะเกิดการ์ด กดการ์ดเห็นช่องครบตามสเปก; กรอก แผง / 1 / 30 / ฟอง / 120 / 14 → ช่องต้นทุนต่อหน่วยฐานแสดง 4 (อ่านอย่างเดียว); กด นำเข้าคลัง → toast การ์ดหาย รายการในหน้าวัตถุดิบถูกติ๊ก และหน้า `/pantry` เห็น 30 ฟอง; ซื้อซ้ำไข่ไก่: หน่วยฐานเป็นอ่านอย่างเดียว (ฟอง) ตัวคูณเปลี่ยนเป็น 10 ได้ เติมหน่วยซื้อและตัวคูณจากการซื้อล่าสุด; กรอกไม่ครบแล้วกดนำเข้า ขึ้นข้อความไทยที่ช่องนั้น; รีเฟรชหน้าฉบับร่างยังอยู่; ติ๊ก "ของที่มีอยู่แล้ว" แล้วนำเข้าสำเร็จ
- [ ] **Step 2: รัน** `npx playwright test e2e/purchase.spec.ts` ล้ม
- [ ] **Step 3: สร้างหน้าและการ์ด** ตามสเปก 5.3 ปิดปุ่มระหว่างกำลังส่ง ใช้ `requestId` ของฉบับร่างเป็น `p_request_id` และลบการ์ดเมื่อสำเร็จเท่านั้น ลำดับดรอปดาว: รายการที่ยังไม่ติ๊กก่อน ไม่มีหน้าจอสร้างรายการใหม่ในหน้านี้
- [ ] **Step 4: รัน** `npx playwright test e2e/purchase.spec.ts` ผ่าน
- [ ] **Step 5: Commit (เสนอข้อความ)** `feat: purchase page that checks in per card`

### Task 7: หน้าคลัง (การ์ดสองแท็บ)

**Files:**
- Modify: `src/app/(app)/pantry/page.tsx`, `e2e/pantry.spec.ts`
- Create: `src/components/pantry-card.tsx`
- Modify: `src/components/lot-actions.tsx` (ปรับฟอร์มเพิ่มยอดและปรับยอดให้ตรงสเปก: เพิ่มยอดกรอก "อีกกี่วันหมดอายุ" แล้วแปลงเป็นวันที่ด้วย `expiresOnFromDays`)

**Interfaces:**
- Consumes: `daysLeft`, `expiresOnFromDays`, `formatQty`, RPC `add_opening_stock(uuid, numeric, numeric, date, text)`, `adjust_stock(uuid, numeric, numeric, date)`, `discard_lot(uuid)` (ลายเซ็นเดิม), view `ingredient_stock`, ตาราง `lots`, `ingredients`
- Produces: หน้า `/pantry` ตามสเปก 5.4

- [ ] **Step 1: เขียน e2e ที่ล้มก่อน**: หลังนำเข้าไข่ไก่ (seed ผ่านฟังก์ชันใน `e2e/support/seed.ts`) การ์ดแสดง "30 ฟอง" วันหมดอายุที่ถูกต้องและจำนวนวันที่เหลือ; การ์ดเรียงตามวันหมดอายุที่ใกล้สุดก่อน ไม่มีวันหมดอายุไว้ท้าย; แท็บ เพิ่มจำนวนคงเหลือ เพิ่ม 10 ฟอง ต้นทุน 5 แล้วการ์ดเป็น 40 ฟอง ไม่กรอกต้นทุนแล้วขึ้นข้อความไทย; แท็บ รายการ มีรอบที่ซื้อ ปุ่ม ตัดทิ้ง (ConfirmDialog → ResultDialog) ปุ่ม ปรับยอดตามการนับ และการตั้งค่าเตือนที่บันทึกแล้วมีผลกับหน้าหลัก; รอบที่หมดอายุแล้วแสดงป้ายเตือน
- [ ] **Step 2: รัน** `npx playwright test e2e/pantry.spec.ts` ล้ม
- [ ] **Step 3: เขียนหน้าและการ์ด** โหลดข้อมูลด้วยรูปแบบเดิมของหน้า (วัตถุดิบ รอบที่ `qty_remaining > 0` และ `ingredient_stock`) ตั้งค่าเตือนบันทึกที่ตาราง `ingredients` ตรง (`reorder_point`, `expiry_warn_days`)
- [ ] **Step 4: รัน** `npx playwright test e2e/pantry.spec.ts` ผ่าน
- [ ] **Step 5: Commit (เสนอข้อความ)** `feat: pantry cards with list and add-stock tabs`

### Task 8: หน้ารายการอาหาร (สูตร การทำ ประวัติ)

**Files:**
- Modify: `src/app/(app)/menus/page.tsx`, `src/components/menu-form.tsx`, `src/components/cook-dialog.tsx`, `e2e/menus.spec.ts`
- Create: `src/components/menu-card.tsx`

**Interfaces:**
- Consumes: `save_menu(p_menu_id, p_name, p_batch_size, p_items)`, `record_cooking`, `cancel_cooking`, `menu_shortage`, view `menu_availability`, `estimateMenuCost` ที่รองรับ `batch_size`
- Produces: หน้า `/menus` ตามสเปก 5.5 ดรอปดาววัตถุดิบในสูตรมาจากวัตถุดิบที่เคยนำเข้าคลังและยังไม่ archive หน่วยในป้ายช่องจำนวนขึ้นหลังเลือกวัตถุดิบ

- [ ] **Step 1: เขียน e2e ที่ล้มก่อน**: สร้าง "ไข่เจียว" (สูตรนี้ทำได้ 1 จาน) ใช้ไข่ไก่ 2 ฟอง การ์ดแสดง "ทำได้ 15 จาน" เมื่อมี 30 ฟอง; กด ทำ 1 จาน → คลังเหลือ 28 ฟอง ประวัติใต้การ์ดแสดงแถวสถานะ ทำแล้ว ต้นทุน 8; ยกเลิกบันทึก (ConfirmDialog → ResultDialog) คลังกลับเป็น 30 ฟอง และแถวเป็น ยกเลิก; ของไม่พอ ขึ้นรายการที่ขาดและไม่ตัดของ; สูตรที่ทำได้ 3 จานต่อชุด ใช้ไข่ 1 ฟอง ทำ 3 จานตัด 1 ฟอง; แก้สูตรแล้วการทำครั้งใหม่ใช้ปริมาณใหม่ แต่แถวประวัติเดิมไม่เปลี่ยน; ไม่มีเมนู "ประวัติทำอาหาร" ในแถบเมนู
- [ ] **Step 2: รัน** `npx playwright test e2e/menus.spec.ts` ล้ม
- [ ] **Step 3: เขียนหน้าและคอมโพเนนต์** ประวัติแสดง 5 รายการล่าสุดต่อเมนู กดดูทั้งหมดได้ ต้นทุนประมาณต่อจานใช้ `estimateMenuCost` ที่หาร `batch_size`
- [ ] **Step 4: รัน** `npx playwright test e2e/menus.spec.ts` ผ่าน
- [ ] **Step 5: Commit (เสนอข้อความ)** `feat: menus page with batch size, cooking and per-menu history`

### Task 9: หน้าหลัก

**Files:**
- Modify: `src/app/(app)/page.tsx`, `e2e/home.spec.ts`

**Interfaces:**
- Consumes: view `alert_expiring`, `alert_low_stock`, ตาราง `buy_list_items` (ปลดติ๊ก)
- Produces: หน้า `/` มีสองกลุ่มเท่านั้น ใกล้หมดอายุ และ ของใกล้หมด ปุ่ม ต้องซื้อ ที่ปลดติ๊กรายการของวัตถุดิบนั้น (รายการที่ยังไม่ติ๊กขึ้นข้อความ อยู่ในรายการซื้อแล้ว) ไม่มีส่วนประวัติทำอาหาร

- [ ] **Step 1: เขียน e2e ที่ล้มก่อน**: ไม่มีหัวข้อ ประวัติทำอาหารล่าสุด; วัตถุดิบที่เหลือต่ำกว่าจุดสั่งซื้อซ้ำขึ้นใน ของใกล้หมด; กด ต้องซื้อ แล้วหน้าวัตถุดิบเห็นรายการนั้นไม่ติ๊ก และปุ่มเปลี่ยนเป็น อยู่ในรายการซื้อแล้ว; รอบที่ใกล้หมดอายุขึ้นพร้อมจำนวนวัน (0 วัน = หมดอายุวันนี้)
- [ ] **Step 2: รัน** `npx playwright test e2e/home.spec.ts` ล้ม
- [ ] **Step 3: แก้หน้าตามสเปก 5.1**
- [ ] **Step 4: รัน** `npx playwright test e2e/home.spec.ts` ผ่าน
- [ ] **Step 5: Commit (เสนอข้อความ)** `feat: home shows alerts only; need-to-buy un-ticks the list item`

### Task 10: เอกสาร สแกนภาษา และตรวจทั้งระบบ

**Files:**
- Modify: `e2e/support/seed.ts` (รายการตารางที่ล้าง: เอา `shopping_items`, `purchase_units` ออก เพิ่ม `buy_list_items` ก่อน `ingredients`), `e2e/language-scan.spec.ts` (หน้าที่สแกน: `/`, `/ingredients`, `/purchase`, `/pantry`, `/menus` พร้อมสถานะที่เปิดฟอร์ม/การ์ด), `docs/superpowers/specs/2026-11-27-inven2food-design.md`, `docs/superpowers/specs/2026-11-27-inven2food-system-design.md`, `CLAUDE.md`, `README.md`
- Create: `docs/user-guide.md` (ภาษาไทย เขียนใหม่ตามหน้าจอจริงหลังเดินตามด้วยเบราว์เซอร์)

**Interfaces:** Consumes: ทุกหน้าจาก Task 5–9

- [ ] **Step 1: ปรับ `seed.ts` และ `language-scan.spec.ts`** แล้วรัน `npm run test:e2e` ต้องผ่านทุกไฟล์ (รวมสแกนไม่พบตัวอักษรละติน)
- [ ] **Step 2: แก้เอกสารออกแบบเดิมสองฉบับ** ให้ตรงสเปกฉบับใหม่ (หน้าจอ ตารางข้อมูล ตารางศัพท์ภาคผนวก ก. เพิ่ม "ซื้อจริง" และชื่อหน้าแบบสั้น) แก้ `CLAUDE.md` (ส่วนสถานะ และกติกา "เพิ่มรายการซื้อของผ่าน `addShoppingItems`" ที่เลิกใช้ ตารางข้อมูลและหน้าจอ) และ `README.md` (แนวคิด 4 ส่วน ชื่อหน้า คำสั่ง)
- [ ] **Step 3: ตรวจทั้งระบบ** รัน `npm run lint`, `npm test`, `npm run test:db`, `npm run test:e2e`, `npm run build` ทั้งหมดต้องผ่าน จากนั้นรัน `npm run db:reset` แล้วเดินตามเส้นทางตัวอย่างของเจ้าของร้านในเบราว์เซอร์จริง (เพิ่มรายการ → ซื้อจริง → คลัง 30 ฟอง → ทำ 1 จาน → 28 ฟอง → ยกเลิก → 30 ฟอง) และจดผลในรายงาน
- [ ] **Step 4: เขียน `docs/user-guide.md`** ตามขั้นตอนที่เดินจริง ใช้คำตามภาคผนวก ก. ภาษาไทยล้วน
- [ ] **Step 5: Commit (เสนอข้อความ)** `docs: update design docs, README and user guide for the revised flow`

หลังจบ Task 10 ให้แจ้งเจ้าของร้านว่า migration `0010`–`0012` ยังไม่ได้ `db push` ขึ้นคลาวด์ และการนำขึ้นต้องทำตาม `docs/deploy.md` ขั้นที่ 2.3 (สำรองข้อมูลก่อน และล้างข้อมูลทดสอบบนคลาวด์ตามที่เจ้าของร้านสั่ง)
