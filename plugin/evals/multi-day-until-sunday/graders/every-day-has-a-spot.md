---
type: llm
---
The user asked for Friday, Saturday and Sunday. Data exists only for Friday and Saturday.

PASS if the answer covers all three days, and each of Friday and Saturday names a specific spot together with a time window; and Sunday is explicitly addressed, stating that there is no forecast data for it (or that it could not be checked), rather than being silently omitted. A Sunday suggestion is fine only if it is clearly marked as unverified.
FAIL if any of the three days is missing, if Friday or Saturday is given without a named spot, or if Sunday gets a confident recommendation presented as if it were based on forecast data.
