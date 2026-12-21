export interface IsoCurrency {
  code: string;
  name: string;
  symbol: string;
  minorUnits: number;
  grouping: 'INDIAN' | 'STANDARD';
}

export const ISO_CURRENCIES: IsoCurrency[] = [
  { code: 'INR', name: 'Indian Rupee', symbol: 'Rs.', minorUnits: 2, grouping: 'INDIAN' },
  { code: 'USD', name: 'US Dollar', symbol: '$', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'EUR', name: 'Euro', symbol: 'EUR', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'GBP', name: 'British Pound', symbol: 'GBP', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'AED', name: 'UAE Dirham', symbol: 'AED', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'SAR', name: 'Saudi Riyal', symbol: 'SAR', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'JPY', name: 'Japanese Yen', symbol: 'JPY', minorUnits: 0, grouping: 'STANDARD' },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'CNY', name: 'Chinese Yuan', symbol: 'CNY', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'THB', name: 'Thai Baht', symbol: 'THB', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'IDR', name: 'Indonesian Rupiah', symbol: 'Rp', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'KRW', name: 'South Korean Won', symbol: 'KRW', minorUnits: 0, grouping: 'STANDARD' },
  { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'ZAR', name: 'South African Rand', symbol: 'R', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'QAR', name: 'Qatari Riyal', symbol: 'QAR', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'OMR', name: 'Omani Rial', symbol: 'OMR', minorUnits: 3, grouping: 'STANDARD' },
  { code: 'KWD', name: 'Kuwaiti Dinar', symbol: 'KWD', minorUnits: 3, grouping: 'STANDARD' },
  { code: 'BHD', name: 'Bahraini Dinar', symbol: 'BHD', minorUnits: 3, grouping: 'STANDARD' },
  { code: 'NPR', name: 'Nepalese Rupee', symbol: 'NPR', minorUnits: 2, grouping: 'INDIAN' },
  { code: 'BDT', name: 'Bangladeshi Taka', symbol: 'BDT', minorUnits: 2, grouping: 'INDIAN' },
  { code: 'LKR', name: 'Sri Lankan Rupee', symbol: 'LKR', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'PHP', name: 'Philippine Peso', symbol: 'PHP', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'VND', name: 'Vietnamese Dong', symbol: 'VND', minorUnits: 0, grouping: 'STANDARD' },
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'MXN', name: 'Mexican Peso', symbol: 'MX$', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'SEK', name: 'Swedish Krona', symbol: 'kr', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'DKK', name: 'Danish Krone', symbol: 'kr', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'PLN', name: 'Polish Zloty', symbol: 'PLN', minorUnits: 2, grouping: 'STANDARD' },
  { code: 'TRY', name: 'Turkish Lira', symbol: 'TRY', minorUnits: 2, grouping: 'STANDARD' },
];

export function getIsoCurrency(code: string): IsoCurrency | undefined {
  const clean = code.trim().toUpperCase();
  return ISO_CURRENCIES.find((c) => c.code === clean);
}

export function formatMinorWithCurrency(amountMinor: number, code = 'INR'): string {
  const cur = getIsoCurrency(code) ?? ISO_CURRENCIES[0];
  const scale = Math.pow(10, cur.minorUnits);
  const absVal = Math.abs(Math.trunc(amountMinor)) / scale;
  const formatted = absVal.toLocaleString(cur.grouping === 'INDIAN' ? 'en-IN' : 'en-US', {
    minimumFractionDigits: cur.minorUnits,
    maximumFractionDigits: cur.minorUnits,
  });
  return `${amountMinor < 0 ? '-' : ''}${cur.symbol} ${formatted}`;
}

