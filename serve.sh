#!/usr/bin/env bash
cd "$(dirname "$0")" || exit 1
echo "Serving REFLECTION Year-in-Review Analyst at http://127.0.0.1:4173/"
PORT=4173 exec python3 server.py
