export interface ExtendedCoaAccount {
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  normalBalance: 'DEBIT' | 'CREDIT';
  parentCode: string | null;
  scheduleRef: string;
  taxTag?: string;
  tdsSection?: string;
}

export interface ExtendedCoaPack {
  id: string;
  name: string;
  vertical: string;
  description: string;
  accounts: ExtendedCoaAccount[];
}

function acc(
  code: string,
  name: string,
  type: ExtendedCoaAccount['type'],
  parentCode: string | null,
  scheduleRef: string,
  taxTag?: string,
  tdsSection?: string,
): ExtendedCoaAccount {
  const normalBalance: 'DEBIT' | 'CREDIT' = type === 'ASSET' || type === 'EXPENSE' ? 'DEBIT' : 'CREDIT';
  return { code, name, type, normalBalance, parentCode, scheduleRef, taxTag, tdsSection };
}

function coreLedgerScaffold(): ExtendedCoaAccount[] {
  return [
    acc('1000', 'Assets', 'ASSET', null, 'BS-A'),
    acc('1100', 'Current Assets', 'ASSET', '1000', 'BS-CA'),
    acc('1110', 'Cash & Bank Balances', 'ASSET', '1100', 'BS-CB'),
    acc('1111', 'Cash on Hand', 'ASSET', '1110', 'BS-CB'),
    acc('1112', 'Petty Cash Imprest', 'ASSET', '1110', 'BS-CB'),
    acc('1113', 'Primary Current Bank A/c', 'ASSET', '1110', 'BS-CB'),
    acc('1114', 'Payroll Bank A/c', 'ASSET', '1110', 'BS-CB'),
    acc('1115', 'Payment Gateway / UPI Clearing', 'ASSET', '1110', 'BS-CB'),
    acc('1120', 'Trade Receivables', 'ASSET', '1100', 'BS-TR'),
    acc('1121', 'Sundry Debtors - Domestic', 'ASSET', '1120', 'BS-TR'),
    acc('1122', 'Sundry Debtors - Export', 'ASSET', '1120', 'BS-TR'),
    acc('1129', 'Allowance for Doubtful Debts', 'ASSET', '1120', 'BS-TR'),
    acc('1130', 'Inventories', 'ASSET', '1100', 'BS-INV'),
    acc('1140', 'Statutory Tax Credits', 'ASSET', '1100', 'BS-TAX'),
    acc('1141', 'Input CGST Credit', 'ASSET', '1140', 'BS-TAX', 'CGST_IN'),
    acc('1142', 'Input SGST Credit', 'ASSET', '1140', 'BS-TAX', 'SGST_IN'),
    acc('1143', 'Input IGST Credit', 'ASSET', '1140', 'BS-TAX', 'IGST_IN'),
    acc('1144', 'Electronic Cash Ledger - GST', 'ASSET', '1140', 'BS-TAX'),
    acc('1145', 'TDS Receivable (Form 26AS)', 'ASSET', '1140', 'BS-TAX'),
    acc('1146', 'Advance Income Tax', 'ASSET', '1140', 'BS-TAX'),
    acc('1150', 'Loans, Advances & Prepaids', 'ASSET', '1100', 'BS-ADV'),
    acc('1151', 'Prepaid Insurance', 'ASSET', '1150', 'BS-ADV'),
    acc('1152', 'Prepaid Rent & AMC', 'ASSET', '1150', 'BS-ADV'),
    acc('1153', 'Security Deposits', 'ASSET', '1150', 'BS-ADV'),
    acc('1154', 'Vendor Advances', 'ASSET', '1150', 'BS-ADV'),
    acc('1155', 'Employee Salary Advances', 'ASSET', '1150', 'BS-ADV'),
    acc('1200', 'Fixed Assets (PPE)', 'ASSET', '1000', 'BS-FA'),
    acc('1210', 'Land & Buildings', 'ASSET', '1200', 'BS-FA'),
    acc('1220', 'Plant & Machinery', 'ASSET', '1200', 'BS-FA'),
    acc('1230', 'Computers & IT Equipment', 'ASSET', '1200', 'BS-FA'),
    acc('1240', 'Furniture & Fixtures', 'ASSET', '1200', 'BS-FA'),
    acc('1250', 'Vehicles', 'ASSET', '1200', 'BS-FA'),
    acc('1260', 'Software & Intangibles', 'ASSET', '1200', 'BS-FA'),
    acc('1290', 'Accumulated Depreciation', 'ASSET', '1200', 'BS-FA'),
    acc('2000', 'Liabilities', 'LIABILITY', null, 'BS-L'),
    acc('2100', 'Current Liabilities', 'LIABILITY', '2000', 'BS-CL'),
    acc('2110', 'Accounts Payable - Domestic', 'LIABILITY', '2100', 'BS-TP'),
    acc('2111', 'Accounts Payable - Import', 'LIABILITY', '2100', 'BS-TP'),
    acc('2112', 'GRN Clearing (Unbilled Receipts)', 'LIABILITY', '2100', 'BS-TP'),
    acc('2120', 'Statutory Dues Payable', 'LIABILITY', '2100', 'BS-ST'),
    acc('2121', 'Output CGST Payable', 'LIABILITY', '2120', 'BS-ST', 'CGST_OUT'),
    acc('2122', 'Output SGST Payable', 'LIABILITY', '2120', 'BS-ST', 'SGST_OUT'),
    acc('2123', 'Output IGST Payable', 'LIABILITY', '2120', 'BS-ST', 'IGST_OUT'),
    acc('2124', 'RCM GST Payable', 'LIABILITY', '2120', 'BS-ST', 'RCM_OUT'),
    acc('2125', 'TDS Payable - 194C Contractors', 'LIABILITY', '2120', 'BS-ST', undefined, '194C'),
    acc('2126', 'TDS Payable - 194J Professional', 'LIABILITY', '2120', 'BS-ST', undefined, '194J(b)'),
    acc('2127', 'TDS Payable - 194I Rent', 'LIABILITY', '2120', 'BS-ST', undefined, '194I(b)'),
    acc('2128', 'TDS Payable - 192 Salary', 'LIABILITY', '2120', 'BS-ST', undefined, '192'),
    acc('2129', 'PF / ESI / PT Payable', 'LIABILITY', '2120', 'BS-ST'),
    acc('2130', 'Employee & Accrual Liabilities', 'LIABILITY', '2100', 'BS-CL'),
    acc('2131', 'Net Salaries Payable', 'LIABILITY', '2130', 'BS-CL'),
    acc('2132', 'Bonus & Gratuity Provision', 'LIABILITY', '2130', 'BS-CL'),
    acc('2133', 'Accrued Expenses', 'LIABILITY', '2130', 'BS-CL'),
    acc('2134', 'Customer Advances / Unearned Revenue', 'LIABILITY', '2130', 'BS-CL'),
    acc('2200', 'Long-Term Borrowings', 'LIABILITY', '2000', 'BS-LTB'),
    acc('2210', 'Bank Term Loan', 'LIABILITY', '2200', 'BS-LTB'),
    acc('2220', 'Working Capital CC / OD', 'LIABILITY', '2200', 'BS-LTB'),
    acc('2230', 'Director / Unsecured Loans', 'LIABILITY', '2200', 'BS-LTB'),
    acc('3000', 'Equity', 'EQUITY', null, 'BS-EQ'),
    acc('3100', 'Share / Owner Capital', 'EQUITY', '3000', 'BS-EQ'),
    acc('3200', 'Securities Premium / Reserves', 'EQUITY', '3000', 'BS-EQ'),
    acc('3300', 'Retained Earnings', 'EQUITY', '3000', 'BS-EQ'),
    acc('3400', 'Owner Drawings', 'EQUITY', '3000', 'BS-EQ'),
    acc('4000', 'Revenue', 'REVENUE', null, 'PL-REV'),
    acc('4100', 'Operating Revenue', 'REVENUE', '4000', 'PL-REV'),
    acc('4900', 'Other Income', 'REVENUE', '4000', 'PL-OI'),
    acc('4910', 'Interest Income', 'REVENUE', '4900', 'PL-OI'),
    acc('4920', 'Foreign Exchange Gain', 'REVENUE', '4900', 'PL-OI'),
    acc('4930', 'Discount Received', 'REVENUE', '4900', 'PL-OI'),
    acc('5000', 'Expenses', 'EXPENSE', null, 'PL-EXP'),
    acc('5100', 'Direct Costs / COGS', 'EXPENSE', '5000', 'PL-COGS'),
    acc('5200', 'Employee Benefit Expenses', 'EXPENSE', '5000', 'PL-EMP'),
    acc('5210', 'Basic Salaries & Wages', 'EXPENSE', '5200', 'PL-EMP'),
    acc('5220', 'Employer PF & ESI Contribution', 'EXPENSE', '5200', 'PL-EMP'),
    acc('5230', 'Staff Welfare & Training', 'EXPENSE', '5200', 'PL-EMP'),
    acc('5300', 'Operating & Admin Overheads', 'EXPENSE', '5000', 'PL-OH'),
    acc('5310', 'Office Rent', 'EXPENSE', '5300', 'PL-OH', undefined, '194I(b)'),
    acc('5320', 'Electricity & Water', 'EXPENSE', '5300', 'PL-OH'),
    acc('5330', 'Internet & Telecom', 'EXPENSE', '5300', 'PL-OH'),
    acc('5340', 'Software & SaaS Subscriptions', 'EXPENSE', '5300', 'PL-OH'),
    acc('5350', 'Repairs & Maintenance', 'EXPENSE', '5300', 'PL-OH', undefined, '194C'),
    acc('5360', 'Legal, Audit & Professional Fees', 'EXPENSE', '5300', 'PL-OH', undefined, '194J(b)'),
    acc('5370', 'Marketing & Advertising', 'EXPENSE', '5300', 'PL-OH', undefined, '194C'),
    acc('5380', 'Travel & Conveyance', 'EXPENSE', '5300', 'PL-OH'),
    acc('5390', 'Insurance Expense', 'EXPENSE', '5300', 'PL-OH'),
    acc('5400', 'Finance Costs & Depreciation', 'EXPENSE', '5000', 'PL-FIN'),
    acc('5410', 'Bank Charges & Payment Gateway Fees', 'EXPENSE', '5400', 'PL-FIN'),
    acc('5420', 'Interest on Loans', 'EXPENSE', '5400', 'PL-FIN'),
    acc('5430', 'Depreciation Expense', 'EXPENSE', '5400', 'PL-FIN'),
    acc('5440', 'Foreign Exchange Loss', 'EXPENSE', '5400', 'PL-FIN'),
    acc('5450', 'Round-Off Expense / Income', 'EXPENSE', '5400', 'PL-FIN'),
  ];
}

export const EXTENDED_COA_PACKS: ExtendedCoaPack[] = [
  {
    id: 'mfg_pro',
    name: 'Manufacturing Pro (Schedule III)',
    vertical: 'Manufacturing',
    description: 'Raw materials, WIP, finished goods, job work, factory power, and scrap recovery.',
    accounts: [
      ...coreLedgerScaffold(),
      acc('1131', 'Raw Materials Inventory', 'ASSET', '1130', 'BS-INV'),
      acc('1132', 'Work in Progress (WIP)', 'ASSET', '1130', 'BS-INV'),
      acc('1133', 'Finished Goods Inventory', 'ASSET', '1130', 'BS-INV'),
      acc('1134', 'Stores, Spares & Consumables', 'ASSET', '1130', 'BS-INV'),
      acc('4110', 'Domestic Product Sales', 'REVENUE', '4100', 'PL-REV'),
      acc('4120', 'Export Product Sales', 'REVENUE', '4100', 'PL-REV'),
      acc('4130', 'Scrap & By-Product Sales', 'REVENUE', '4100', 'PL-REV'),
      acc('5110', 'Raw Material Consumption', 'EXPENSE', '5100', 'PL-COGS'),
      acc('5120', 'Job Work & Subcontracting', 'EXPENSE', '5100', 'PL-COGS', undefined, '194C'),
      acc('5130', 'Factory Power, Fuel & Gas', 'EXPENSE', '5100', 'PL-COGS'),
      acc('5140', 'Freight Inward & Customs Duty', 'EXPENSE', '5100', 'PL-COGS'),
      acc('5150', 'Packing Material Consumed', 'EXPENSE', '5100', 'PL-COGS'),
      acc('5160', 'Direct Factory Labour', 'EXPENSE', '5100', 'PL-COGS'),
    ],
  },
  {
    id: 'retail_fmcg',
    name: 'Retail & FMCG Distribution',
    vertical: 'Retail',
    description: 'Multi-store POS clearing, distributor schemes, shrinkage, and marketplace payouts.',
    accounts: [
      ...coreLedgerScaffold(),
      acc('1116', 'POS Card Settlement A/c', 'ASSET', '1110', 'BS-CB'),
      acc('1117', 'Marketplace Escrow Receivable', 'ASSET', '1110', 'BS-CB'),
      acc('1131', 'Merchandise Stock-in-Trade', 'ASSET', '1130', 'BS-INV'),
      acc('4110', 'In-Store Retail Sales', 'REVENUE', '4100', 'PL-REV'),
      acc('4120', 'Wholesale / B2B Sales', 'REVENUE', '4100', 'PL-REV'),
      acc('4130', 'E-Commerce Marketplace Sales', 'REVENUE', '4100', 'PL-REV'),
      acc('5110', 'Cost of Goods Purchased', 'EXPENSE', '5100', 'PL-COGS'),
      acc('5120', 'Inventory Shrinkage & Damage', 'EXPENSE', '5100', 'PL-COGS'),
      acc('5130', 'Marketplace Commissions & FBA Fees', 'EXPENSE', '5100', 'PL-COGS'),
      acc('5140', 'Scheme & Trade Discounts Given', 'EXPENSE', '5100', 'PL-COGS'),
      acc('5315', 'Store Lease & CAM Charges', 'EXPENSE', '5300', 'PL-OH', undefined, '194I(b)'),
    ],
  },
  {
    id: 'saas_it',
    name: 'IT Services & SaaS Company',
    vertical: 'Technology',
    description: 'Recurring ARR, deferred revenue, cloud infrastructure, contractor payouts, and exports.',
    accounts: [
      ...coreLedgerScaffold(),
      acc('1123', 'Unbilled Revenue (WIP)', 'ASSET', '1120', 'BS-TR'),
      acc('2135', 'Deferred Subscription Revenue', 'LIABILITY', '2130', 'BS-CL'),
      acc('4110', 'SaaS Subscription Revenue (Domestic)', 'REVENUE', '4100', 'PL-REV'),
      acc('4120', 'SaaS Subscription Revenue (Export)', 'REVENUE', '4100', 'PL-REV'),
      acc('4130', 'Implementation & Consulting Fees', 'REVENUE', '4100', 'PL-REV'),
      acc('4140', 'Support & AMC Retainers', 'REVENUE', '4100', 'PL-REV'),
      acc('5110', 'Cloud Hosting (AWS / GCP / Azure)', 'EXPENSE', '5100', 'PL-COGS'),
      acc('5120', 'Third-Party API & Data Licensing', 'EXPENSE', '5100', 'PL-COGS'),
      acc('5130', 'Engineering Contractors', 'EXPENSE', '5100', 'PL-COGS', undefined, '194J(a)'),
      acc('5140', 'Customer Support Tools', 'EXPENSE', '5100', 'PL-COGS'),
      acc('5375', 'Performance Ads & Paid Acquisition', 'EXPENSE', '5300', 'PL-OH'),
    ],
  },
  {
    id: 'healthcare_clinic',
    name: 'Hospital, Clinic & Diagnostics',
    vertical: 'Healthcare',
    description: 'OPD, IPD, pharmacy inventory, TPA/insurance receivables, and doctor professional payouts.',
    accounts: [
      ...coreLedgerScaffold(),
      acc('1123', 'TPA & Insurance Receivables', 'ASSET', '1120', 'BS-TR'),
      acc('1131', 'Pharmacy Stock', 'ASSET', '1130', 'BS-INV'),
      acc('1132', 'Surgical & Lab Consumables', 'ASSET', '1130', 'BS-INV'),
      acc('4110', 'OPD Consultation Fees (Exempt)', 'REVENUE', '4100', 'PL-REV'),
      acc('4120', 'IPD Bed & Nursing Charges', 'REVENUE', '4100', 'PL-REV'),
      acc('4130', 'Pathology & Radiology Income', 'REVENUE', '4100', 'PL-REV'),
      acc('4140', 'Pharmacy Sales (Taxable)', 'REVENUE', '4100', 'PL-REV'),
      acc('5110', 'Medicines & Pharmacy Purchases', 'EXPENSE', '5100', 'PL-COGS'),
      acc('5120', 'Reagents & Lab Kits', 'EXPENSE', '5100', 'PL-COGS'),
      acc('5130', 'Consultant Doctor Payouts', 'EXPENSE', '5100', 'PL-COGS', undefined, '194J(b)'),
      acc('5355', 'Medical Equipment AMC', 'EXPENSE', '5300', 'PL-OH', undefined, '194C'),
      acc('5356', 'Biomedical Waste Disposal', 'EXPENSE', '5300', 'PL-OH'),
    ],
  },
  {
    id: 'construction_infra',
    name: 'Construction & EPC Contracting',
    vertical: 'Construction',
    description: 'Retention money, mobilization advances, site material WIP, subcontractor RA bills.',
    accounts: [
      ...coreLedgerScaffold(),
      acc('1123', 'Retention Money Receivable', 'ASSET', '1120', 'BS-TR'),
      acc('1131', 'Project Site WIP', 'ASSET', '1130', 'BS-INV'),
      acc('1132', 'Cement, Steel & Aggregates Stock', 'ASSET', '1130', 'BS-INV'),
      acc('2113', 'Subcontractor Retention Payable', 'LIABILITY', '2100', 'BS-TP'),
      acc('2135', 'Client Mobilization Advance', 'LIABILITY', '2130', 'BS-CL'),
      acc('4110', 'Contract RA Bill Revenue', 'REVENUE', '4100', 'PL-REV'),
      acc('4120', 'Extra Work & Variation Claims', 'REVENUE', '4100', 'PL-REV'),
      acc('5110', 'Civil & Structural Material', 'EXPENSE', '5100', 'PL-COGS'),
      acc('5120', 'Subcontractor Labour Contracts', 'EXPENSE', '5100', 'PL-COGS', undefined, '194C'),
      acc('5130', 'Machinery & Crane Hire', 'EXPENSE', '5100', 'PL-COGS', undefined, '194I(a)'),
      acc('5140', 'Site Fuel, Diesel & Safety Gear', 'EXPENSE', '5100', 'PL-COGS'),
    ],
  },
  {
    id: 'logistics_3pl',
    name: 'Logistics, Fleet & 3PL',
    vertical: 'Logistics',
    description: 'Freight billing, fleet fuel/fastag, driver advances, warehousing, and transporter payouts.',
    accounts: [
      ...coreLedgerScaffold(),
      acc('1116', 'FASTag & Fuel Card Wallet', 'ASSET', '1110', 'BS-CB'),
      acc('1156', 'Driver Trip Advances', 'ASSET', '1150', 'BS-ADV'),
      acc('4110', 'FTL / LTL Freight Revenue', 'REVENUE', '4100', 'PL-REV'),
      acc('4120', 'Warehousing & Handling Income', 'REVENUE', '4100', 'PL-REV'),
      acc('4130', 'Customs Clearance & Agency Fees', 'REVENUE', '4100', 'PL-REV'),
      acc('5110', 'Diesel & Fleet Fuel', 'EXPENSE', '5100', 'PL-COGS'),
      acc('5120', 'Toll, Permit & Border Taxes', 'EXPENSE', '5100', 'PL-COGS'),
      acc('5130', 'Market Vehicle Hire / Lorry Freight', 'EXPENSE', '5100', 'PL-COGS', undefined, '194C'),
      acc('5140', 'Driver Trip Allowances (Batta)', 'EXPENSE', '5100', 'PL-COGS'),
      acc('5150', 'Tyres, Oil & Fleet Servicing', 'EXPENSE', '5100', 'PL-COGS'),
    ],
  },
];

export function getExtendedCoaPackById(id: string): ExtendedCoaPack | undefined {
  return EXTENDED_COA_PACKS.find((p) => p.id === id);
}

export function listExtendedCoaSummary(): Array<{
  id: string;
  name: string;
  vertical: string;
  description: string;
  accountCount: number;
  byType: Record<string, number>;
}> {
  return EXTENDED_COA_PACKS.map((p) => {
    const byType: Record<string, number> = { ASSET: 0, LIABILITY: 0, EQUITY: 0, REVENUE: 0, EXPENSE: 0 };
    for (const a of p.accounts) byType[a.type] = (byType[a.type] ?? 0) + 1;
    return {
      id: p.id,
      name: p.name,
      vertical: p.vertical,
      description: p.description,
      accountCount: p.accounts.length,
      byType,
    };
  });
}

