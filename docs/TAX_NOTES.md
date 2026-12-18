# LedgerCore Tax & Statutory Notes

- **Integer Minor Units:** All monetary amounts are stored and computed as integer minor units (paise/cents) with banker's rounding (`roundHalfEven`) at the documented rounding boundary.
- **Editable Statutory Rates:** PF, ESI, and state Professional Tax rates/ceilings in `statutory_rates` are editable in the UI and database. A qualified chartered accountant or tax professional must verify all rates, HSN/SAC codes, and return filings before submission to government portals.

