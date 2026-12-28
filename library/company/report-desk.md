---
title: Report Desk project review
kind: project
access: everyone
status: current
updated: 2026-04-14
---
## What it does
Report Desk builds the weekly store report without copying and pasting. It launched in March 2026 for the Tulsa, Dallas and Wichita regions. The other two regions still build the report by hand. The internal code is KH-REP.

## What worked
Managers in the three live regions went from about three hours of report work a week to 20 minutes. The report uses fixed SQL queries, so the numbers match the finance team's numbers every time.

## What is missing
Report Desk only covers sales in shops. It does not include online orders or stock levels. Managers ask for both, and some still keep a spreadsheet beside it.

## What we learned
The first version let AI write the numbers in the summary. Two of the first 40 reports had a wrong total, so we moved every number to SQL. AI now writes only the short comment under the table.
