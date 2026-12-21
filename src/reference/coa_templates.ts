export interface CoaAccountDef {
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  parentCode: string | null;
  taxCode?: string;
}

export interface CoaTemplate {
  id: string;
  industry: string;
  description: string;
  accounts: CoaAccountDef[];
}

function baseAccounts(): CoaAccountDef[] {
  return [
    { code: '1000', name: 'Assets', type: 'ASSET', parentCode: null },
    { code: '1100', name: 'Cash on Hand', type: 'ASSET', parentCode: '1000' },
    { code: '1110', name: 'Primary Bank Account', type: 'ASSET', parentCode: '1000' },
    { code: '1120', name: 'Petty Cash', type: 'ASSET', parentCode: '1000' },
    { code: '1200', name: 'Accounts Receivable', type: 'ASSET', parentCode: '1000' },
    { code: '1300', name: 'Inventory', type: 'ASSET', parentCode: '1000' },
    { code: '1400', name: 'Input CGST Receivable', type: 'ASSET', parentCode: '1000', taxCode: 'CGST_IN' },
    { code: '1410', name: 'Input SGST Receivable', type: 'ASSET', parentCode: '1000', taxCode: 'SGST_IN' },
    { code: '1420', name: 'Input IGST Receivable', type: 'ASSET', parentCode: '1000', taxCode: 'IGST_IN' },
    { code: '1500', name: 'Fixed Assets', type: 'ASSET', parentCode: '1000' },
    { code: '1590', name: 'Accumulated Depreciation', type: 'ASSET', parentCode: '1500' },
    { code: '2000', name: 'Liabilities', type: 'LIABILITY', parentCode: null },
    { code: '2100', name: 'Accounts Payable', type: 'LIABILITY', parentCode: '2000' },
    { code: '2200', name: 'Output CGST Payable', type: 'LIABILITY', parentCode: '2000', taxCode: 'CGST_OUT' },
    { code: '2210', name: 'Output SGST Payable', type: 'LIABILITY', parentCode: '2000', taxCode: 'SGST_OUT' },
    { code: '2220', name: 'Output IGST Payable', type: 'LIABILITY', parentCode: '2000', taxCode: 'IGST_OUT' },
    { code: '2300', name: 'TDS Payable', type: 'LIABILITY', parentCode: '2000' },
    { code: '2400', name: 'Salaries & Wages Payable', type: 'LIABILITY', parentCode: '2000' },
    { code: '2500', name: 'Bank Loans & Borrowings', type: 'LIABILITY', parentCode: '2000' },
    { code: '3000', name: 'Equity', type: 'EQUITY', parentCode: null },
    { code: '3100', name: 'Owner Capital', type: 'EQUITY', parentCode: '3000' },
    { code: '3200', name: 'Retained Earnings', type: 'EQUITY', parentCode: '3000' },
    { code: '4000', name: 'Revenue', type: 'REVENUE', parentCode: null },
    { code: '4100', name: 'Sales Revenue', type: 'REVENUE', parentCode: '4000' },
    { code: '4200', name: 'Service Income', type: 'REVENUE', parentCode: '4000' },
    { code: '4900', name: 'Other Income', type: 'REVENUE', parentCode: '4000' },
    { code: '5000', name: 'Expenses', type: 'EXPENSE', parentCode: null },
    { code: '5100', name: 'Cost of Goods Sold', type: 'EXPENSE', parentCode: '5000' },
    { code: '5200', name: 'Salaries & Benefits', type: 'EXPENSE', parentCode: '5000' },
    { code: '5300', name: 'Rent Expense', type: 'EXPENSE', parentCode: '5000' },
    { code: '5400', name: 'Utilities & Internet', type: 'EXPENSE', parentCode: '5000' },
    { code: '5500', name: 'Marketing & Advertising', type: 'EXPENSE', parentCode: '5000' },
    { code: '5600', name: 'Depreciation Expense', type: 'EXPENSE', parentCode: '5000' },
    { code: '5700', name: 'Bank Charges & Fees', type: 'EXPENSE', parentCode: '5000' },
    { code: '5800', name: 'Professional & Legal Fees', type: 'EXPENSE', parentCode: '5000' },
  ];
}

export const COA_TEMPLATES: CoaTemplate[] = [
  { id: 'trading', industry: 'Trading & Wholesale', description: 'Inventory, purchases, freight, GST trading.', accounts: [...baseAccounts(), { code: '5110', name: 'Freight Inward', type: 'EXPENSE', parentCode: '5000' }, { code: '5120', name: 'Packaging Material', type: 'EXPENSE', parentCode: '5000' }] },
  { id: 'manufacturing', industry: 'Manufacturing', description: 'Raw materials, WIP, finished goods, factory overheads.', accounts: [...baseAccounts(), { code: '1310', name: 'Raw Materials Inventory', type: 'ASSET', parentCode: '1300' }, { code: '1320', name: 'Work in Progress', type: 'ASSET', parentCode: '1300' }, { code: '1330', name: 'Finished Goods', type: 'ASSET', parentCode: '1300' }, { code: '5150', name: 'Factory Power & Fuel', type: 'EXPENSE', parentCode: '5000' }] },
  { id: 'services', industry: 'Professional Services', description: 'Consultancies, agencies, advisory firms.', accounts: [...baseAccounts(), { code: '4210', name: 'Retainer Income', type: 'REVENUE', parentCode: '4000' }, { code: '5210', name: 'Subcontractor Expense', type: 'EXPENSE', parentCode: '5000' }] },
  { id: 'retail', industry: 'Retail Store', description: 'POS sales, card/UPI clearing, shrinkage.', accounts: [...baseAccounts(), { code: '1130', name: 'UPI & Card Clearing', type: 'ASSET', parentCode: '1000' }, { code: '5130', name: 'Inventory Shrinkage', type: 'EXPENSE', parentCode: '5000' }] },
  { id: 'restaurant', industry: 'Restaurant & Cafe', description: 'Dine-in, delivery aggregators, kitchen consumables.', accounts: [...baseAccounts(), { code: '4110', name: 'Dine-in Sales', type: 'REVENUE', parentCode: '4000' }, { code: '4120', name: 'Online Delivery Sales', type: 'REVENUE', parentCode: '4000' }, { code: '5140', name: 'Aggregator Commissions', type: 'EXPENSE', parentCode: '5000' }] },
  { id: 'clinic', industry: 'Clinic & Healthcare', description: 'OPD, diagnostics, pharmacy, doctor payouts.', accounts: [...baseAccounts(), { code: '4220', name: 'OPD Consultation Fees', type: 'REVENUE', parentCode: '4000' }, { code: '4230', name: 'Lab & Diagnostics Income', type: 'REVENUE', parentCode: '4000' }, { code: '5220', name: 'Doctor Payouts', type: 'EXPENSE', parentCode: '5000' }] },
  { id: 'school', industry: 'School & Academy', description: 'Tuition fees, transport, scholarships.', accounts: [...baseAccounts(), { code: '4240', name: 'Tuition & Exam Fees', type: 'REVENUE', parentCode: '4000' }, { code: '5230', name: 'Faculty Salaries', type: 'EXPENSE', parentCode: '5000' }] },
  { id: 'real_estate', industry: 'Real Estate & Builders', description: 'Project WIP, customer advances, brokerage.', accounts: [...baseAccounts(), { code: '2150', name: 'Customer Booking Advances', type: 'LIABILITY', parentCode: '2000' }, { code: '5160', name: 'Construction Material', type: 'EXPENSE', parentCode: '5000' }] },
  { id: 'it_agency', industry: 'IT & SaaS Agency', description: 'Subscriptions, hosting, cloud, software dev.', accounts: [...baseAccounts(), { code: '4250', name: 'SaaS Subscription Revenue', type: 'REVENUE', parentCode: '4000' }, { code: '5410', name: 'Cloud & Server Hosting', type: 'EXPENSE', parentCode: '5000' }, { code: '5420', name: 'Software Licenses', type: 'EXPENSE', parentCode: '5000' }] },
  { id: 'ngo', industry: 'NGO & Non-Profit', description: 'Donations, grants, restricted funds.', accounts: [...baseAccounts(), { code: '4300', name: 'Donations & Grants', type: 'REVENUE', parentCode: '4000' }, { code: '3300', name: 'Restricted Corpus Fund', type: 'EQUITY', parentCode: '3000' }] },
];

export function getCoaTemplateById(id: string): CoaTemplate | undefined {
  return COA_TEMPLATES.find((t) => t.id === id);
}

