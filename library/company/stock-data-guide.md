---
title: Guide to the stock data
kind: data
access: everyone
status: current
updated: 2026-07-22
---
## Where it is
Stock levels come from the shop system and are copied to the warehouse table stock_level every four hours. They are not live.

## How far to trust it
About 6% of items show a wrong count at any time, mostly after deliveries that nobody scanned. Negative counts mean that an item was sold before its delivery was scanned.

## Good uses
The data is good enough to plan next week's order. It is not good enough to promise a customer that an item is on the shelf.
