import type { Customer, CreateCustomerInput } from '$lib/types/index.js';

export interface CustomerRepository {
	getAll(storeId?: string): Promise<Customer[]>;
	getById(id: string, storeId?: string): Promise<Customer | null>;
	create(input: CreateCustomerInput): Promise<Customer>;
	update(id: string, input: Partial<CreateCustomerInput>): Promise<Customer>;
	updateBalance(id: string, newBalance: number): Promise<Customer>;
	delete(id: string): Promise<void>;
	search(query: string, storeId?: string): Promise<Customer[]>;
}
