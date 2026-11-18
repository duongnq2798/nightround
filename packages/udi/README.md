# @nightround/udi

Find and validate Unique Device Identifiers in free text, the way support tickets contain them.

- GS1 human-readable form, e.g. `(01)09520000123451(17)280531(10)2406A(21)TD0012345`
- GS1 raw element strings with a symbology identifier and GS separators
- HIBCC primary and secondary data (`$`, `$$7`, `$$2`, `$$3`, `$$MMYY`) with the mod-43 check character
- Free-text lots such as "Lot 2406A", "lot no. 2406a", "batch #B-7781"

```ts
import { extractDeviceIdentifiers } from '@nightround/udi';

const { udis, lots } = extractDeviceIdentifiers('UDI (01)09520000123451(17)280531(10)2406A');
// udis[0] => { issuer: 'GS1', di: '09520000123451', lot: '2406A', expiry: '2028-05-31', valid: true, errors: [] }
// lots    => ['2406A']
```

Invalid codes that clearly look like UDIs are returned with `valid: false` and a reason in `errors`, so a reviewer can see a mistyped UDI instead of losing it; lowercase HIBCC-like text and raw digit runs are reported only when they validate. Raw digit runs are only reported when the GTIN check digit is valid.

Limits: a raw GS1 string without GS separators is only reliable when the variable-length field (lot or serial) comes last. GS1 Digital Link URLs are not parsed yet.

The example GTINs use the GS1 prefix 952, which GS1 reserves for demonstrations and examples.
