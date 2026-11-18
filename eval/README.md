# Evaluation sets

Two sets measure the screening engine.

- `blind/` was written before any screening rule existed, by an author who never saw the rules. It is frozen: `FROZEN.sha256` holds its hash, and a test fails if it changes. **Never tune rules against it.** It is reported, never used as a CI gate.
- `dev/` is the working set. Rules may be tuned against it, and CI gates on it.

## Labels

- `complaint`: the ticket alleges a deficiency in the identity, quality, durability, reliability, usability, safety or performance of a released device, or of a service that affects its performance (ISO 13485:2016 §3.4). Phrasing does not matter: a how-to question, a billing request or a thank-you note can carry a complaint.
- `not_complaint`: no such allegation. Hypothetical questions, explicit statements that the device works, and harm with no link to the device are not complaints.
- `harm`: true when the ticket reports death, injury, hospital or emergency care, or an abnormal clinical value, whether or not it is a complaint.

A ticket is flagged when the engine returns `likely` or `possible`.

- **Recall** = flagged complaints / all complaints.
- **False alarm rate** = flagged non-complaints / all non-complaints.
