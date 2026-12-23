import type { PaymentRepository } from '$lib/repositories/paymentRepository.js';
import type { Payment, CreatePaymentInput, PaymentStatus } from '$lib/types/index.js';
import type { createCustomerService } from './customerService.js';
import type { createSupplierService } from './supplierService.js';
import type { createSaleService } from './saleService.js';
import type { createPurchaseService } from './purchaseService.js';
import type { createLedgerService } from './ledgerService.js';

import { toPaise, paiseToRupees } from '$lib/utils/money.js';

export function createPaymentService(
	repo: PaymentRepository,
	internalCustomerService?: ReturnType<typeof createCustomerService>,
	internalSupplierService?: ReturnType<typeof createSupplierService>,
	internalSaleService?: ReturnType<typeof createSaleService>,
	internalPurchaseService?: ReturnType<typeof createPurchaseService>,
	internalLedgerService?: ReturnType<typeof createLedgerService>
) {
	return {
		async getPayments(storeId?: string): Promise<Payment[]> {
			return repo.getAll(storeId);
		},

		async getPayment(id: string, storeId?: string): Promise<Payment | null> {
			return repo.getById(id, storeId);
		},

		async createPayment(input: CreatePaymentInput & { storeId?: string }): Promise<Payment> {
			const amountNum = Number(input.amount);
			if (!Number.isFinite(amountNum) || amountNum <= 0) {
				throw new Error('Payment amount must be a positive finite number.');
			}

			const storeId = input.storeId || undefined;
			const isCustomer =
				input.partyType === 'customer' || input.type === 'received' || (input as any).type === 'in';

			const isSupplier =
				input.partyType === 'supplier' || input.type === 'made' || (input as any).type === 'out';

			if (!isCustomer && !isSupplier) {
				throw new Error('Payment direction must be customer receipt or supplier payment.');
			}

			let customer: any = null;
			if (isCustomer && internalCustomerService) {
				customer = await internalCustomerService.getCustomer(input.partyId, storeId);
				if (!customer) {
					throw new Error('Customer not found.');
				}
			}

			let supplier: any = null;
			if (isSupplier && internalSupplierService) {
				supplier = await internalSupplierService.getSupplier(input.partyId, storeId);
				if (!supplier) {
					throw new Error('Supplier not found.');
				}
			}

			// Save the payment
			const payment = await repo.create({ ...input, amount: paiseToRupees(toPaise(amountNum)) });

			let remainingPaise = toPaise(amountNum);

			// Handle Receipt from Customer (FIFO Settlement across unpaid active invoices)
			if (isCustomer && customer) {
				payment.partyName = customer.name;

				if (internalSaleService) {
					let unpaidSales = await internalSaleService.getSalesByCustomer(input.partyId, storeId);
					unpaidSales = unpaidSales
						.filter((s) => s.status !== 'cancelled' && toPaise(Number(s.dueAmount || 0)) > 0)
						.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

					if (input.invoiceId) {
						unpaidSales = unpaidSales.filter((s) => s.id === input.invoiceId);
					}

					for (const sale of unpaidSales) {
						if (remainingPaise <= 0) break;

						const saleDuePaise = toPaise(Number(sale.dueAmount || 0));
						const appliedPaise = Math.min(remainingPaise, saleDuePaise);
						const newPaidPaise = toPaise(Number(sale.paidAmount || 0)) + appliedPaise;
						const newDuePaise = Math.max(0, toPaise(Number(sale.grandTotal || 0)) - newPaidPaise);
						const newStatus: PaymentStatus = newDuePaise <= 0 ? 'paid' : 'partial';

						await internalSaleService.updateSalePaymentDetails(
							sale.id,
							paiseToRupees(newPaidPaise),
							paiseToRupees(newDuePaise),
							newStatus
						);
						remainingPaise -= appliedPaise;
					}
				}

				const currentBalPaise = toPaise(Number(customer.outstandingBalance || 0));
				const newBalancePaise = currentBalPaise - toPaise(amountNum);
				await internalCustomerService!.updateCustomerBalance(
					customer.id,
					paiseToRupees(newBalancePaise)
				);
			}

			// Handle Payment Made to Supplier (FIFO Settlement across unpaid active bills)
			if (isSupplier && supplier) {
				payment.partyName = supplier.name;

				if (internalPurchaseService) {
					let unpaidPur = await internalPurchaseService.getPurchasesBySupplier(
						input.partyId,
						storeId
					);
					unpaidPur = unpaidPur
						.filter((p) => p.status !== 'cancelled' && toPaise(Number(p.dueAmount || 0)) > 0)
						.sort((a, b) => new Date(a.invoiceDate).getTime() - new Date(b.invoiceDate).getTime());

					if (input.invoiceId) {
						unpaidPur = unpaidPur.filter((p) => p.id === input.invoiceId);
					}

					for (const p of unpaidPur) {
						if (remainingPaise <= 0) break;

						const purDuePaise = toPaise(Number(p.dueAmount || 0));
						const appliedPaise = Math.min(remainingPaise, purDuePaise);
						const newPaidPaise = toPaise(Number(p.paidAmount || 0)) + appliedPaise;
						const newDuePaise = Math.max(0, toPaise(Number(p.grandTotal || 0)) - newPaidPaise);
						const newStatus: PaymentStatus = newDuePaise <= 0 ? 'paid' : 'partial';

						await internalPurchaseService.updatePurchasePaymentDetails(
							p.id,
							paiseToRupees(newPaidPaise),
							paiseToRupees(newDuePaise),
							newStatus
						);
						remainingPaise -= appliedPaise;
					}
				}

				const currentBalPaise = toPaise(Number(supplier.outstandingBalance || 0));
				const newBalancePaise = currentBalPaise - toPaise(amountNum);
				await internalSupplierService!.updateSupplierBalance(
					supplier.id,
					paiseToRupees(newBalancePaise)
				);
			}

			return payment;
		},

		async getPaymentsByParty(partyId: string, storeId?: string): Promise<Payment[]> {
			return repo.getByPartyId(partyId, storeId);
		},

		async getPaymentsByDateRange(from: string, to: string, storeId?: string): Promise<Payment[]> {
			return repo.getByDateRange(from, to, storeId);
		}
	};
}
