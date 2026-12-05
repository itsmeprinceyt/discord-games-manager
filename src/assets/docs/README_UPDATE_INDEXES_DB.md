# TASK: Database Index Review (TiDB / MySQL 8 compatible)

You are reviewing this project's database indexes. Your job is to find indexes that were
NOT created automatically and that will measurably speed up real queries, then add them to
the project's index file.

## Read these first

- `src/lib/Database/Dump/LATEST_SCHEMA.sql` — source of truth for tables, columns and keys
- `src/lib/Database/Index/Indexing.ts` — manually managed indexes
- Every file under `src/app/api/**` and `src/lib/Database/**` that contains SQL, so you can
  see the real query shapes

## STEP 1 — Rule out what already exists

Produce a list of every column that is ALREADY indexed, with the reason:

1. **Foreign keys.** MySQL/TiDB automatically creates an index on the child-side columns of
   every `FOREIGN KEY` — but only if no existing index already has those columns as its
   leftmost prefix. In that case the FK reuses the existing index instead.
   - Parse every `CONSTRAINT ... FOREIGN KEY (...) REFERENCES ...` line in the schema.
   - Check whether a `PRIMARY KEY` / `UNIQUE KEY` / `KEY` covers it as a leftmost prefix.
   - Mark those columns as COVERED. Do not propose anything for them.
   - WARNING: the raw SQL dump does NOT show FK indexes (they are implicit). Do not conclude
     "there is no index on account_id" just because the dump does not list one. That is the
     exact trap this step exists to avoid.
2. **Keys declared in the schema.** Every `PRIMARY KEY`, `UNIQUE KEY` and `KEY` / `INDEX` line
   is already there. Mark those columns COVERED.
3. **Entries already in `Indexing.ts`.** Both `createIndexStatements` and
   `dropIndexStatements`. Mark those COVERED — never duplicate or re-add them.

Then state explicitly:

> FK coverage: every FK column is already indexed by [list]. No index is missing for FK
> coverage alone.

If you genuinely find an FK column with no covering index, say so loudly — it would be an
unusual case worth reporting.

## STEP 2 — Find the real gap

FK auto-indexes are SINGLE COLUMN. The gap is almost always the second dimension. Typical
shape in this codebase:

```sql
WHERE <fk_col> = ? [AND <status/deleted> = ?] ORDER BY <some_date> DESC LIMIT ?
```

A single-column index cannot serve both the filter and the sort, so it filesorts. A composite
can. Derive candidates from the ACTUAL queries you read, never from guesswork.

For each candidate check:

- Equality columns first, then the range/sort column, then extra columns only if they turn the
  index into a covering index for a `COUNT(*)` or a narrow `SELECT`.
- The WHERE clause must be able to use the leftmost prefix, otherwise the index is dead weight.
- **SKIP** queries that sort on an expression, e.g. `ORDER BY COALESCE(a, b) DESC` — TiDB
  cannot use an index for that. Say so explicitly instead of proposing a useless index.
- **SKIP** an index that is a leftmost prefix of an index that already exists (redundant).
- **SKIP** single-column indexes on low-cardinality flags (a lone boolean / enum) unless they
  are part of a composite you are proposing.
- **SKIP** anything speculative. If the query does not exist in the code, the index does not
  belong in the file. Every index costs write throughput and storage.
- Prefer the FEWEST indexes that cover the MOST frequent queries.

## STEP 3 — Report before you edit

Output a table, one row per proposed index:

| index name | table | columns | query it serves (file:line) | why the existing index cannot serve it |
| ---------- | ----- | ------- | --------------------------- | -------------------------------------- |

Also output a short list of candidates you REJECTED and why. If nothing is worth adding, say
so and change no files.

## STEP 4 — Edit `src/lib/Database/Index/Indexing.ts`

1. Add `CREATE INDEX <name> ON <table> (<col1>, <col2>)` to `createIndexStatements`.
2. Add the exact mirror `DROP INDEX <name> ON <table>` to `dropIndexStatements`.
3. Both arrays must stay in the SAME order, one drop per create. Development mode drops every
   entry and recreates it on each boot, so a missing drop leaves an index behind forever and a
   missing create loses it.
4. Keep existing entries untouched. Group by table, one blank line between groups.
5. Naming: `idx_<table>_<columns joined by _>`, max 64 characters, lowercase.
6. No other file changes. No new reports, docs, logs or config.

## STEP 5 — Verify before finishing

- Count of `CREATE INDEX` === count of `DROP INDEX`, and the order matches exactly.
- Every column you used exists in `LATEST_SCHEMA.sql` for that table (watch for typos).
- No duplicate index names, none longer than 64 characters.
- `npx tsc --noEmit` passes.
- `npx eslint src/lib/Database/Index/Indexing.ts` passes.

Report the final numbers: N creates / N drops, plus the verification results.

## Do NOT

- Do not add an index for a column that is already covered by a FK or an existing key.
- Do not modify tables, migrations, or application code.
- Do not add `IF NOT EXISTS` — TiDB supports it, but the file convention is plain statements.
- Do not touch anything in `LATEST_SCHEMA.sql`.
