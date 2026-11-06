import type { Payment, CreatePaymentInput } from '$lib/types/index.js';

export interface PaymentRepository {
	getAll(storeId?: string): Promise<Payment[]>;
	getById(id: string, storeId?: string): Promise<Payment | null>;
	create(input: CreatePaymentInput): Promise<Payment>;
	getByPartyId(partyId: string, storeId?: string): Promise<Payment[]>;
	getByDateRange(from: string, to: string, storeId?: string): Promise<Payment[]>;
}
