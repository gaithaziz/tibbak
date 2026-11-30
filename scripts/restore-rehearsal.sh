#!/usr/bin/env bash
# Rehearses a full restore: dump a database, restore it into a scratch database, and compare row counts of every table.
# Usage: scripts/restore-rehearsal.sh <source-url> <admin-url> [scratch-db-name]
#   source-url  a connection string that can read everything (the migrator/owner role)
#   admin-url   a connection string to the same server that can CREATE and DROP databases (any database on it)
# For the real thing, point source-url at a Neon branch created from a point in time (docs/RUNBOOK.md › Restore).
# If your local pg_dump is older than the server (Postgres 17 here), set PG_DOCKER=<container> (for example
# clinicthing-postgres-1) and the tools run inside that container; connection strings keep the host port (5433 → 5432).
# Prints table names and counts only; never row contents.
set -euo pipefail

pg() { if [ -n "${PG_DOCKER:-}" ]; then docker exec -i "$PG_DOCKER" "$@"; else "$@"; fi; }
inside() { if [ -n "${PG_DOCKER:-}" ]; then printf '%s' "$1" | sed -E 's#@(localhost|127\.0\.0\.1):[0-9]+#@localhost:5432#'; else printf '%s' "$1"; fi; }

SRC="$(inside "${1:?source url}")"
ADMIN="$(inside "${2:?admin url}")"
SCRATCH="${3:-tebbak_restore_check}"
DIR="$(mktemp -d)"
trap 'rm -rf "$DIR"' EXIT

echo "1/4 dumping source"
pg pg_dump --format=custom --no-owner --no-privileges "$SRC" > "$DIR/dump.pgc"
echo "    $(du -h "$DIR/dump.pgc" | cut -f1)"

echo "2/4 creating scratch database $SCRATCH"
pg psql "$ADMIN" -v ON_ERROR_STOP=1 -q -c "DROP DATABASE IF EXISTS \"$SCRATCH\"" -c "CREATE DATABASE \"$SCRATCH\""
SCRATCH_URL="$(printf '%s' "$ADMIN" | sed -E "s#/[^/?]+(\?.*)?\$#/$SCRATCH\1#")"

echo "3/4 restoring"
pg pg_restore --no-owner --no-privileges --exit-on-error --dbname "$SCRATCH_URL" < "$DIR/dump.pgc"

echo "4/4 comparing row counts"
COUNTS='select format($$%s.%s$$, schemaname, relname) as t, (xpath($$/row/c/text()$$, query_to_xml(format($$select count(*) as c from %I.%I$$, schemaname, relname), false, true, $$$$)))[1]::text::bigint as n from pg_stat_user_tables order by 1'
pg psql "$SRC" -At -F ' ' -c "$COUNTS" > "$DIR/src.txt"
pg psql "$SCRATCH_URL" -At -F ' ' -c "$COUNTS" > "$DIR/dst.txt"
if diff -u "$DIR/src.txt" "$DIR/dst.txt" > "$DIR/diff.txt"; then
  echo "OK: $(wc -l < "$DIR/src.txt" | tr -d ' ') tables, $(awk '{s+=$2} END {print s}' "$DIR/src.txt") rows, identical in the restored copy"
  RESULT=0
else
  echo "MISMATCH:"; cat "$DIR/diff.txt"; RESULT=1
fi

pg psql "$ADMIN" -q -c "DROP DATABASE IF EXISTS \"$SCRATCH\""
exit $RESULT
