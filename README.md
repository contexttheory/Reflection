# REFLECTION — GenAI Year-in-Review Analyst

A GenAI-powered assistant that turns a person's or team's year into honest, evidence-backed reflection—combining multi-format ingestion (`.md`, `.txt`, `.ics`, `.csv`, `.json`), verbatim quote verification, deterministic Jan–Dec coverage, interactive Q&A and conclusion reshaping, a 90-day plan, and a privacy-safe 7-theme recap story.

## Features
- **Multi-format Ingestion**: Drop or paste journals, notes, calendar exports (`.ics`), spreadsheets (`.csv`), and JSON logs.
- **Honest Evidence & Citations**: Uncovers **Patterns**, **Turning Points**, and **Blind Spots** verified against verbatim quotes, with deterministic Jan–Dec coverage gaps.
- **Ask & Challenge**: Interrogate your year via grounded Q&A or challenge conclusions to reshape them and refresh your 90-day plan.
- **Privacy Firewall**: Mark files as `Private` or tag inline `[PRIVATE]...[/PRIVATE]` / `#private`—deterministically stripped (`0 bytes of private data sent`) before generating any shareable story.
- **7-Theme Story Player & PNG Export**: Preview and export your recap across `Pop`, `Paper`, `Sport`, `Glow`, `Receipt`, `Arcade`, and `Film` themes.

## Run Locally
```bash
GEMINI_API_KEY="your-gemini-api-key" bash serve.sh
```
Open `http://127.0.0.1:4173/`. Without `GEMINI_API_KEY`, the app runs in offline Demo Mode.
