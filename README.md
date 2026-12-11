# Slimo

**A live board for the busiest Solana tokens.**

[![Live site](https://img.shields.io/badge/site-slimo.directory-4d33f9)](https://slimo.directory)
![Chain](https://img.shields.io/badge/chain-Solana-05e8ba)

- **Chain:** Solana mainnet (RPC `https://solana-rpc.publicnode.com`)
- **Contract address:** _not stated yet_ (placeholder; set it in `src/register.js`)

## Overview

Slimo is a single static page. It reads public market feeds from the browser, keeps the most boosted Solana tokens on one board, and refreshes the figures every minute while the tab is visible. There is no backend, no account and no key.

Row one of the board is reserved for the Slimo token. Until a contract address is stated it shows the logo and a placeholder; once stated it shows live data for that address.

## Features

- Ten-row market board: price, 24h change, 24h volume and liquidity (shown as `-` when a pair has no liquidity field)
- Live ticker built from the same data
- Filter by symbol, name or address, with an address check that compares pasted addresses against the register
- Skeleton loading, count-up with change flash, spring-based reveals, scroll progress, and full `prefers-reduced-motion` support
- Exponential backoff, last-good data kept on failure, polling paused while the tab is hidden
- Features that are not built yet (watchlist, wallet, alerts) are labelled "Soon" and stay disabled

## Links

- Site: https://slimo.directory
- X: not stated yet
- GitHub: not stated yet

## Register

`src/register.js` holds every external fact as a record `{ state, value | url }` with state `stated`, `absent` or `unconfirmed`. Absent and unconfirmed records render inert. Wiring the contract address, X or GitHub later means editing those records only.

## Build

```
npm install
npm run assets   # needs brand/ locally; writes stripped copies to public/
npm run build    # writes dist/
npm test         # builds a stated variant and runs the checks
```

Colour literals live in `src/tokens.css` only; they were sampled from the Slimo logo.

Market data is third-party, shown as received, and is not financial advice.
