/**
 * Indian Pharma ERP Formatting Utilities
 */

export function formatCurrency(amount: number | null | undefined): string {
	if (amount === null || amount === undefined || isNaN(amount)) {
		return '₹0.00';
	}
	return (
		'₹' +
		amount.toLocaleString('en-IN', {
			minimumFractionDigits: 2,
			maximumFractionDigits: 2
		})
	);
}

export function formatDate(dateStr: string | Date | null | undefined): string {
	if (!dateStr) return '-';
	try {
		const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
		if (isNaN(d.getTime())) return String(dateStr);
		return d.toLocaleDateString('en-IN', {
			day: '2-digit',
			month: '2-digit',
			year: 'numeric'
		});
	} catch {
		return String(dateStr);
	}
}

export function formatDateTime(dateStr: string | Date | null | undefined): string {
	if (!dateStr) return '-';
	try {
		const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
		if (isNaN(d.getTime())) return String(dateStr);
		return (
			d.toLocaleDateString('en-IN', {
				day: '2-digit',
				month: '2-digit',
				year: 'numeric'
			}) +
			' ' +
			d.toLocaleTimeString('en-IN', {
				hour: '2-digit',
				minute: '2-digit',
				hour12: true
			})
		);
	} catch {
		return String(dateStr);
	}
}

/**
 * Formats a Date into local YYYY-MM-DD (avoids UTC shift around midnight IST).
 */
export function toLocalDateString(date: Date = new Date()): string {
	const yyyy = date.getFullYear();
	const mm = String(date.getMonth() + 1).padStart(2, '0');
	const dd = String(date.getDate()).padStart(2, '0');
	return `${yyyy}-${mm}-${dd}`;
}

/**
 * Parses pharma expiry dates cleanly in local time.
 * For `YYYY-MM` inputs (standard Indian strip stamp), expiry is the LAST day of that month.
 */
export function parsePharmaExpiryEndOfMonth(dateStr: string | null | undefined): Date | null {
	if (!dateStr) return null;
	const trimmed = String(dateStr).trim();
	const ymMatch = /^(\d{4})-(\d{2})$/.exec(trimmed);
	if (ymMatch) {
		const year = Number(ymMatch[1]);
		const month = Number(ymMatch[2]);
		if (month < 1 || month > 12) return null;
		return new Date(year, month, 0, 23, 59, 59, 999);
	}
	const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
	if (ymdMatch) {
		const year = Number(ymdMatch[1]);
		const month = Number(ymdMatch[2]);
		const day = Number(ymdMatch[3]);
		return new Date(year, month - 1, day, 23, 59, 59, 999);
	}
	const parsed = new Date(trimmed);
	return isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Neutralizes spreadsheet formula injection and applies RFC 4180 CSV quoting.
 */
export function escapeCsvCell(value: unknown): string {
	const raw = value === null || value === undefined ? '' : String(value);
	const needsNeutralize = /^[=+\-@\t\r]/.test(raw);
	const safe = needsNeutralize ? `'${raw}` : raw;
	if (/[",\n\r]/.test(safe)) {
		return `"${safe.replace(/"/g, '""')}"`;
	}
	return safe;
}

/**
 * Triggers a safe Blob CSV download (never truncates at `#` or `&` like data URIs).
 */
export function downloadCsv(
	headers: string[],
	rows: unknown[][],
	filename: string
): void {
	const lines = [
		headers.map(escapeCsvCell).join(','),
		...rows.map((row) => row.map(escapeCsvCell).join(','))
	];
	const csv = '\uFEFF' + lines.join('\r\n');
	const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Converts a number to Indian currency words (e.g. 1240.50 -> "Rupees One Thousand Two Hundred Forty and Fifty Paise Only")
 */
export function numberToWordsRupees(amount: number): string {
	if (isNaN(amount) || amount === 0) return 'Rupees Zero Only';

	const ones = [
		'',
		'One',
		'Two',
		'Three',
		'Four',
		'Five',
		'Six',
		'Seven',
		'Eight',
		'Nine',
		'Ten',
		'Eleven',
		'Twelve',
		'Thirteen',
		'Fourteen',
		'Fifteen',
		'Sixteen',
		'Seventeen',
		'Eighteen',
		'Nineteen'
	];

	const tens = [
		'',
		'',
		'Twenty',
		'Thirty',
		'Forty',
		'Fifty',
		'Sixty',
		'Seventy',
		'Eighty',
		'Ninety'
	];

	function convertLessThanThousand(n: number): string {
		let current = '';
		if (n >= 100) {
			current += ones[Math.floor(n / 100)] + ' Hundred ';
			n %= 100;
		}
		if (n >= 20) {
			current += tens[Math.floor(n / 10)] + ' ';
			n %= 10;
		}
		if (n > 0) {
			current += ones[n] + ' ';
		}
		return current.trim();
	}

	const isNegative = amount < 0;
	const absAmount = Math.abs(amount);
	let whole = Math.floor(absAmount);
	let fraction = Math.round((absAmount - whole) * 100);
	if (fraction >= 100) {
		whole += 1;
		fraction = 0;
	}

	let words = '';

	const crore = Math.floor(whole / 10000000);
	let rem = whole % 10000000;

	const lakh = Math.floor(rem / 100000);
	rem %= 100000;

	const thousand = Math.floor(rem / 1000);
	rem %= 1000;

	const rest = rem;

	if (crore > 0) {
		words += convertLessThanThousand(crore) + ' Crore ';
	}
	if (lakh > 0) {
		words += convertLessThanThousand(lakh) + ' Lakh ';
	}
	if (thousand > 0) {
		words += convertLessThanThousand(thousand) + ' Thousand ';
	}
	if (rest > 0) {
		words += convertLessThanThousand(rest) + ' ';
	}

	words = words.trim();
	if (!words) words = 'Zero';

	let result = `${isNegative ? 'Minus ' : ''}Rupees ${words}`;
	if (fraction > 0) {
		result += ` and ${convertLessThanThousand(fraction)} Paise`;
	}
	result += ' Only';

	return result;
}
