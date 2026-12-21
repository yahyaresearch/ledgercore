# LedgerCore Tax Notes (India GST & TDS)

## GST Supply Determination
- **Intra-state supply:** When Supplier State Code equals Place of Supply State Code, tax splits equally into **CGST + SGST**.
- **Inter-state supply:** When Supplier State Code differs from Place of Supply State Code, tax applies as **IGST**.
- State codes follow the standard 2-digit GST registry defined in `src/reference/gst_states.ts`.

## GSTIN Validation
GSTIN strings are checked against the 15-character uppercase pattern and validated against known GST state/UT codes before return generation.

## TDS Reference & Overrides
- Default thresholds and rates for sections `192`, `194A`, `194C`, `194H`, `194I`, `194IA`, `194J`, `194O`, `194Q`, `195`, and `206C(1H)` live in `src/reference/tds_sections.ts`.
- Higher rates automatically apply when PAN is missing (`noPanRateBps`).
- Lower-deduction certificate rates can override the default per vendor/deductee.

## Important Disclaimer
Reference rates, thresholds, and HSN/SAC defaults are provided as starting baselines. Always verify statutory rates and filing deadlines against current CBIC/CBDT notifications with a qualified chartered accountant before filing returns.
