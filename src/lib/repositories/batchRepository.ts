import type { Batch, CreateBatchInput } from '$lib/types/index.js';

export interface BatchRepository {
	getAll(storeId?: string): Promise<Batch[]>;
	getByProductId(productId: string, storeId?: string): Promise<Batch[]>;
	getById(id: string, storeId?: string): Promise<Batch | null>;
	create(input: CreateBatchInput & { storeId?: string }): Promise<Batch>;
	update(id: string, input: Partial<CreateBatchInput>, storeId?: string): Promise<Batch>;
	getExpiring(days: number, storeId?: string): Promise<Batch[]>;
	getExpired(storeId?: string): Promise<Batch[]>;
	getLowStock(threshold: number, storeId?: string): Promise<Batch[]>;
}
