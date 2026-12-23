import { runBars, type BarsState, type OrderInput } from './vendor/makefun-bars.ts'

const history = new Map<string, number[]>()
const peaks = new Map<string, bigint>()
const exits = new Set<string>()
const targets = new Map<string, bigint>()
const max_slippage_bps = 200
let staged = false
let trades = 0

function score(prices: number[]) {
  const n = prices.length - 1
  if (n < 6) return 0
  const fast = prices[n] / prices[n - 6] - 1
  const slow = n === 12 ? prices[n] / prices[0] - 1 : fast
  let squares = 0
  for (let i = 1; i <= n; i++) squares += (prices[i] / prices[i - 1] - 1) ** 2
  return (fast + slow) / (2 * Math.max(0.005, Math.sqrt(squares / n)))
}

function select(state: BarsState) {
  const ranked = [...history].map(([symbol, prices]) => ({ symbol, strength: score(prices) }))
    .filter(x => x.strength > 0 && !exits.has(x.symbol))
    .sort((a, b) => b.strength - a.strength || (a.symbol < b.symbol ? -1 : 1))
  const count = Math.min(4, state.hello.caps.max_open_positions)
  const kept = ranked.slice(0, 5).filter(x => state.positions.has(x.symbol))
  const picks = [...kept, ...ranked.filter(x => !kept.includes(x))].slice(0, count)
  const total = picks.reduce((sum, x) => sum + x.strength, 0)
  targets.clear()
  for (const x of picks) {
    targets.set(x.symbol, BigInt(Math.min(2500, state.hello.caps.max_weight_bps,
      Math.floor(10000 * x.strength / total))))
  }
}

await runBars({
  onBatch(state, batch) {
    // Advance every known series once per hour, even across a missing quote.
    const fresh = new Map(batch.bars.map(bar => [bar.symbol, bar]))
    for (const symbol of state.symbols.keys()) {
      const bar = fresh.get(symbol)
      if (!bar && !history.has(symbol)) continue
      const prices = history.get(symbol) ?? [Number(bar!.o)]
      prices.push(bar ? Number(bar.c) : prices[prices.length - 1])
      if (prices.length > 13) prices.shift()
      history.set(symbol, prices)
    }
    const hour = state.seq - state.warmupBars
    if (state.warmingUp || hour >= 71) return []
    trades += batch.fills.filter(f => f.status === 'filled').length
    for (const symbol of peaks.keys()) {
      if (!state.positions.has(symbol)) {
        peaks.delete(symbol)
        exits.delete(symbol)
      }
    }
    for (const [symbol] of state.positions) {
      const close = state.close(symbol)
      if (!close) continue
      const high = BigInt(state.latest.get(symbol)!.h)
      const prior = peaks.get(symbol) ?? 0n
      const peak = high > prior ? high : prior
      peaks.set(symbol, peak)
      if (close * 10n <= peak * 9n) {
        exits.add(symbol)
        targets.delete(symbol)
      }
    }

    const elapsed = state.seq - Math.max(5, state.warmupBars)
    const rebalance = elapsed >= 0 && elapsed % 12 === 0
    if (rebalance) select(state)
    const orders: OrderInput[] = []
    const cap = state.hello.caps.max_orders_per_bar
    const minimum = BigInt(state.hello.fees.min_notional_quote_units)
    const goal = (symbol: string) => state.equity * (targets.get(symbol) ?? 0n) / 10000n
    for (const [symbol, { qty }] of state.positions) {
      if (!rebalance && !exits.has(symbol)) continue
      const value = state.value(symbol, qty)
      const excess = value - goal(symbol)
      if (excess < minimum || excess <= 0n) continue
      const sell = qty * excess / value
      if (sell && state.value(symbol, sell) >= minimum && orders.length < cap)
        orders.push({ side: 'sell', symbol, qty: sell, max_slippage_bps })
    }
    if (orders.length) {
      staged ||= rebalance
      return orders
    }
    if (rebalance || staged) {
      staged = false
      let cash = state.cash
      let slots = Math.min(4, state.hello.caps.max_open_positions) - state.positions.size
      for (const [symbol] of targets) {
        if (!fresh.has(symbol) || score(history.get(symbol)!) <= 0) continue
        const held = state.positions.get(symbol)
        if ((!held && slots <= 0) || orders.length >= cap) continue
        const gap = goal(symbol) - state.value(symbol, held?.qty ?? 0n)
        const spend = gap < cash ? gap : cash
        if (spend <= 0n || spend < minimum) continue
        orders.push({ side: 'buy', symbol, notional_quote_units: spend, max_slippage_bps })
        cash -= spend
        if (!held) slots--
      }
    }
    // Reduce exposure in small increments if normal rotation has produced few fills.
    if (!orders.length && hour >= 60 && trades < 8) {
      for (const [symbol, { qty }] of state.positions) {
        const value = state.value(symbol, qty)
        if (value < 3n * minimum || !value) continue
        const slice = value / 50n > minimum ? value / 50n : minimum
        const trim = (qty * slice + value - 1n) / value
        orders.push({ side: 'sell', symbol, qty: trim, max_slippage_bps })
        if (orders.length >= Math.min(cap, 8 - trades)) break
      }
    }
    return orders
  },
})
