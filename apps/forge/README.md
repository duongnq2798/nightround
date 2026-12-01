# @nightround/forge

The Nightround Forge app: live triage of Jira Service Management requests, the "Complaint determination" issue panel, the Resolve gate and the safety net. The design is in `docs/superpowers/specs/2026-11-18-nightround-design.md`; this app was built by Plan 3.

- `src/domain/`: pure logic, unit-tested.
- `src/services/`: what the app does, tested against in-memory fakes of the ports in `src/ports.ts`.
- `src/infra/`: Forge adapters for those ports (Jira REST, Forge SQL, KVS, LLM, queue).
- `src/handlers/`: triggers, the queue consumers and the two Custom UI resolvers.
- `static/app/`: the panel and the admin page (React + Atlaskit, one Vite build each).

The `forge` on a developer's PATH may be another tool. Run Atlassian's CLI through the proof script, which also saves masked output:

    FORGE_NODE=<node 24.22+> bash apps/forge/scripts/proof.sh deploy forge deploy -e development
