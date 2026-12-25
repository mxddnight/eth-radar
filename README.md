# ETH Radar

Dark-mode Ethereum and Solana intelligence dashboard. An ETH / SOL switch at the top keeps the same layout for both coins. Live public APIs and RSS are proxied server-side; blocked feeds fall back to cached or labeled placeholder data.

Each coin includes a Structure Read for daily and 4H closed candles: regime, bias, key levels, Setup A status, and ATR(14) as a percent of price.

```bash
npm install
npm run dev
```
