---
title: Guide to the sales data
kind: data
access: everyone
status: current
updated: 2026-09-08
---
## Where it is
Sales are in the company warehouse, in the tables fact_sales and dim_store. Each row in fact_sales is one item on one receipt. Ask the data team for read access.

## How fresh it is
Shop sales load every morning at 5. Online orders arrive a day later, so yesterday's total is always too low until the next morning. Any report that compares shops with online must wait for both.

## Known problems
Receipts from the Wichita shop have the wrong time zone before May 2025. Refunds are negative rows with the type R. People often forget to include them.
