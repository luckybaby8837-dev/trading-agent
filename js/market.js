// 시세: 바이비트(선물) 캔들·실시간, 업비트(현물) 원화 가격, 달러 환율 — 모두 무료 공개 데이터
const Market = (() => {
  const BYBIT = "https://api.bybit.com";
  const TF = {
    "15m": { iv: "15", ms: 15 * 60e3, name: "15분" },
    "1h": { iv: "60", ms: 60 * 60e3, name: "1시간" },
    "4h": { iv: "240", ms: 240 * 60e3, name: "4시간" },
    "1d": { iv: "D", ms: 1440 * 60e3, name: "일봉" },
    "1w": { iv: "W", ms: 7 * 1440 * 60e3, name: "주봉" },
  };
  const COINS = ["BTC", "ETH"];
  // 차트에서만 보는 코인 (온도·리플, 2026-12-10 사용자 요청) — 고래·청산·ETF 등 다른 화면엔 안 들어감
  const CHART = ["BTC", "ETH", "XRP", "ONDO"];

  const BN_FROM = Date.UTC(2020, 0, 1), BN_IV = { "15m": "15m", "1h": "1h", "4h": "4h", "1d": "1d", "1w": "1w" };
  // before: 이 시각 이전 캔들만 (예전 차트 더 불러올 때)
  async function klines(coin, tf, count = 1000, before) {
    const iv = TF[tf].iv, out = new Map();
    let end = before || Date.now();
    while (out.size < count) {
      const need = Math.min(1000, count - out.size);
      const r = await fetch(`${BYBIT}/v5/market/kline?category=linear&symbol=${coin}USDT&interval=${iv}&limit=${need}&end=${end}`);
      const j = await r.json();
      const rows = (j.result && j.result.list) || [];
      if (!rows.length) break;
      for (const k of rows) out.set(+k[0], { t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] });
      end = +rows[rows.length - 1][0] - 1;
      if (rows.length < need) break;
    }
    // 바이비트 기록이 끝나면(BTC 선물은 2020-03-23부터) 그 이전은 바이낸스 현물 캔들로 이어 붙임 — 2020년부터만 (2026-12-05 사용자 요청)
    if (out.size < count && end > BN_FROM) {
      try {
        while (out.size < count && end > BN_FROM) {
          const need = Math.min(1000, count - out.size);
          const r = await fetch(`https://api.binance.com/api/v3/klines?symbol=${coin}USDT&interval=${BN_IV[tf]}&limit=${need}&endTime=${end}`);
          const rows = r.ok ? await r.json() : [];
          if (!rows.length) break;
          for (const k of rows) if (+k[0] >= BN_FROM && !out.has(+k[0])) out.set(+k[0], { t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5], bn: true });
          end = +rows[0][0] - 1;
          if (rows.length < need) break;
        }
      } catch {}
    }
    return [...out.values()].sort((a, b) => a.t - b.t);
  }

  // 바이비트 실시간 (캔들 + 시세)
  let ws = null, wsSubs = new Set(), handlers = { kline: [], ticker: [], reopen: [] }, ping = null, retry = 0, opened = false, lastMsg = 0;
  function connect() {
    ws = new WebSocket("wss://stream.bybit.com/v5/public/linear");
    ws.onopen = () => {
      retry = 0; lastMsg = Date.now();
      if (opened) handlers.reopen.forEach((f) => f()); // 끊겼다 다시 이어짐 → 그사이 캔들을 채우게 알림
      opened = true;
      if (wsSubs.size) ws.send(JSON.stringify({ op: "subscribe", args: [...wsSubs] }));
      clearInterval(ping);
      ping = setInterval(() => ws.readyState === 1 && ws.send('{"op":"ping"}'), 20000);
    };
    ws.onmessage = (ev) => {
      lastMsg = Date.now();
      const m = JSON.parse(ev.data);
      if (!m.topic) return;
      if (m.topic.startsWith("kline.")) {
        const [, iv, sym] = m.topic.split(".");
        for (const k of m.data) handlers.kline.forEach((f) => f(sym.replace("USDT", ""), iv,
          { t: +k.start, o: +k.open, h: +k.high, l: +k.low, c: +k.close, v: +k.volume }, k.confirm));
      } else if (m.topic.startsWith("tickers.")) {
        const sym = m.topic.split(".")[1].replace("USDT", "");
        handlers.ticker.forEach((f) => f(sym, m.data));
      }
    };
    ws.onclose = () => { clearInterval(ping); setTimeout(connect, Math.min(15000, 1000 * 2 ** retry++)); };
  }
  // 폰이 잠들었다 깨면 연결이 살아 있는 척만 할 때가 있음 → 30초 넘게 조용하면 새로 이음
  function wake() {
    if (!ws || ws.readyState !== 1 || Date.now() - lastMsg < 30e3) return;
    ws.onclose = ws.onmessage = null; try { ws.close(); } catch {}
    connect();
  }
  function sub(topics) {
    const add = topics.filter((t) => !wsSubs.has(t));
    add.forEach((t) => wsSubs.add(t));
    if (!ws) connect();
    else if (ws.readyState === 1 && add.length) ws.send(JSON.stringify({ op: "subscribe", args: add }));
  }
  function unsub(topics) {
    const rm = topics.filter((t) => wsSubs.has(t));
    rm.forEach((t) => wsSubs.delete(t));
    if (ws && ws.readyState === 1 && rm.length) ws.send(JSON.stringify({ op: "unsubscribe", args: rm }));
  }
  const on = (kind, f) => handlers[kind].push(f);

  // 업비트 원화 시세 (현물)
  // extra: 업비트에서 들고 있는 알트코인 (진행 중 포지션 손익용, 2026-12-05 사용자 요청). 없는 종목이 섞이면 업비트가 통째로 거절해서 따로 받음
  // 업비트가 "없는 종목"(404)이라고 한 코인만 빼고, 잠깐 막힘(429)·연결 오류는 다음에 다시 시도 (2026-12-06 고침)
  let bad = new Set(), last = {};
  async function upbit(extra = []) {
    const get = async (list) => { const r = await fetch("https://api.upbit.com/v1/ticker?markets=" + list.map((c) => "KRW-" + c).join(",")); if (!r.ok) { const e = new Error(r.status); e.code = r.status; throw e; } return r.json(); };
    const o = {}, put = (j) => { for (const x of j) o[x.market.replace("KRW-", "")] = { price: x.trade_price, chg: x.signed_change_rate * 100 }; };
    const base = COINS.concat("USDT"), ex = [...new Set(extra)].filter((c) => !base.includes(c) && !bad.has(c));
    try { put(await get(base.concat(ex))); }
    catch (e) {
      if (e.code !== 404 || !ex.length) throw e;
      put(await get(base));
      for (const c of ex) { try { put(await get([c])); } catch (e2) { if (e2.code === 404) bad.add(c); } }
    }
    for (const c of ex) if (!o[c] && last[c]) o[c] = last[c]; // 이번에 못 받은 알트는 직전 가격 유지
    Object.assign(last, o);
    return o;
  }
  // 달러 환율 (하루 단위 갱신되는 무료 환율)
  async function usdkrw() {
    try {
      const r = await fetch("https://open.er-api.com/v6/latest/USD");
      const j = await r.json();
      if (j && j.rates && j.rates.KRW) return { rate: j.rates.KRW, at: j.time_last_update_unix * 1000 };
    } catch {}
    return null;
  }
  // 롱:숏 계정 비율 (바이비트 공개 데이터, 1시간 단위)
  async function longShort(coin) {
    try {
      const r = await fetch(`${BYBIT}/v5/market/account-ratio?category=linear&symbol=${coin}USDT&period=1h&limit=1`);
      const x = ((await r.json()).result || {}).list || [];
      if (x[0]) return { buy: +x[0].buyRatio, sell: +x[0].sellRatio, at: +x[0].timestamp };
    } catch {}
    return null;
  }
  return { TF, COINS, CHART, klines, sub, unsub, on, wake, upbit, usdkrw, longShort };
})();
