# IPSGM Desktop

Offline, single-user desktop application for managing the Inter Polytechnic Sports and Games Meet.

## Stack
- Python 3.11+
- CustomTkinter
- openpyxl for `.xlsx` and `.xlsm` workbook reading
- SQLite via Python's built-in sqlite3 module
- No remote database or database server

## Setup
```bash
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\\Scripts\\activate
python -m pip install -r requirements.txt
python main.py
```

Run these commands from the `desktop/` directory.

## Tests
```bash
python -m unittest discover -s tests -v
```

## Local data
The database is created automatically:
- Linux: `~/.local/share/ipsgm-desktop/ipsgm.sqlite3`
- Windows: `%LOCALAPPDATA%\\IPSGM Desktop\\ipsgm.sqlite3`

Set `IPSGM_DATA_DIR` to use another data directory. Local database files are excluded from Git.

## Implemented
- SQLite connection and migrations
- Competition levels: Regional and State
- College create, list, search, update and soft deactivation
- College code uniqueness and required-field/email validation
- CustomTkinter college management screen
- Adaptive participant workbook parser: scans worksheets for likely header rows, suggests canonical field mappings using aliases/fuzzy matching, and retains source rows for manual mapping
- Editable column mapping screen with per-worksheet field selectors
- Participant data validation for required names/PINs, duplicate PINs, gender normalization, DOB parsing and review warnings
- Optional local LLM mapping assistant through a llama.cpp-compatible local HTTP server
- Participant data validator: normalizes names, PINs, gender and dates; reports missing required fields, duplicate PINs and review warnings without silently guessing

## Next
Phase 2 in progress: adaptive workbook structure detection and mapping suggestions are implemented. Mapping confidence is shown for review; no participant data is imported yet. Next: improve model installation/setup UX, strengthen workbook edge-case handling, then implement eligibility checks and transactional SQLite import.

## Optional local AI mapping assistant

The import workflow works without AI. The AI button only proposes column mappings; an operator must review them before validation. No workbook is uploaded to a cloud service. The assistant sends column headings and up to five sample rows to the local model server on the same computer.

The app expects a llama.cpp-compatible server at `http://127.0.0.1:9931/v1/chat/completions`.

Recommended model choices:

- **Light:** `ggml-org/Qwen3.5-0.8B-GGUF` — use on modest college PCs; lower quality but small.
- **Balanced:** `Qwen2.5-3B-Instruct` in a Q4 GGUF quantization — better mapping reasoning; prefer a machine with 8 GB or more RAM.

Install a current llama.cpp build separately, then start the server with the selected GGUF model. Example for the light model:

```bash
llama-server -hf ggml-org/Qwen3.5-0.8B-GGUF -c 4096 --host 127.0.0.1 --port 9931
```

For the balanced model, use its Q4 GGUF file with `-m /path/to/model.gguf` instead. Keep the server bound to `127.0.0.1`; the assistant does not need a network service or cloud API.

Model download is a one-time setup per computer/model. The first download needs internet; subsequent use can be offline. Actual speed depends on CPU, available RAM and storage. The 0.8B model is the default recommendation for lower-spec systems; the 3B option is not guaranteed to run smoothly on every 8 GB PC.
