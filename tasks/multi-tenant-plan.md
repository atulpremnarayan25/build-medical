# Implementation Plan: Multi-Tenant Architecture & E-Commerce Storefront Engine

## Overview

This plan establishes strict multi-tenant isolation across MedStock ERP so multiple independent medical stores (e.g., RK Medical, NP Pharma) can operate securely on the same Oracle Cloud backend. It resolves single-store schema collision vulnerabilities (barcodes, invoice numbers, sequences), eliminates hazardous "first-store" fallback leaks in repositories, enables store-scoped outbox synchronization, unlocks multi-store registration, and provides a unified headless e-commerce storefront API and web portal (`/shop/[storeSlug]`).

---

## Architecture Decisions

1. **Store Identity & Routing (`storeSlug`)**:
   - Unique alphanumeric slug (`slug`) in `storesTable` (e.g., `rk-meds`, `np-pharma`).
   - Serves as the public routing identifier for external sync pairing and customer-facing e-commerce storefront (`/shop/[storeSlug]`).
2. **Composite Uniqueness over Global Uniqueness**:
   - `barcode` scoped per `storeId` via composite `uniqueIndex('products_store_barcode_uq')`.
   - `invoiceNumber` scoped per `storeId` via composite `uniqueIndex('sales_store_invoice_uq')`.
   - `invoice_sequences` scoped per `(storeId, nodeId)` via composite `uniqueIndex('invoice_seq_store_node_uq')`.
3. **Strict Zero-Fallback Tenant Scoping in Repositories**:
   - Eliminated hazardous `const [firstStore] = select().from(storesTable).limit(1)`. Throws explicit `TENANT_REQUIRED` error in multi-tenant environments.
4. **Tenant-Isolated Sync Outbox**:
   - Added `storeId` to `sync_outboxTable` so local store servers only receive and apply events strictly scoped to their store.
5. **Unified Headless Storefront Architecture**:
   - Serves multi-tenant storefront engine at `/shop/[storeSlug]` and public API `/api/storefront/[storeSlug]/*` directly from the SvelteKit app.

---

## Phase-Wise Execution Plan

### Phase 1: Database Schema & Multi-Tenant Integrity

- [x] **Task 1.1: Add `slug` and store profile fields to `storesTable`**
  - Added `slug: text('slug').notNull().unique()`, `isActive`, `logoUrl`, `bannerUrl`, `description`, `invoicePrefix`.
  - Created migration script `scripts/migrate-multi-tenant.ts` and automated schema test `multiTenantSchema.test.ts`.
- [x] **Task 1.2: Scope `productsTable` barcode uniqueness to `storeId`**
  - Replaced global `products_barcode_uq` on barcode with composite `uniqueIndex('products_store_barcode_uq').on(t.storeId, t.barcode)`.
- [x] **Task 1.3: Scope `salesTable` invoice number uniqueness to `storeId`**
  - Replaced global unique constraint with composite `uniqueIndex('sales_store_invoice_uq').on(t.storeId, t.invoiceNumber)`.
- [x] **Task 1.4: Scope `invoiceSequencesTable` and `syncOutboxTable`**
  - Added composite unique index `(storeId, nodeId)` on `invoiceSequencesTable`.
  - Added `storeId: uuid('store_id').notNull().references(() => storesTable.id)` to `syncOutboxTable` with index on `(storeId, targetNode, sentAt)`.

### Checkpoint 1: Schema Integrity Verified

- [x] `multiTenantSchema.test.ts` passed verifying composite uniqueness and zero cross-store collisions.

---

### Phase 2: Backend Repositories & API Tenant Hardening

- [x] **Task 2.1: Audit & Harden `productRepository.ts`**
  - Enforced `storeId` across `getAll()`, `getById()`, and `search()`.
  - Removed first-store fallback in `create()`; throws `TENANT_REQUIRED`.
- [x] **Task 2.2: Audit & Harden `customerRepository.ts` & `supplierRepository.ts`**
  - Enforced `storeId` in `getAll()`, `search()`, and khata balance calculations.
  - Removed first-store fallback in `create()`; throws `TENANT_REQUIRED`.
- [x] **Task 2.3: Audit & Harden `saleRepository.ts`, `purchaseRepository.ts`, and `paymentRepository.ts`**
  - Scoped all list queries, history filters, party ledgers, and payments to `storeId`.
- [x] **Task 2.4: Harden Billing Engine & Invoice Sequencing**
  - Hardened `loadContext()` to reject products not belonging to current store.
  - Formatted invoice numbers with store prefix (`{store.invoicePrefix}-{sequence}`).
- [x] **Task 2.5: Fix Data Leak in API Routes**
  - Updated `/api/products`, `/api/customers`, `/api/suppliers`, `/api/sales`, `/api/purchases`, `/api/payments`, and all 8 `/api/reports/*` to filter strictly by `locals.user.storeId`.

### Checkpoint 2: Multi-Tenant Data Isolation Verified

- [x] `multiTenantRepositories.test.ts` passed verifying complete data isolation between Store A and Store B.

---

### Phase 3: Sync Engine Store-Scoping (Store PC ↔ Cloud)

- [x] **Task 3.1: Update `logSyncOutbox` to record `storeId`**
  - Originating `storeId` recorded on every outbox event.
- [x] **Task 3.2: Isolate `/api/sync/pull`**
  - Updated `GET /api/sync/pull` to require `locals.user.storeId` and scope query to `WHERE store_id = locals.user.storeId`.
- [x] **Task 3.3: Isolate `/api/sync/push`**
  - Added guards rejecting payloads attempting cross-tenant storeId spoofing, preventing cross-tenant LWW overwrites, and protecting `batch_stock_events` against foreign store batch tampering.

### Checkpoint 3: Sync Partitioning Verified

- [x] `multiTenantSync.test.ts` passed verifying Store RK cannot pull NP events and cannot push cross-tenant mutations.

---

### Phase 4: Multi-Store Onboarding & Settings UI

- [x] **Task 4.1: Multi-Store Registration Portal (`/register`)**
  - Removed single-store lock.
  - Added Pharmacy Name, Store Slug, Owner Name, Username, and Password fields with live preview.
  - Added slug and username uniqueness validation.
- [x] **Task 4.2: Settings UI Store Profile & E-Commerce Links (`/settings`)**
  - Added Store Slug, Storefront Description, and direct clickable storefront link badge to Settings UI.
  - Added slug conflict checks in `POST /api/settings`.

### Checkpoint 4: Self-Serve Store Onboarding Functional

- [x] `multiTenantOnboarding.test.ts` passed verifying independent registration of Store RK and Store NP without conflict.

---

### Phase 5: E-Commerce Storefront Engine (RK & NP Online Stores)

- [x] **Task 5.1: Public Storefront API (`/api/storefront/[storeSlug]/*`)**
  - `GET /api/storefront/[storeSlug]/info` — store profile and contact.
  - `GET /api/storefront/[storeSlug]/products` — catalog of in-stock items with pricing, category filter, and search.
  - `POST /api/storefront/[storeSlug]/orders` — creates retail sale with `online_pending` status, customer linkage, and inventory deduction.
- [x] **Task 5.2: Customer-Facing Storefront Web Interface (`/shop/[storeSlug]`)**
  - Mobile-first responsive e-commerce storefront for patients.
  - Medicine search, category pills, price & MRP discount badge, prescription-required flag.
  - Interactive shopping cart drawer, checkout modal, and WhatsApp order confirmation.
- [x] **Task 5.3: Counter Notification for Incoming Online Orders**
  - Display alert badge on cashier sales hub when online orders are pending fulfillment.
  - Quick filter for `online_pending` orders with direct invoice printing.

### Checkpoint 5: End-to-End Online-to-Offline Retail Loop

- [x] `multiTenantStorefront.test.ts` passed verifying catalog isolation, order placement, stock deduction, and cross-store order rejection.
