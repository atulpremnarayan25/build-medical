import type { RequestHandler } from './$types.js';
import { jsonResponse, errorResponse } from '$lib/server/apiUtils.js';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const auditAttempts = new Map<string, { count: number; firstAttempt: number }>();
const AUDIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_AUDITS_PER_WINDOW = 5;
const MAX_AUDIT_MAP_SIZE = 1000;

function isAuditRateLimited(ip: string): boolean {
	const now = Date.now();
	if (auditAttempts.size >= MAX_AUDIT_MAP_SIZE) {
		for (const [k, v] of auditAttempts.entries()) {
			if (now - v.firstAttempt > AUDIT_WINDOW_MS) auditAttempts.delete(k);
		}
		while (auditAttempts.size >= MAX_AUDIT_MAP_SIZE) {
			const oldest = auditAttempts.keys().next().value;
			if (oldest === undefined) break;
			auditAttempts.delete(oldest);
		}
	}
	const rec = auditAttempts.get(ip);
	if (!rec || now - rec.firstAttempt > AUDIT_WINDOW_MS) {
		auditAttempts.set(ip, { count: 1, firstAttempt: now });
		return false;
	}
	if (rec.count >= MAX_AUDITS_PER_WINDOW) return true;
	rec.count += 1;
	return false;
}

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
	let clientIp: string;
	try {
		clientIp = getClientAddress();
	} catch {
		clientIp = 'local';
	}

	if (isAuditRateLimited(clientIp)) {
		return errorResponse(
			'RATE_LIMITED',
			'Too many deployment assessment submissions. Please try again in a few minutes.',
			429
		);
	}

	let body: Record<string, unknown>;
	try {
		body = (await request.json()) as Record<string, unknown>;
	} catch {
		return errorResponse('BAD_REQUEST', 'Invalid JSON request payload', 400);
	}

	const storeName = typeof body.storeName === 'string' ? body.storeName.trim() : '';
	const contactName = typeof body.contactName === 'string' ? body.contactName.trim() : '';
	const contactPhoneRaw = typeof body.contactPhone === 'string' ? body.contactPhone.trim() : '';
	const storeType = typeof body.storeType === 'string' ? body.storeType.trim().slice(0, 80) : '';
	const terminalCount =
		typeof body.terminalCount === 'string' ? body.terminalCount.trim().slice(0, 80) : '';
	const drugLicenseNo =
		typeof body.drugLicenseNo === 'string' ? body.drugLicenseNo.trim().slice(0, 60) : '';
	const existingHardware =
		typeof body.existingHardware === 'string' ? body.existingHardware.trim().slice(0, 300) : '';

	if (storeName.length < 2 || storeName.length > 120) {
		return errorResponse(
			'VALIDATION_ERROR',
			'Please enter a valid medical store or agency name (2–120 characters).',
			400
		);
	}

	if (contactName.length < 2 || contactName.length > 100) {
		return errorResponse(
			'VALIDATION_ERROR',
			'Please enter a valid contact person name (2–100 characters).',
			400
		);
	}

	const digitsOnlyPhone = contactPhoneRaw.replace(/\D/g, '');
	if (digitsOnlyPhone.length < 10 || digitsOnlyPhone.length > 15) {
		return errorResponse(
			'VALIDATION_ERROR',
			'Please enter a valid 10-digit mobile or WhatsApp number.',
			400
		);
	}

	const referenceId = `AUD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
	const recordedAt = new Date().toISOString();

	const record = {
		referenceId,
		recordedAt,
		storeName,
		contactName,
		contactPhone: contactPhoneRaw.slice(0, 24),
		storeType,
		terminalCount,
		drugLicenseNo: drugLicenseNo || null,
		existingHardware: existingHardware || null
	};

	try {
		const dataDir = path.resolve(process.cwd(), 'data');
		if (!fs.existsSync(dataDir)) {
			fs.mkdirSync(dataDir, { recursive: true });
		}
		const logFile = path.join(dataDir, 'store-audit-requests.jsonl');
		fs.appendFileSync(logFile, JSON.stringify(record) + '\n', {
			encoding: 'utf-8',
			mode: 0o600
		});
	} catch (err: unknown) {
		const msg = err instanceof Error ? err.message : 'Unable to persist deployment assessment';
		return errorResponse('STORAGE_ERROR', msg, 500);
	}

	return jsonResponse(
		{
			referenceId,
			recordedAt,
			storeName,
			contactName,
			contactPhone: record.contactPhone
		},
		201
	);
};
