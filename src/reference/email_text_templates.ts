export interface MessageTemplate {
  id: string;
  key: string;
  lang: 'en' | 'hi' | 'mr';
  subject: string;
  body: string;
  mergeFields: string[];
}

const BASE_KEYS: Array<{ key: string; en: [string, string]; hi: [string, string]; mr: [string, string]; fields: string[] }> = [
  {
    key: 'invoice_send',
    fields: ['customerName', 'invoiceNumber', 'amount', 'dueDate', 'businessName'],
    en: ['Invoice {{invoiceNumber}} from {{businessName}}', 'Hello {{customerName}}, please find invoice {{invoiceNumber}} for {{amount}}, due on {{dueDate}}.'],
    hi: ['{{businessName}} se bijak {{invoiceNumber}}', 'Namaste {{customerName}}, aapka bijak {{invoiceNumber}} rashi {{amount}} deya tithi {{dueDate}} hai.'],
    mr: ['{{businessName}} kadun bijak {{invoiceNumber}}', 'Namaskar {{customerName}}, tumche bijak {{invoiceNumber}} rakkam {{amount}} antim tarikh {{dueDate}} aahe.'],
  },
  {
    key: 'reminder_1',
    fields: ['customerName', 'invoiceNumber', 'amount', 'dueDate'],
    en: ['Friendly reminder: Invoice {{invoiceNumber}}', 'Hello {{customerName}}, invoice {{invoiceNumber}} for {{amount}} is due on {{dueDate}}.'],
    hi: ['Smaran patra: bijak {{invoiceNumber}}', 'Namaste {{customerName}}, bijak {{invoiceNumber}} ({{amount}}) ki tithi {{dueDate}} hai.'],
    mr: ['Athavan: bijak {{invoiceNumber}}', 'Namaskar {{customerName}}, bijak {{invoiceNumber}} ({{amount}}) chi tarikh {{dueDate}} aahe.'],
  },
  {
    key: 'reminder_2',
    fields: ['customerName', 'invoiceNumber', 'amount', 'daysOverdue'],
    en: ['Overdue notice: Invoice {{invoiceNumber}}', 'Hello {{customerName}}, invoice {{invoiceNumber}} for {{amount}} is overdue by {{daysOverdue}} days.'],
    hi: ['Bakaya suchna: bijak {{invoiceNumber}}', 'Namaste {{customerName}}, bijak {{invoiceNumber}} ({{amount}}) {{daysOverdue}} din se bakaya hai.'],
    mr: ['Thakit suchna: bijak {{invoiceNumber}}', 'Namaskar {{customerName}}, bijak {{invoiceNumber}} ({{amount}}) {{daysOverdue}} divas thakit aahe.'],
  },
  {
    key: 'receipt_send',
    fields: ['customerName', 'receiptNumber', 'amount', 'businessName'],
    en: ['Payment received: {{receiptNumber}}', 'Thank you {{customerName}}. We received {{amount}} under receipt {{receiptNumber}}.'],
    hi: ['Bhugtan prapt: {{receiptNumber}}', 'Dhanyawad {{customerName}}. Hamein {{amount}} rasid {{receiptNumber}} mein prapt hue.'],
    mr: ['Deyak prapt: {{receiptNumber}}', 'Dhanyavad {{customerName}}. Amhala {{amount}} pavti {{receiptNumber}} nusar prapt jhale.'],
  },
  {
    key: 'statement_send',
    fields: ['customerName', 'period', 'closingBalance', 'businessName'],
    en: ['Account statement for {{period}}', 'Hello {{customerName}}, your closing balance for {{period}} is {{closingBalance}}.'],
    hi: ['Khata vivaran {{period}}', 'Namaste {{customerName}}, {{period}} ka antim shesh {{closingBalance}} hai.'],
    mr: ['Khate utara {{period}}', 'Namaskar {{customerName}}, {{period}} chi antim baki {{closingBalance}} aahe.'],
  },
  {
    key: 'quote_followup',
    fields: ['customerName', 'quoteNumber', 'amount', 'validUntil'],
    en: ['Follow-up on quotation {{quoteNumber}}', 'Hello {{customerName}}, quotation {{quoteNumber}} for {{amount}} is valid until {{validUntil}}.'],
    hi: ['Quotation {{quoteNumber}} par follow-up', 'Namaste {{customerName}}, quotation {{quoteNumber}} ({{amount}}) {{validUntil}} tak manya hai.'],
    mr: ['Quotation {{quoteNumber}} follow-up', 'Namaskar {{customerName}}, quotation {{quoteNumber}} ({{amount}}) {{validUntil}} paryant vaidh aahe.'],
  },
  {
    key: 'po_send',
    fields: ['vendorName', 'poNumber', 'amount', 'deliveryDate'],
    en: ['Purchase Order {{poNumber}}', 'Hello {{vendorName}}, please review PO {{poNumber}} for {{amount}}, expected by {{deliveryDate}}.'],
    hi: ['Kharid adesh {{poNumber}}', 'Namaste {{vendorName}}, PO {{poNumber}} ({{amount}}) {{deliveryDate}} tak apekshit hai.'],
    mr: ['Kharedi adesh {{poNumber}}', 'Namaskar {{vendorName}}, PO {{poNumber}} ({{amount}}) {{deliveryDate}} paryant apekshit aahe.'],
  },
  {
    key: 'payroll_slip',
    fields: ['employeeName', 'month', 'netPay'],
    en: ['Payslip for {{month}}', 'Hello {{employeeName}}, your net pay for {{month}} is {{netPay}}.'],
    hi: ['Vetan parchi {{month}}', 'Namaste {{employeeName}}, {{month}} ka net vetan {{netPay}} hai.'],
    mr: ['Pagar patrak {{month}}', 'Namaskar {{employeeName}}, {{month}} cha nivval pagar {{netPay}} aahe.'],
  },
  {
    key: 'portal_link',
    fields: ['partyName', 'portalUrl', 'businessName'],
    en: ['Your {{businessName}} portal link', 'Hello {{partyName}}, access your invoices and statements at {{portalUrl}}.'],
    hi: ['{{businessName}} portal link', 'Namaste {{partyName}}, apne bijak aur vivaran yahan dekhein: {{portalUrl}}.'],
    mr: ['{{businessName}} portal link', 'Namaskar {{partyName}}, tumchi bijake aani utare yethun paha: {{portalUrl}}.'],
  },
  {
    key: 'compliance_due',
    fields: ['title', 'dueDate', 'authority'],
    en: ['Upcoming deadline: {{title}}', 'Reminder: {{authority}} filing "{{title}}" is due on {{dueDate}}.'],
    hi: ['Aagami antim tithi: {{title}}', 'Smaran: {{authority}} filing "{{title}}" ki tithi {{dueDate}} hai.'],
    mr: ['Yenari antim tarikh: {{title}}', 'Athavan: {{authority}} filing "{{title}}" chi tarikh {{dueDate}} aahe.'],
  },
];

export const EMAIL_TEXT_TEMPLATES: MessageTemplate[] = BASE_KEYS.flatMap((entry) => [
  { id: `${entry.key}_en`, key: entry.key, lang: 'en' as const, subject: entry.en[0], body: entry.en[1], mergeFields: entry.fields },
  { id: `${entry.key}_hi`, key: entry.key, lang: 'hi' as const, subject: entry.hi[0], body: entry.hi[1], mergeFields: entry.fields },
  { id: `${entry.key}_mr`, key: entry.key, lang: 'mr' as const, subject: entry.mr[0], body: entry.mr[1], mergeFields: entry.fields },
]);

export function renderMessageTemplate(template: MessageTemplate, values: Record<string, string>): { subject: string; body: string } {
  const replace = (text: string) =>
    text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => (values[k] !== undefined ? String(values[k]) : `{{${k}}}`));
  return { subject: replace(template.subject), body: replace(template.body) };
}

