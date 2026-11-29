# ledgercore

Deterministic double-entry accounting ledger, multi-tier tax engine (CGST/SGST/IGST, reverse-charge, tax-inclusive extraction), and automated bank statement reconciliation engine backed by transactional SQLite persistence and append-only audit logs.

## Running Tests

```bash
npm test
```

## Containerized Verification

```bash
docker build -t ledgercore-test .
docker run --rm ledgercore-test
```

