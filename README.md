[![make.fun · u-anhtan7d123-hourly-solana-trading-3554cf3e](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-3554cf3e.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-3554cf3e?utm_source=github&utm_medium=readme&utm_campaign=u-anhtan7d123-hourly-solana-trading-3554cf3e)
[![rank](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-3554cf3e/lih186452-droid/makefun-hourly-solana-dec23/rank.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-3554cf3e/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-anhtan7d123-hourly-solana-trading-3554cf3e)
[![reward](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-3554cf3e/lih186452-droid/makefun-hourly-solana-dec23/reward.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-3554cf3e?utm_source=github&utm_medium=readme&utm_campaign=u-anhtan7d123-hourly-solana-trading-3554cf3e)

# Hourly Solana Trading Bot Dec 23

## Method

Every 12 hours, rank positive signals by the mean of six- and twelve-hour returns divided by the root mean square of hourly returns over up to twelve hours. The volatility floor is 0.5%. Warm-up prices count. With no history, start at the sixth close using the first open and use six-hour momentum alone until twelve hours are available.

Keep positive holdings through rank five and fill remaining slots in rank order, up to four. Normalize scores within the selection, cap each at 25% of equity and keep the remainder in cash. An empty selection targets all cash.

At each close, exit on a 10% decline from the highest high since entry. Sales precede purchases by one batch so the next sizing decision uses settled cash. Orders allow 200 bps of slippage. From scored hour 61, trim 2% of eligible positions or the minimum order size if fewer than eight trades have filled. A market with no positive signals can miss the trade minimum.

## Local test

Run `node main.ts` with a bars-replay/v1 NDJSON stream on stdin. On Node 24.22.1, a hello, one SOL bar with an empty portfolio and a done message produced exactly `{"type":"reply","seq":0,"orders":[]}` and exit code 0.

In a synthetic 72-hour SOL uptrend with next-open fills, two cold starts produced byte-identical replies and nine fills each. With twelve warm-up bars the bot filled eight orders. Both runs allocated 25% on first entry. A separate drop below 90% of the peak triggered a full exit. These checks used simplified fills without fees or impact and do not measure competition PnL.
