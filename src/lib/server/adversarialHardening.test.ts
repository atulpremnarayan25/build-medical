import { describe, it, expect, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { v4 as uuidv4 } from 'uuid';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from './db/index.js';
import {
	storesTable,
	usersTable,
	sessionsTable,
	settingsTable,
	suppliersTable,
	productsTable,
	batchesTable,
	purchasesTable,
	purchaseItemsTable,
	salesTable,
	auditLogTable,
	syncOutboxTable
} from './db/schema.js';
import { createBackup, restoreBackup } from './backup/engine.js';
import { processReturn, ReturnError } from './billing/returns.js';
import { createSession, validateSession } from './auth/index.js';
import { supplierService, ledgerService } from './servicesLocator.js';
import { DbPurchaseRepository } from './repositories/purchaseRepository.js';
import { GET as getGlobalSearch } from '../../routes/api/search/+server.js';
import { GET as getGstReport } from '../../routes/api/reports/gst/+server.js';
import { POST as postStoreAudit } from '../../routes/api/public/store-audit/+server.js';
import { actions as registerActions } from '../../routes/register/+page.server.js';

describe('Adversarial Hardening Regression Suite (Database, Backup, Returns, Search & Auth)', () => {
	const tmpBackupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mederp-backup-test-'));

	afterAll(() => {
		fs.rmSync(tmpBackupDir, { recursive: true, force: true });
	});

	it('normalizes db.execute() to support both iterable destructuring and .rows on PGlite', async () => {
		const res = await db.execute(sql`SELECT 42 AS answer`);
		const [first] = res as unknown as Array<{ answer: number }>;
		expect(Number(first?.answer)).toBe(42);
		expect(Number((res as unknown as { rows: Array<{ answer: number }> }).rows[0]?.answer)).toBe(
			42
		);
	});

	it('generates distinct default slugs when stores are inserted without explicit slug', async () => {
		const [s1] = await db.insert(storesTable).values({ name: 'Auto Slug Store 1' }).returning();
		const [s2] = await db.insert(storesTable).values({ name: 'Auto Slug Store 2' }).returning();
		expect(s1.slug).toBeTruthy();
		expect(s2.slug).toBeTruthy();
		expect(s1.slug).not.toBe(s2.slug);

		await db.delete(storesTable).where(inArray(storesTable.id, [s1.id, s2.id]));
	});

	it('recovers cleanly from failed PGlite restore (no 25P02 brick), excludes sessions, and round-trips JSONB primitives', async () => {
		const [store] = await db
			.insert(storesTable)
			.values({
				name: 'Backup Integrity Store',
				slug: `bkp-${uuidv4().slice(0, 8)}`,
				gstin: '09AABCU9603R1ZM'
			})
			.returning();

		const [user] = await db
			.insert(usersTable)
			.values({
				storeId: store.id,
				name: 'Backup Owner',
				username: `bkp_owner_${uuidv4().slice(0, 6)}`,
				passwordHash: 'hash',
				role: 'owner_admin',
				isActive: true
			})
			.returning();

		const secretSessionToken = await createSession(user.id);

		// Insert JSONB primitive values (string, number, boolean) that previously broke escapeSqlLiteral
		await db.insert(settingsTable).values([
			{ storeId: store.id, key: 'str_prim', value: 'INV-PREFIX' },
			{ storeId: store.id, key: 'num_prim', value: 30 },
			{ storeId: store.id, key: 'bool_prim', value: true }
		]);

		const bkp = await createBackup(tmpBackupDir);
		expect(bkp.success).toBe(true);

		// Verify 0600 permissions on POSIX and confirm bearer session token is excluded from dump
		const mode = fs.statSync(bkp.backup.path).mode & 0o777;
		expect(mode).toBe(0o600);
		const rawSql = zlib.gunzipSync(fs.readFileSync(bkp.backup.path)).toString('utf-8');
		expect(rawSql).not.toContain(secretSessionToken);

		// Attempt restoring a broken SQL dump inside BEGIN; and prove PGlite rolls back without 25P02 bricking
		const brokenPath = path.join(tmpBackupDir, 'medstock_backup_2026-01-01_0000.sql.gz');
		fs.writeFileSync(
			brokenPath,
			zlib.gzipSync(
				Buffer.from('BEGIN;\nINSERT INTO non_existent_table_xyz VALUES (1);\nCOMMIT;\n')
			)
		);
		await expect(restoreBackup(brokenPath, undefined, tmpBackupDir)).rejects.toThrow();

		// Server connection MUST remain healthy immediately after failed restore
		const [ping] = await db.execute(sql`SELECT 1 AS ok`);
		expect(Number((ping as unknown as { ok: number }).ok)).toBe(1);

		// Mutate setting, then restore valid backup and verify JSONB primitives round-trip intact
		await db
			.update(settingsTable)
			.set({ value: 'MUTATED' })
			.where(and(eq(settingsTable.storeId, store.id), eq(settingsTable.key, 'str_prim')));

		const restored = await restoreBackup(bkp.backup.path, undefined, tmpBackupDir);
		expect(restored.success).toBe(true);

		const restoredSettings = await db
			.select()
			.from(settingsTable)
			.where(eq(settingsTable.storeId, store.id));
		const byKey = new Map(restoredSettings.map((s) => [s.key, s.value]));
		expect(byKey.get('str_prim')).toBe('INV-PREFIX');
		expect(byKey.get('num_prim')).toBe(30);
		expect(byKey.get('bool_prim')).toBe(true);
	});

	it('prevents cross-tenant return oracle, reconciles payables/ledgers/GSTR-1 on opening-stock & multi-GRN returns', async () => {
		const [storeA] = await db
			.insert(storesTable)
			.values({
				name: 'Store Alpha UP',
				slug: `alpha-${uuidv4().slice(0, 8)}`,
				gstin: '09AABCA1111A1Z1' // State 09 (UP)
			})
			.returning();
		const [storeB] = await db
			.insert(storesTable)
			.values({
				name: 'Store Beta MH',
				slug: `beta-${uuidv4().slice(0, 8)}`,
				gstin: '27AABCB2222B1Z2'
			})
			.returning();

		const [adminA] = await db
			.insert(usersTable)
			.values({
				storeId: storeA.id,
				name: 'Admin A',
				username: `admin_a_${uuidv4().slice(0, 6)}`,
				passwordHash: 'hash',
				role: 'owner_admin',
				isActive: true
			})
			.returning();

		// Malformed UUID returns 400 INVALID_BATCH_ID, not 500
		await expect(
			processReturn(
				{
					returnType: 'purchase_return',
					reason: 'Bad UUID check',
					items: [{ batchId: 'not-a-uuid', quantity: 1, lineAmount: 10 }]
				},
				storeA.id,
				adminA.id
			)
		).rejects.toMatchObject({
			code: 'INVALID_BATCH_ID',
			status: 400
		} satisfies Partial<ReturnError>);

		// Cross-tenant batches must immediately fail with 403 FORBIDDEN (never 400 MULTIPLE_PURCHASES)
		const [prodB] = await db
			.insert(productsTable)
			.values({ storeId: storeB.id, name: 'Beta Drug', gstRate: '12' })
			.returning();
		const [suppB] = await db
			.insert(suppliersTable)
			.values({ storeId: storeB.id, name: 'Beta Supp' })
			.returning();
		const [purB1] = await db
			.insert(purchasesTable)
			.values({ storeId: storeB.id, supplierId: suppB.id, supplierInvoiceRef: 'B-1' })
			.returning();
		const [purB2] = await db
			.insert(purchasesTable)
			.values({ storeId: storeB.id, supplierId: suppB.id, supplierInvoiceRef: 'B-2' })
			.returning();
		const [batchB1] = await db
			.insert(batchesTable)
			.values({
				productId: prodB.id,
				batchNo: 'B1',
				expiryDate: '2028-01-01',
				quantityReceived: '10',
				quantityRemaining: '10',
				purchaseId: purB1.id
			})
			.returning();
		const [batchB2] = await db
			.insert(batchesTable)
			.values({
				productId: prodB.id,
				batchNo: 'B2',
				expiryDate: '2028-01-01',
				quantityReceived: '10',
				quantityRemaining: '10',
				purchaseId: purB2.id
			})
			.returning();

		await expect(
			processReturn(
				{
					returnType: 'purchase_return',
					reason: 'Cross-tenant probe',
					items: [
						{ batchId: batchB1.id, quantity: 1, lineAmount: 50 },
						{ batchId: batchB2.id, quantity: 1, lineAmount: 50 }
					]
				},
				storeA.id,
				adminA.id
			)
		).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 } satisfies Partial<ReturnError>);

		// Opening-stock purchase return (purchaseId = null, inter-state supplier GSTIN 27...)
		const [interStateSupplier] = await db
			.insert(suppliersTable)
			.values({
				storeId: storeA.id,
				name: 'Mumbai Pharma House',
				gstin: '27AABCM9999M1Z5', // State 27 (inter-state vs Store A's 09)
				openingBalance: '5000.00',
				outstandingBalance: '5000.00'
			})
			.returning();

		const [prodA] = await db
			.insert(productsTable)
			.values({
				storeId: storeA.id,
				name: 'Cefixime 200mg',
				hsnCode: '300420',
				gstRate: '12'
			})
			.returning();

		const [openingBatch] = await db
			.insert(batchesTable)
			.values({
				productId: prodA.id,
				batchNo: 'OPEN-EXP-01',
				expiryDate: '2027-02-01',
				mrp: '150.00',
				purchasePrice: '112.00',
				quantityReceived: '20',
				quantityRemaining: '20',
				supplierId: interStateSupplier.id,
				purchaseId: null
			})
			.returning();

		await processReturn(
			{
				returnType: 'purchase_return',
				reason: 'Opening stock near-expiry return',
				items: [{ batchId: openingBatch.id, quantity: 10, lineAmount: 1120 }]
			},
			storeA.id,
			adminA.id
		);

		// 1. Supplier payable balance & ledger reflect the unlinked opening-stock return (5000 - 1120 = 3880)
		const updatedSupplier = await supplierService.getSupplier(interStateSupplier.id, storeA.id);
		expect(updatedSupplier?.outstandingBalance).toBe(3880);

		const ledgerEntries = await ledgerService.getLedgerByParty(interStateSupplier.id);
		expect(ledgerEntries.some((e) => e.debit === 1120)).toBe(true);

		// 2. GSTR-1 Table 9B Debit Note identifies Mumbai Pharma House & classifies IGST (inter-state 27 vs 09)
		const gstRes = await getGstReport({
			request: new Request('http://localhost/api/reports/gst'),
			locals: { user: adminA }
		} as any);
		const gstBody = await gstRes.json();
		const dn = gstBody.table9b.debitNotes.notes.find(
			(n: any) => n.supplierGstin === '27AABCM9999M1Z5'
		);
		expect(dn).toBeDefined();
		expect(dn.supplierName).toBe('Mumbai Pharma House');
		expect(dn.igstAmount).toBe(120); // 1120 inclusive of 12% GST => 1000 taxable + 120 IGST

		// 3. Multi-GRN reused batch where P1 was cancelled and P2 is confirmed + credit dueAmount reconciliation
		const [grnCancelled] = await db
			.insert(purchasesTable)
			.values({
				storeId: storeA.id,
				supplierId: interStateSupplier.id,
				supplierInvoiceRef: 'GRN-CANCELLED-1',
				totalAmount: '1000.00',
				dueAmount: '0.00',
				status: 'cancelled'
			})
			.returning();

		const [grnConfirmed] = await db
			.insert(purchasesTable)
			.values({
				storeId: storeA.id,
				supplierId: interStateSupplier.id,
				supplierInvoiceRef: 'GRN-ACTIVE-2',
				totalAmount: '2240.00',
				paidAmount: '0.00',
				dueAmount: '2240.00',
				paymentStatus: 'credit',
				status: 'confirmed'
			})
			.returning();

		// Batch still has stale purchaseId pointing to cancelled P1, while P2 inwarded 20 units
		const [reusedBatch] = await db
			.insert(batchesTable)
			.values({
				productId: prodA.id,
				batchNo: 'REUSED-LOT-99',
				expiryDate: '2027-03-01',
				purchasePrice: '112.00',
				quantityReceived: '20',
				quantityRemaining: '20',
				supplierId: interStateSupplier.id,
				purchaseId: grnCancelled.id
			})
			.returning();

		await db.insert(purchaseItemsTable).values([
			{
				purchaseId: grnCancelled.id,
				batchId: reusedBatch.id,
				quantity: '10',
				purchasePrice: '112.00'
			},
			{
				purchaseId: grnConfirmed.id,
				batchId: reusedBatch.id,
				quantity: '20',
				purchasePrice: '112.00'
			}
		]);

		const purchaseRepo = new DbPurchaseRepository(db);
		const payablesBefore = (await purchaseRepo.getDashboardSummary(storeA.id)).totalPayables;
		expect(payablesBefore).toBe(2240);

		const multiGrnReturn = await processReturn(
			{
				returnType: 'purchase_return',
				reason: 'Damaged strips from active GRN',
				items: [{ batchId: reusedBatch.id, quantity: 15, lineAmount: 1680 }]
			},
			storeA.id,
			adminA.id
		);
		expect(multiGrnReturn.originalPurchaseId).toBe(grnConfirmed.id);

		// Dashboard payables (purchases.due_amount) decreased by 1680 -> 560
		const payablesAfter = (await purchaseRepo.getDashboardSummary(storeA.id)).totalPayables;
		expect(payablesAfter).toBe(560);
	});

	it('escapes ILIKE wildcards, finds batch numbers, and flags cancelled invoices in /api/search', async () => {
		const [store] = await db
			.insert(storesTable)
			.values({ name: 'Search Store', slug: `srch-${uuidv4().slice(0, 8)}` })
			.returning();

		const [p1] = await db
			.insert(productsTable)
			.values({ storeId: store.id, name: '5% Dextrose IV Infusion' })
			.returning();
		await db.insert(productsTable).values({ storeId: store.id, name: '500mg Ciprofloxacin' });

		await db.insert(batchesTable).values({
			productId: p1.id,
			batchNo: 'DEX-LOT-7788',
			expiryDate: '2028-05-01',
			quantityReceived: '40',
			quantityRemaining: '40'
		});

		await db.insert(salesTable).values({
			storeId: store.id,
			invoiceNumber: 'INV-VOID-901',
			totalAmount: '300.00',
			status: 'cancelled'
		});

		const locals = {
			user: {
				id: uuidv4(),
				storeId: store.id,
				username: 'searcher',
				name: 'Searcher',
				role: 'owner_admin',
				active: true
			}
		};

		// Wildcard-only "%%" must NOT match all products
		const wildRes = await getGlobalSearch({
			url: new URL('http://localhost/api/search?q=%25%25'),
			locals
		} as any);
		const wildBody = await wildRes.json();
		expect(wildBody.data.items).toHaveLength(0);

		// Literal "5%" matches "5% Dextrose" and NOT "500mg Ciprofloxacin"
		const pctRes = await getGlobalSearch({
			url: new URL('http://localhost/api/search?q=5%25'),
			locals
		} as any);
		const pctBody = await pctRes.json();
		expect(pctBody.data.groups.products).toHaveLength(1);
		expect(pctBody.data.groups.products[0].title).toBe('5% Dextrose IV Infusion');

		// Batch search works via ?type=Batch
		const batchRes = await getGlobalSearch({
			url: new URL('http://localhost/api/search?q=DEX-LOT&type=Batch'),
			locals
		} as any);
		const batchBody = await batchRes.json();
		expect(batchBody.data.groups.batches).toHaveLength(1);
		expect(batchBody.data.groups.batches[0].title).toContain('DEX-LOT-7788');

		// Cancelled invoice clearly marked [CANCELLED]
		const saleRes = await getGlobalSearch({
			url: new URL('http://localhost/api/search?q=VOID-901'),
			locals
		} as any);
		const saleBody = await saleRes.json();
		expect(saleBody.data.groups.sales[0].title).toContain('[CANCELLED]');
	});

	it('enforces registration guards, syncs new stores without passwordHash, blocks suspended stores, and persists store-audit requests', async () => {
		// 1. Reject reserved store slug
		const reservedForm = new FormData();
		reservedForm.append('storeName', 'Admin Pharmacy');
		reservedForm.append('storeSlug', 'admin');
		reservedForm.append('name', 'Test Owner');
		reservedForm.append('username', `owner_${uuidv4().slice(0, 6)}`);
		reservedForm.append('password', 'ValidPass123!');
		reservedForm.append('confirmPassword', 'ValidPass123!');

		const reservedResult: any = await registerActions.default({
			request: { formData: async () => reservedForm } as any,
			cookies: { set: () => {} } as any,
			url: new URL('http://localhost/register'),
			getClientAddress: () => 'local'
		} as any);
		expect(reservedResult?.status).toBe(400);

		// 2. Reject >72-byte bcrypt password truncation hazard
		const longPass = 'A'.repeat(75);
		const longForm = new FormData();
		longForm.append('storeName', 'Long Pass Store');
		longForm.append('storeSlug', `lp-${uuidv4().slice(0, 6)}`);
		longForm.append('name', 'Test Owner');
		longForm.append('username', `lp_${uuidv4().slice(0, 6)}`);
		longForm.append('password', longPass);
		longForm.append('confirmPassword', longPass);

		const longResult: any = await registerActions.default({
			request: { formData: async () => longForm } as any,
			cookies: { set: () => {} } as any,
			url: new URL('http://localhost/register'),
			getClientAddress: () => 'local'
		} as any);
		expect(longResult?.status).toBe(400);

		// 3. Valid registration writes sync_outbox (without passwordHash) & audit_log, and suspended store blocks session
		const validSlug = `reg-${uuidv4().slice(0, 8)}`;
		const validUser = `usr_${uuidv4().slice(0, 8)}`;
		const validForm = new FormData();
		validForm.append('storeName', 'Verified Stockist');
		validForm.append('storeSlug', validSlug);
		validForm.append('invoicePrefix', 'VS-1');
		validForm.append('name', 'Verified Owner');
		validForm.append('username', validUser);
		validForm.append('password', 'StrongPass123!');
		validForm.append('confirmPassword', 'StrongPass123!');

		let issuedSessionId = '';
		await expect(
			registerActions.default({
				request: { formData: async () => validForm } as any,
				cookies: {
					set: (_name: string, val: string) => {
						issuedSessionId = val;
					}
				} as any,
				url: new URL('http://localhost/register'),
				getClientAddress: () => 'local'
			} as any)
		).rejects.toMatchObject({ status: 302, location: '/dashboard' });

		expect(issuedSessionId).toBeTruthy();
		const activeSessionUser = await validateSession(issuedSessionId);
		expect(activeSessionUser?.username).toBe(validUser);

		const outboxRows = await db
			.select()
			.from(syncOutboxTable)
			.where(eq(syncOutboxTable.storeId, activeSessionUser!.storeId));
		expect(outboxRows.some((r) => r.tableName === 'stores')).toBe(true);
		const userOutbox = outboxRows.find((r) => r.tableName === 'users');
		expect(userOutbox).toBeDefined();
		expect((userOutbox!.payload as Record<string, unknown>).passwordHash).toBeUndefined();

		const auditRows = await db
			.select()
			.from(auditLogTable)
			.where(eq(auditLogTable.storeId, activeSessionUser!.storeId));
		expect(auditRows.length).toBeGreaterThanOrEqual(1);

		// Suspending store immediately invalidates existing session
		await db
			.update(storesTable)
			.set({ isActive: false })
			.where(eq(storesTable.id, activeSessionUser!.storeId));
		expect(await validateSession(issuedSessionId)).toBeNull();

		// Clean up created registration records
		await db.delete(sessionsTable).where(eq(sessionsTable.id, issuedSessionId));
		await db.delete(auditLogTable).where(eq(auditLogTable.storeId, activeSessionUser!.storeId));
		await db.delete(syncOutboxTable).where(eq(syncOutboxTable.storeId, activeSessionUser!.storeId));
		await db.delete(usersTable).where(eq(usersTable.id, activeSessionUser!.id));
		await db.delete(storesTable).where(eq(storesTable.id, activeSessionUser!.storeId));

		// 4. Public Store Hardware Assessment API validates phone & persists record
		const badPhoneRes = await postStoreAudit({
			request: new Request('http://localhost/api/public/store-audit', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					storeName: 'Gupta Medicals',
					contactName: 'Rajesh Gupta',
					contactPhone: 'abc-invalid'
				})
			}),
			getClientAddress: () => '127.0.0.1'
		} as any);
		expect(badPhoneRes.status).toBe(400);

		const okAuditRes = await postStoreAudit({
			request: new Request('http://localhost/api/public/store-audit', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					storeName: 'Gupta Pharma Agency',
					contactName: 'Rajesh Gupta',
					contactPhone: '+91 98765 43210',
					storeType: 'Wholesale + Retail (Dual Counter)',
					terminalCount: '2–4 Billing Terminals (LAN Server)'
				})
			}),
			getClientAddress: () => '127.0.0.1'
		} as any);
		expect(okAuditRes.status).toBe(201);
		const okBody = await okAuditRes.json();
		expect(okBody.data.referenceId).toMatch(/^AUD-[0-9A-F]{6}$/);
	});
});
