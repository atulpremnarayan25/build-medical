import type { BatchRepository } from '$lib/repositories/batchRepository.js';
import type { Batch, CreateBatchInput } from '$lib/types/index.js';

export function createBatchService(repo: BatchRepository) {
	return {
		async getBatches(storeId?: string): Promise<Batch[]> {
			return repo.getAll(storeId);
		},

		async getBatchesByProduct(productId: string, storeId?: string): Promise<Batch[]> {
			return repo.getByProductId(productId, storeId);
		},

		async getBatch(id: string, storeId?: string): Promise<Batch | null> {
			return repo.getById(id, storeId);
		},

		async createBatch(input: CreateBatchInput & { storeId?: string }): Promise<Batch> {
			return repo.create(input);
		},

		async updateBatch(
			id: string,
			input: Partial<CreateBatchInput>,
			storeId?: string
		): Promise<Batch> {
			return repo.update(id, input, storeId);
		},

		async getExpiringBatches(days: number, storeId?: string): Promise<Batch[]> {
			return repo.getExpiring(days, storeId);
		},

		async getExpiredBatches(storeId?: string): Promise<Batch[]> {
			return repo.getExpired(storeId);
		},

		async getLowStockBatches(threshold: number, storeId?: string): Promise<Batch[]> {
			return repo.getLowStock(threshold, storeId);
		},

		async getOutOfStockProductCount(storeId?: string): Promise<number> {
			const allBatches = await repo.getAll(storeId);
			const productIds = new Set(allBatches.map((b) => b.productId));

			const productStock: Record<string, number> = {};
			for (const id of productIds) productStock[id] = 0;

			for (const b of allBatches) {
				productStock[b.productId] += b.quantity;
			}

			return Object.values(productStock).filter((qty) => qty <= 0).length;
		}
	};
}
