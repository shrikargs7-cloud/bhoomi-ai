# Architecture diagrams

`flow.svg` and `specification.svg` were regenerated on 2026-11-25 to match the
code. The previous versions said "Run Rules R1–R5" and routed remediation off
R1/R3 only, which understated the engine by ten rules and showed none of the
verification gating.

What changed in the flow:

- Rules R1–R15 plus the geometric R12G, not R1–R5.
- Background extraction with reported stages, between upload and perception.
- The document version chain, so re-uploads supersede rather than overwrite.
- Per-rule execution status, with any failure marking the analysis incomplete.
- The goal gate: the same finding blocks a sale and is advisory for a succession.
- Three-layer progress, with only evidence or a reviewer able to clear a blocker.
- The evidence loop back into re-analysis.
- The vanished-finding gate, which distinguishes resolved from unconfirmed.
- The retention sweep.
- A closing panel of what the system does not claim.

`specification.svg` is now a status board rather than a day-by-day plan: built,
next, and blocked on something outside the codebase — with the calibration of
every number stated on the face of it, since that is what a judge or a bank
will ask about first.
