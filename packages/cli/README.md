# @nightround/cli

From a clone, run `npm run build` once, then use `npx nightround …` or `npm run nightround -- …`.

    nightround udi "(01)09520000123451(17)280531(10)2406A"
    nightround screen --text "The cartridge leaked and the patient went to the ER"
    nightround eval eval/dev/cases.json --min-recall 0.85
    nightround scan examples/jira-export-sample.csv
    nightround scan zendesk.csv --format csv --map "id=Id,summary=Subject,text=Description,closed=Solved at"

| Command | What it does |
|---|---|
| `udi <text...>` | Finds GS1 and HIBCC UDIs and lots; `--json` for scripts |
| `screen [file] [--text]` | Screens one ticket with the rules engine |
| `eval <file>` | Measures recall and false alarm rate; `--min-recall` and `--max-false-alarm` set exit codes for CI |
| `scan <file>` | Runs a Night round over a help desk export and writes `nightround-report.html`, `.json` and `.csv` |

`scan` options: `--out <basename>` sets the report path without extension (default `nightround-report`), `--emit` picks the outputs (`html,json,csv`), and `--format` forces `jira-csv`, `csv` or `json` instead of auto-detecting. A report never overwrites its input file.

`scan` reads a Jira CSV export directly (it understands repeated `Comment` columns). For other help desks, export to CSV and map the columns with `--map`. Everything runs locally; nothing is sent anywhere. CSV output neutralises spreadsheet formulas, and the HTML report escapes all ticket text.

Results are decision support only. A qualified person must evaluate every flagged ticket.
