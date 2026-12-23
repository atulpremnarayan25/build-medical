# Graph Report - build-medical  (2026-11-06)

## Corpus Check
- 320 files · ~250,039 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 12 file(s) not represented in the graph (top: (none) 6, .example 2, .sarif 1)

## Summary
- 1409 nodes · 3372 edges · 92 communities (65 shown, 27 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 54 edges (avg confidence: 0.9)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `3848c5f2`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- types/index.ts
- billing/engine.ts
- Purchase
- errorResponse
- Task List: Oracle Cloud Free Tier Deployment for MedStock ERP
- Batch
- routes/sales/+page.svelte
- devDependencies
- purchases/new/+page.svelte
- Sale
- Product
- 3. Phased Implementation Roadmap
- src_lib_server_billing_engine_calculatesalequotes
- package.json
- suppliers/[id]/+page.svelte
- svelte
- Customer
- Broken Function Level Authorization in /api/sync/push Allows Arbitrary Database Manipulation
- backup/engine.ts
- MedStock ERP — Oracle Cloud Infrastructure (OCI) Deployment Guide
- logSyncOutbox
- Broken Function Level Authorization in /api/sync/pull Exposes Sync Outbox Records
- appStore.svelte.ts
- formatters.ts
- compilerOptions
- MedStock ERP Project
- Task List
- returns/+page.svelte
- Product Requirements Document
- scripts
- 6.2 Complete Table-by-Table Reference
- Software Requirements Specification
- CVE-2026-92708 in devalue 5.9.1 (Process Memory Disclosure)
- paymentService.ts
- Implementation Plan
- eslint.config.js
- MedStock ERP — Technical & Domain Architecture Guide (`explain.md`)
- 2. Operating Context & Domain Foundations (The "WHY")
- dependencies
- 3. System Architecture & Deployment Topology (The "HOW")
- sales/new/+page.svelte
- batches Table
- Technical Requirements Document
- Layered Frontend Architecture
- The Clinical Console Design System
- Dashboard View (1366px)
- UI/UX Specification
- pairing.ts
- Sub-Second Speed Principle
- prettier.config.js
- Sidebar Navigation
- app.d.ts
- Dark Mode Support
- sv
- toastStore.svelte.ts
- @reticlehq/browser
- api-scaffold.sh
- Low-End Hardware Target
- Purchase GRN Flow
- Sales Return Flow
- audit_log Table
- NUMERIC for Money/Quantity
- returns / return_items Tables
- UUID Primary Keys Convention
- Idempotency-Key Header
- Graphify Knowledge Graph
- Flat Hairline Rule
- Tabular Money Rule
- Zero Compliance Compromise Principle
- Svelte Logo Favicon
- 5. Codebase Layering & Strict Separation of Concerns
- 8. UI/UX Ergonomics & "The Clinical Console" Design System
- 1. Executive Summary & High-Level Purpose
- 4. Technology Stack & Architectural Guardrails
- services/index.ts
- schema.ts
- common/index.ts
- khataLedger.spec.ts
- gstin.ts
- start-store-server.sh
- customers/[id]/+page.svelte
- rum.ts
- logout/+page.server.ts
- barcodeScanner.ts
- overrides
- vite.config.ts
- drizzle-kit
- dealScheme.ts

## God Nodes (most connected - your core abstractions)
1. `errorResponse()` - 92 edges
2. `jsonResponse()` - 80 edges
3. `drizzle-orm` - 61 edges
4. `db` - 58 edges
5. `@sveltejs/kit` - 40 edges
6. `logSyncOutbox()` - 38 edges
7. `storesTable` - 30 edges
8. `productsTable` - 29 edges
9. `Sale` - 29 edges
10. `vitest` - 27 edges

## Surprising Connections (you probably didn't know these)
- `Phase 2: Backend Repositories & API Tenant Hardening` --references--> `loadContext()`  [INFERRED]
  tasks/multi-tenant-plan.md → src/lib/server/billing/engine.ts
- `2.3 Indian GST Tax Architecture (HSN, CGST, SGST, IGST)` --references--> `roundToRupee()`  [INFERRED]
  explain.md → src/lib/utils/money.ts
- `Rules Enforced by `allocateFefo`:` --references--> `allocateFefo()`  [INFERRED]
  explain.md → src/lib/server/billing/fefo.ts
- `Phase 3: Sync Engine Store-Scoping (Store PC ↔ Cloud)` --references--> `logSyncOutbox()`  [INFERRED]
  tasks/multi-tenant-plan.md → src/lib/server/db/sync/outbox.ts
- `5.2 Client Services vs. Server Services Disambiguation` --references--> `DbProductRepository`  [INFERRED]
  explain.md → src/lib/server/repositories/productRepository.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **MedStock ERP UI Screens** — screenshots_dashboard_1366_dashboard_view, screenshots_dashboard_1920_dashboard_view, screenshots_new_product_1366_product_form, screenshots_purchase_failure_purchase_entry [EXTRACTED 0.95]
- **MedERP Documentation Suite** — build_med_plans_01_prd, build_med_plans_02_srs, build_med_plans_03_trd, build_med_plans_04_app_flows, build_med_plans_05_uiux_spec, build_med_plans_06_backend_schema, build_med_plans_07_api_spec, build_med_plans_08_implementation_plan [EXTRACTED 1.00]
- **FEFO Billing and Stock Management System** — agents_fefo, build_med_plans_06_batches_table, build_med_plans_06_batch_stock_events_table, build_med_plans_07_sales_quote_endpoint, build_med_plans_04_retail_sale_flow [INFERRED 0.85]
- **Store Server Sync Architecture** — build_med_plans_03_store_server_model, build_med_plans_03_outbox_sync, build_med_plans_03_delta_stock_reconciliation, build_med_plans_06_sync_outbox_table, build_med_plans_07_sync_api [INFERRED 0.85]

## Communities (92 total, 27 thin omitted)

### Community 0 - "types/index.ts"
Cohesion: 0.12
Nodes (25): AppState, BusinessInfo, SyncStatus, Theme, PaymentType, CreatePurchaseItemInput, PurchaseItem, PurchaseStatus (+17 more)

### Community 1 - "billing/engine.ts"
Cohesion: 0.07
Nodes (52): 7.1 Sub-Second POS Sale Finalization (`finalizeSale`), 7.2 Pure FEFO Allocation Algorithm (`allocateFefo`), 7.3 Exact Financial Math & Rounding Engine (`money.ts` & `gst.ts`), 7.4 Append-Only Stock Movements (`batch_stock_events`), 7.5 Sales & Purchase Returns (`returns.ts`), 7.6 Dual-Party Khata Ledger Balancing, 7. Core Workflows & Algorithmic Engines, Detailed Transaction Steps: (+44 more)

### Community 2 - "Purchase"
Cohesion: 0.15
Nodes (7): PurchaseRepository, DbPurchaseRepository, mapPurchaseRow(), createPurchaseService(), CreatePurchaseInput, Purchase, PaymentStatus

### Community 3 - "errorResponse"
Cohesion: 0.05
Nodes (83): ref_types, ref_types_js, errorResponse(), jsonResponse(), EngineLineInput, SaleInput, batchRepo, customerRepo (+75 more)

### Community 4 - "Task List: Oracle Cloud Free Tier Deployment for MedStock ERP"
Cohesion: 0.06
Nodes (30): Checkpoint: Cloud Infrastructure & Connectivity Ready, Checkpoint: Codebase Build Ready, Checkpoint: Container Orchestration Ready, Checkpoint: Host Environment Ready, Checkpoint: Production Complete & Resilient, Checkpoint: System Live & Functioning, Phase 1: Codebase Preparation for Node/Linux Production Build, Phase 2: Production Containerization & Orchestration Assets (+22 more)

### Community 5 - "Batch"
Cohesion: 0.16
Nodes (8): BatchRepository, mapToBatch(), computeBatchStatus(), DbBatchRepository, createBatchService(), Batch, BatchStatus, CreateBatchInput

### Community 6 - "routes/sales/+page.svelte"
Cohesion: 0.07
Nodes (24): filteredCustomers, paginatedCustomers, totalOutstanding, totalPages, filteredProducts, h1Products, paginatedProducts, totalPages (+16 more)

### Community 7 - "devDependencies"
Cohesion: 0.06
Nodes (31): devDependencies, drizzle-kit, eslint, eslint-config-prettier, @eslint/js, eslint-plugin-svelte, globals, @playwright/test (+23 more)

### Community 8 - "purchases/new/+page.svelte"
Cohesion: 0.09
Nodes (20): addToast(), generateId(), removeToast(), sendWhatsAppStatement(), cyclePaymentType(), discountTotal, discountTotalPaise, focusSupplier() (+12 more)

### Community 9 - "Sale"
Cohesion: 0.08
Nodes (18): Assumptions, Broken Function Level Authorization and IDOR in /api/sales/[id]/cancel, Code Analysis, Counterevidence, Description, Evidence, Fix Verification, Impact (+10 more)

### Community 10 - "Product"
Cohesion: 0.17
Nodes (6): ProductRepository, mapToProduct(), DbProductRepository, createProductService(), CreateProductInput, Product

### Community 11 - "3. Phased Implementation Roadmap"
Cohesion: 0.09
Nodes (22): 1. Executive Diagnosis: Why the Current Build is Not Commercial-Grade, 2.1 The Ergonomic 65/35 POS Screen Division, 2.2 Global Keyboard Ergonomics Matrix, 2.3 Visual Design Tokens & Clinical Styling System, 2. Target UI/UX Architecture: "The Clinical Console v2", 3. Phased Implementation Roadmap, 4. Immediate Next Steps & Execution Order, Detailed Tasks: (+14 more)

### Community 13 - "package.json"
Cohesion: 0.08
Nodes (24): name, private, type, version, bcryptjs, @lucide/svelte, @playwright/test, postgres (+16 more)

### Community 14 - "suppliers/[id]/+page.svelte"
Cohesion: 0.12
Nodes (9): formatDate(), exportCSV(), exportToCSV(), exportLedgerCsv(), getVoucherLabel(), handleSave(), now, sendWhatsAppStatement() (+1 more)

### Community 15 - "svelte"
Cohesion: 0.09
Nodes (7): src_lib_assets_favicon, badge(), children(), handleKeydown(), ./$types, ./$types, svelte

### Community 16 - "Customer"
Cohesion: 0.18
Nodes (6): CustomerRepository, mapToCustomer(), DbCustomerRepository, createCustomerService(), CreateCustomerInput, Customer

### Community 17 - "Broken Function Level Authorization in /api/sync/push Allows Arbitrary Database Manipulation"
Cohesion: 0.05
Nodes (40): 1. Broken Function Level Authorization in `/api/sync/push` (vuln-0002), 2. Broken Function Level Authorization & IDOR in `/api/sales/[id]/cancel` (vuln-0001), 3. Broken Function Level Authorization in `/api/sync/pull` (vuln-0003), 4. Transitive Dependency CVE in `devalue@5.9.1` (vuln-0004), Assessed Surfaces Confirmed Safe, Attack Chaining, Attack Chaining Scenario, Business Impact (+32 more)

### Community 18 - "backup/engine.ts"
Cohesion: 0.07
Nodes (29): better-sqlite3, ref_child_process, dotenv, ref_fs, ref_path, ref_src_lib_mock_data_customers_js, ref_src_lib_mock_data_purchases_js, ref_src_lib_mock_data_sales_js (+21 more)

### Community 19 - "MedStock ERP — Oracle Cloud Infrastructure (OCI) Deployment Guide"
Cohesion: 0.10
Nodes (19): 1. OCI Cloud Console Setup, 2. DNS Configuration, 3. Server Initialization & Hardening (SSH into VM), 4. Deploying MedStock ERP, 5. First-Time Registration & Verification, 6. Automated Maintenance & Backups, MedStock ERP — Oracle Cloud Infrastructure (OCI) Deployment Guide, Step 1.1: Create an Always Free Compute Instance (+11 more)

### Community 20 - "logSyncOutbox"
Cohesion: 0.09
Nodes (20): SupplierRepository, mapToSupplier(), logSyncOutbox(), DbSupplierRepository, CreateSupplierInput, Supplier, Architecture Decisions, Checkpoint 1: Schema Integrity Verified (+12 more)

### Community 21 - "Broken Function Level Authorization in /api/sync/pull Exposes Sync Outbox Records"
Cohesion: 0.15
Nodes (12): Assumptions, Broken Function Level Authorization in /api/sync/pull Exposes Sync Outbox Records, Code Analysis, Counterevidence, Description, Evidence, Fix Verification, Impact (+4 more)

### Community 22 - "appStore.svelte.ts"
Cohesion: 0.10
Nodes (10): applyTheme(), lastSyncAt, pendingChanges, setTheme(), sidebarCollapsed, sidebarOpen, syncStatus, theme (+2 more)

### Community 24 - "compilerOptions"
Cohesion: 0.14
Nodes (13): ./.svelte-kit/tsconfig.json, compilerOptions, allowJs, checkJs, esModuleInterop, forceConsistentCasingInFileNames, moduleResolution, resolveJsonModule (+5 more)

### Community 25 - "MedStock ERP Project"
Cohesion: 0.15
Nodes (15): FEFO (First Expiry First Out), GST Tax Calculations, MedStock ERP Project, SvelteKit Framework, Tailwind CSS, Tauri Desktop Shell, MedERP Working Name, POST /sales/quote Endpoint (+7 more)

### Community 26 - "Task List"
Cohesion: 0.11
Nodes (17): Architecture Decisions, Checkpoint: Cloud Infrastructure & Connectivity Ready, Checkpoint: Codebase Build Ready, Checkpoint: Container Orchestration Ready, Checkpoint: Host Environment Ready, Checkpoint: Production Complete & Resilient, Checkpoint: System Live & Functioning, Implementation Plan: Deploying MedStock ERP to Oracle Cloud Free Tier (+9 more)

### Community 27 - "returns/+page.svelte"
Cohesion: 0.17
Nodes (9): filteredReturns, loading, purchaseReturns, purchaseReturnsVal, salesReturns, salesReturnsVal, searchQuery, totalCount (+1 more)

### Community 28 - "Product Requirements Document"
Cohesion: 0.18
Nodes (11): Biller/Counter Staff Persona, Khata Credit Ledger, Owner/Admin Persona, Product Requirements Document, Store Server (Local Primary), Store Server Deployment Model, Wholesale Sale Flow, customers Table (+3 more)

### Community 29 - "scripts"
Cohesion: 0.14
Nodes (14): scripts, backup, build, check, check:watch, dev, format, lint (+6 more)

### Community 30 - "6.2 Complete Table-by-Table Reference"
Cohesion: 0.12
Nodes (17): 10. `purchases` & `purchase_items`, 11. `sales` & `sale_items`, 12. `payments`, 13. `returns` & `return_items`, 14. `invoice_sequences`, 15. `audit_log`, 16. `sync_outbox`, 1. `stores` (+9 more)

### Community 31 - "Software Requirements Specification"
Cohesion: 0.27
Nodes (10): Documentation Set Index, Multi-Device Concurrent Billing, Role-Based Access Control, Software Requirements Specification, App Flow Document, Backend Schema Document, API Specification, REST API Contract (+2 more)

### Community 32 - "CVE-2026-92708 in devalue 5.9.1 (Process Memory Disclosure)"
Cohesion: 0.22
Nodes (8): Assumptions, Contextual CVSS, CVE-2026-92708 in devalue 5.9.1 (Process Memory Disclosure), Description, Evidence, Impact, Remediation, Technical Analysis

### Community 33 - "paymentService.ts"
Cohesion: 0.18
Nodes (6): PaymentRepository, DbPaymentRepository, createPaymentService(), createSupplierService(), CreatePaymentInput, Payment

### Community 34 - "Implementation Plan"
Cohesion: 0.22
Nodes (9): Ballia Store (Target Deployment), Sync Engine Module, Outbox Sync Pattern, Sync Reconnection Flow, sync_outbox Table, Implementation Plan, Phase 0: Frontend Foundation (Complete), Phase 5: Sync Engine (+1 more)

### Community 35 - "eslint.config.js"
Cohesion: 0.22
Nodes (8): gitignorePath, eslint, eslint-config-prettier, @eslint/js, eslint-plugin-svelte, globals, ref_node_path, typescript-eslint

### Community 36 - "MedStock ERP — Technical & Domain Architecture Guide (`explain.md`)"
Cohesion: 0.22
Nodes (8): 10. Directory Structure & File Inventory, 11. Local LLM Operational Guide & Rules of Thumb, 1. Orientation & Search Strategy, 2. Implementation Rules, 6.1 Global Schema Conventions & Sync Columns, 6. Exhaustive Database Schema (PostgreSQL + Drizzle ORM), 9. Authentication, Sessions & Security Boundary, MedStock ERP — Technical & Domain Architecture Guide (`explain.md`)

### Community 37 - "2. Operating Context & Domain Foundations (The "WHY")"
Cohesion: 0.33
Nodes (6): 2.1 Indian Pharmaceutical Regulatory Framework (Schedule H/H1/X & Rule 65), 2.2 FEFO vs. FIFO Inventory Management, 2.3 Indian GST Tax Architecture (HSN, CGST, SGST, IGST), 2.4 Pharmaceutical Multi-Tier Pricing (MRP, PTR, PTS, Unit Packaging), 2.5 The B2B Khata (Credit Ledger) System, 2. Operating Context & Domain Foundations (The "WHY")

### Community 38 - "dependencies"
Cohesion: 0.22
Nodes (9): dependencies, bcryptjs, better-sqlite3, dotenv, drizzle-orm, @lucide/svelte, postgres, qrcode (+1 more)

### Community 39 - "3. System Architecture & Deployment Topology (The "HOW")"
Cohesion: 0.33
Nodes (6): 3.1 The Store Server Model (Local Primary + Cloud Replica), 3.2 Offline-First LAN Operation vs. Internet Disruption, 3.3 Transactional Outbox Sync Engine, 3.4 Conflict Resolution & Delta-Based Stock Reconciliation, 3.5 Non-Colliding Distributed Invoice Numbering, 3. System Architecture & Deployment Topology (The "HOW")

### Community 41 - "batches Table"
Cohesion: 0.29
Nodes (7): Batch-Level Stock Tracking, Delta-Based Stock Reconciliation, batch_stock_events Table, batches Table, products Table, stores Table, users Table

### Community 42 - "Technical Requirements Document"
Cohesion: 0.29
Nodes (7): Invoice Numbering Strategy, Node.js TypeScript Backend, Optimistic Concurrency Control, PostgreSQL Database, Technical Requirements Document, invoice_sequences Table, Docker Compose PostgreSQL Service

### Community 43 - "Layered Frontend Architecture"
Cohesion: 0.53
Nodes (6): Layered Frontend Architecture, Mock Data Layer, Repository Layer (Interfaces), Service Layer (Pure TypeScript), State Layer (Svelte 5 Runes), UI Layer (Svelte Components)

### Community 44 - "The Clinical Console Design System"
Cohesion: 0.33
Nodes (6): The Clinical Console Design System, Clinical Teal Primary Color, POS Grid Layout (65/35 Split), Schedule H1 Narcotic Violet, Statutory Violet Rule, Schedule H/H1/X Drug Compliance

### Community 45 - "Dashboard View (1366px)"
Cohesion: 0.40
Nodes (5): Dashboard View (1366px), KPI Summary Cards, Quick Actions Panel, Stock Alerts Panel, Dashboard View (1920px)

### Community 46 - "UI/UX Specification"
Cohesion: 0.50
Nodes (4): Retail Sale Flow, Billing / New Sale Screen, Dashboard Screen, UI/UX Specification

### Community 47 - "pairing.ts"
Cohesion: 0.31
Nodes (7): ref_os, qrcode, classifyInterface(), getNetworkTopology(), NetworkInterfaceInfo, NetworkTopology, load()

### Community 48 - "Sub-Second Speed Principle"
Cohesion: 0.67
Nodes (3): Keyboard-First Billing, Speed Over Polish Principle, Sub-Second Speed Principle

### Community 50 - "Sidebar Navigation"
Cohesion: 0.67
Nodes (3): Sidebar Navigation, New Product Form, Purchase Entry Form

### Community 54 - "sv"
Cohesion: 0.40
Nodes (4): Building, Creating a project, Developing, sv

### Community 55 - "toastStore.svelte.ts"
Cohesion: 0.17
Nodes (4): Toast, toasts, ToastType, DrugSchedule

### Community 74 - "5. Codebase Layering & Strict Separation of Concerns"
Cohesion: 0.50
Nodes (4): 5.1 The 4-Tier Layer Rule, 5.2 Client Services vs. Server Services Disambiguation, 5.3 Svelte 5 Runes State Architecture, 5. Codebase Layering & Strict Separation of Concerns

### Community 75 - "8. UI/UX Ergonomics & "The Clinical Console" Design System"
Cohesion: 0.50
Nodes (4): 8.1 Keyboard-First Ergonomics & Shortcuts, 8.2 Visual Palette & Status Semantics, 8.3 65/35 POS Screen Division, 8. UI/UX Ergonomics & "The Clinical Console" Design System

### Community 76 - "1. Executive Summary & High-Level Purpose"
Cohesion: 0.67
Nodes (3): 1. Executive Summary & High-Level Purpose, What it does:, Why generic POS / ERP software fails in this domain:

### Community 77 - "4. Technology Stack & Architectural Guardrails"
Cohesion: 0.67
Nodes (3): 4.1 Core Technologies, 4.2 Prohibited Technologies & Anti-Patterns, 4. Technology Stack & Architectural Guardrails

### Community 78 - "services/index.ts"
Cohesion: 0.17
Nodes (16): batchService, inventoryService, customerService, apiFetch(), FetchOptions, inFlightRequests, ledgerService, paymentService (+8 more)

### Community 79 - "schema.ts"
Cohesion: 0.05
Nodes (82): ref_app, ref_crypto, drizzle-orm, ref_env, @sveltejs/kit, uuid, vitest, isoDate() (+74 more)

### Community 80 - "common/index.ts"
Cohesion: 0.13
Nodes (5): filteredBatches, paginatedBatches, totalMrpValuation, totalPages, totalStockValuation

### Community 81 - "khataLedger.spec.ts"
Cohesion: 0.18
Nodes (6): LedgerRepository, DbLedgerRepository, createLedgerService(), CreateLedgerEntryInput, LedgerEntry, LedgerEntryType

### Community 82 - "gstin.ts"
Cohesion: 0.48
Nodes (5): checkLicenseExpiry(), extractPanFromGstin(), extractStateCode(), getStateNameByCode(), GST_STATE_MAP

### Community 84 - "customers/[id]/+page.svelte"
Cohesion: 0.16
Nodes (5): exportLedgerCsv(), getVoucherLabel(), handleSave(), now, totalCredit

### Community 85 - "rum.ts"
Cohesion: 0.27
Nodes (5): MetricRating, PerformanceMetrics, rateMetric(), rum, RumTracker

### Community 86 - "logout/+page.server.ts"
Cohesion: 0.60
Nodes (4): invalidateSession(), actions, clearSession(), load()

### Community 87 - "barcodeScanner.ts"
Cohesion: 0.47
Nodes (3): BarcodeScannerKeyEvent, BarcodeScannerOptions, createBarcodeScannerHandler()

### Community 88 - "overrides"
Cohesion: 0.67
Nodes (3): overrides, cookie, devalue

### Community 89 - "vite.config.ts"
Cohesion: 0.50
Nodes (3): @reticlehq/vite-plugin, @sveltejs/adapter-node, @tailwindcss/vite

### Community 91 - "dealScheme.ts"
Cohesion: 0.70
Nodes (3): calculateDeal(), DealCalculation, parseDealString()

## Knowledge Gaps
- **450 isolated node(s):** `gitignorePath`, `name`, `private`, `version`, `type` (+445 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 598 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **27 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `drizzle-orm` connect `schema.ts` to `billing/engine.ts`, `errorResponse`, `package.json`, `pairing.ts`, `backup/engine.ts`?**
  _High betweenness centrality (0.069) - this node is a cross-community bridge._
- **Why does `logSyncOutbox()` connect `logSyncOutbox` to `billing/engine.ts`, `paymentService.ts`, `Purchase`, `errorResponse`, `Batch`, `Sale`, `Product`, `schema.ts`, `Customer`?**
  _High betweenness centrality (0.067) - this node is a cross-community bridge._
- **Why does `vitest` connect `schema.ts` to `billing/engine.ts`, `paymentService.ts`, `errorResponse`, `Purchase`, `Batch`, `Sale`, `package.json`, `khataLedger.spec.ts`, `gstin.ts`, `rum.ts`, `barcodeScanner.ts`, `vite.config.ts`, `dealScheme.ts`?**
  _High betweenness centrality (0.051) - this node is a cross-community bridge._
- **What connects `gitignorePath`, `name`, `private` to the rest of the system?**
  _450 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `types/index.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11586452762923351 - nodes in this community are weakly interconnected._
- **Should `billing/engine.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07033315705975675 - nodes in this community are weakly interconnected._
- **Should `errorResponse` be split into smaller, more focused modules?**
  _Cohesion score 0.05264516129032258 - nodes in this community are weakly interconnected._