# Nightround

Nightround finds the medical device complaints your support desk closed as ordinary tickets, and stops new ones from closing unevaluated. It runs on Jira Service Management.

This repository holds the open-source building blocks of Nightround; the Forge app is built on top of them:

| Package | What it does |
|---|---|
| `@nightround/udi` | Parses GS1 and HIBCC Unique Device Identifiers and lot numbers from free text |
| `@nightround/contract` | The versioned data contract: issue property schemas and shared vocabulary |
| `@nightround/screening` | The complaint screening engine: rules, negation, optional LLM confirmation |
| `@nightround/cli` | `nightround` command line: parse UDIs, screen text, run evaluations, scan help desk exports |

## Develop

Requirements: Node.js 24 or newer.

    npm install
    npm run check

`npm run check` runs Biome, the TypeScript build, all tests and the dev evaluation gate.

Try the engine without installing anything in Jira:

    npm run build
    npm run nightround -- screen --text "How do I stop the occlusion alarm? My glucose was 340."
    npm run nightround -- scan examples/jira-export-sample.csv

Nightround is decision support. It is not validated software, it does not submit regulatory reports, and it does not replace the people responsible for complaint handling.
