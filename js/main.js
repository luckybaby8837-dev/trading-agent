// 화면 동작: 차트 · 매매 · 일지 · 회계
(() => {
  const $ = (id) => document.getElementById(id);
  // 글칸 자동완성·자동고침 끄기 (나중에 생기는 글칸도 포함)
  const noAuto = (root) => root.querySelectorAll && root.querySelectorAll('textarea, input:not([type]), input[type="text"], input[type="search"], input[type="number"]').forEach((el) => {
    el.setAttribute("autocomplete", "off"); el.setAttribute("autocorrect", "off"); el.setAttribute("autocapitalize", "off"); el.spellcheck = false;
  });
  noAuto(document);
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => n.nodeType === 1 && (noAuto(n), n.matches("textarea, input") && noAuto(n.parentNode))))).observe(document.body, { childList: true, subtree: true });
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 10); };
  const nowHM = () => new Date().toTimeString().slice(0, 5);
  const usd = (v, d = 2) => (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
  const krw = (v) => (v < 0 ? "-₩" : "₩") + Math.round(Math.abs(v)).toLocaleString("ko-KR");
  const sgn = (v) => (v > 0 ? "up" : v < 0 ? "dn" : "");
  const pctS = (v) => (v > 0 ? "+" : "") + v.toFixed(2) + "%";

  const BASIS = ["일목균형표", "볼린저밴드", "RSI", "다이버전스", "거래량", "평행채널", "피보나치", "추세선", "캔들패턴", "삼각수렴", "쌍봉", "임펄스파동", "ABC", "지지·저항", "내 눌림 진입"];
  const MOODS = ["차분함", "확신", "설렘", "불안", "조급함", "욕심", "두려움", "후회", "복수심", "지루함", "피곤함"];

  const st = {
    coin: Store.pref.get("coin", "BTC"), tf: Store.pref.get("tf", "4h"),
    tick: {}, upbit: {}, fx: null, trades: [], journal: [], drawings: [], cash: [],
  };

  // ---------- 공통 UI ----------
  function toast(msg) { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 2200); }
  // 폰 뒤로가기: 팝업·하위 화면을 하나씩 닫고, 앱은 나가지 않게
  let layers = [], ignorePop = 0;
  const pushLayer = (l) => { layers.push(l); history.pushState({ ta: layers.length }, ""); };
  addEventListener("popstate", () => {
    if (ignorePop) { ignorePop--; return; }
    const l = layers.pop();
    if (!l) return;
    if (l.type === "sheet") hideSheet();
    else if (l.type === "markup") Markup.cancel();
    else showView(l.back, true);
  });
  function hideSheet() { $("sheet").hidden = $("sheetBg").hidden = true; $("sheetIn").innerHTML = ""; }
  function sheet(html) {
    if ($("sheet").hidden) pushLayer({ type: "sheet" });
    $("sheetIn").innerHTML = html; $("sheet").hidden = $("sheetBg").hidden = false; $("sheet").scrollTop = 0;
  }
  function closeSheet() {
    if ($("sheet").hidden) return;
    hideSheet();
    if (layers.length && layers[layers.length - 1].type === "sheet") { layers.pop(); ignorePop++; history.back(); }
  }
  $("sheetBg").onclick = closeSheet;
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("sheet").hidden) closeSheet(); });
  function seg(box, opts, cur, cb) {
    box.innerHTML = "";
    const bs = opts.map(([label, v]) => {
      const b = document.createElement("button"); b.textContent = label; b.type = "button";
      b.onclick = () => { bs.forEach((x) => x.classList.toggle("on", x === b)); cb(v); };
      if (v === cur) b.classList.add("on");
      box.appendChild(b); return b;
    });
  }
  function chips(box, opts, sel, multi, cls) {
    box.innerHTML = "";
    const set = new Set(sel);
    for (const o of opts) {
      const [label, v] = Array.isArray(o) ? o : [o, o];
      const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.dataset.v = v;
      if (cls) b.classList.add(cls(v));
      if (set.has(v)) b.classList.add("on");
      b.onclick = () => {
        if (multi) { set.has(v) ? set.delete(v) : set.add(v); b.classList.toggle("on"); }
        else { set.clear(); set.add(v); [...box.children].forEach((x) => x.classList.toggle("on", x === b)); }
      };
      box.appendChild(b);
    }
    return () => [...set];
  }
  async function shrink(file, max = 1400) {
    const url = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(file); });
    return shrinkUrl(url, max);
  }
  function shrinkUrl(url, max = 1400) {
    return new Promise((r) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = img.width * k; c.height = img.height * k;
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        r(c.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = () => r(url);
      img.src = url;
    });
  }

  // 차트 그림 찍기 (다른 탭에 있어도 잠깐 화면 밖에 펼쳐서 찍음)
  async function chartShot() {
    const c = await chartCanvas();
    return c ? shrinkUrl(c.toDataURL("image/png"), 1600) : null;
  }
  async function chartCanvas() {
    const v = $("vChart"), hidden = !v.classList.contains("on");
    if (hidden) {
      Object.assign(v.style, { display: "flex", flexDirection: "column", position: "fixed", left: "-10000px", top: "0", width: "1100px", height: "640px" });
      await new Promise((r) => setTimeout(r, 180));
    }
    const c = Chart.snapshot();
    if (hidden) { v.removeAttribute("style"); fitChartView(); await new Promise((r) => setTimeout(r, 50)); }
    return c;
  }

  // ---------- 탭 ----------
  let lastTab = "vHome";
  const isSub = (v) => v === "vSet" || v === "vAcct" || /^vT[A-Z]/.test(v);
  function showView(v, fromBack) {
    const cur = document.body.dataset.v;
    if (!fromBack && v !== cur) {
      if (isSub(v)) pushLayer({ type: "view", back: cur || "vHome" });
      else layers = layers.filter((l) => l.type !== "view");
    }
    const tabV = v === "vJournal" ? "vTrade" : v; // 일지는 '기록' 탭 안
    document.querySelectorAll(".tabs button").forEach((x) => x.classList.toggle("on", x.dataset.v === tabV));
    document.querySelectorAll(".recSeg button").forEach((x) => x.classList.toggle("on", x.dataset.r === v));
    if (v === "vTrade" || v === "vJournal") Store.pref.set("recSub", v);
    document.querySelectorAll(".view").forEach((x) => x.classList.toggle("on", x.id === v));
    document.body.dataset.v = v;
    // 당겨서 새로고침해도 보던 탭으로 돌아오게 (앱을 새로 열면 홈부터)
    if (!isSub(v)) try { sessionStorage.setItem("tab", v); } catch {}
    scrollTo(0, 0);
    if (v === "vChart") fitChartView();
    if (v === "vHome") renderHome();
    if (v === "vSet") { renderSet(); if (!Upbit.local) ubView(Upbit.status, { local: false }); }
    if (v === "vTeam") renderTeamList();
    if (v === "vTRisk") renderRisk();
    if (v === "vTMind") renderMind();
    if (v === "vTData") renderData();
    if (v === "vTTalk") renderTalk();
    if (v === "vAcct") renderAcct();
    if (v === "vMarket") renderMarket();
    if (v !== "vChart") stopTool();
    if (v !== "vJournal") formHome(); // 일지 쓰는 칸은 하나: 홈에 두고, 일지 화면에서 쓸 때만 옮겨 옴
  }
  $("setBtn").onclick = () => showView("vSet");
  // 화면 안의 닫기·‹ 버튼도 뒤로가기와 똑같이
  function goBack(fallback) {
    const l = layers.length && layers[layers.length - 1];
    if (l && l.type === "view") { layers.pop(); ignorePop++; history.back(); showView(l.back, true); } else showView(fallback);
  }
  $("setX").onclick = () => goBack(lastTab);
  // 기록 화면 열기: 매매 또는 일지 (마지막에 보던 쪽)
  function openRec(v) {
    v = v || Store.pref.get("recSub", "vTrade");
    lastTab = v; showView(v);
    if (v === "vTrade") renderTrades(); else renderJournal();
  }
  document.querySelectorAll(".tabs button").forEach((b) => b.onclick = () => {
    if (b.dataset.v === "vTrade") return openRec();
    lastTab = b.dataset.v; showView(b.dataset.v);
  });
  document.querySelectorAll(".recSeg button").forEach((b) => b.onclick = () => openRec(b.dataset.r));
  // 설정 안의 돈 관리 · 도구
  document.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => showView(b.dataset.open));
  // 복기 자료: 기간 고르고 복사 → Claude에 붙여넣기
  document.querySelectorAll(".reviewBtn").forEach((b) => b.onclick = () => {
    let days = 7;
    sheet(`<div class="sh"><h2>복기 자료</h2><button class="ghost" id="shX">닫기</button></div>
      <p class="mut sm" style="margin-top:0">기간 안의 매매(근거·손절·익절·결과·심리)와 일지를 묶어서 복사해요. Claude 대화창에 붙여 넣으면 복기해 줘요.</p>
      <div class="seg" id="rvRange"></div>
      <div class="steps"><button id="rvCopy"><i>1</i>복기 자료 복사</button><button class="primary" id="rvClaude"><i>2</i>Claude 열기</button></div>`);
    $("shX").onclick = closeSheet;
    seg($("rvRange"), [["7일", 7], ["30일", 30], ["90일", 90]], days, (v) => (days = v));
    $("rvCopy").onclick = () => copyText(auditText(days), `최근 ${days}일 복기 자료를 복사했어요`);
    $("rvClaude").onclick = () => window.open("https://claude.ai/new", "_blank", "noopener");
  });

  // ---------- 상단 시세 ----------
  seg($("coinSeg"), Market.CHART.map((c) => [c, c]), st.coin, (c) => { st.coin = c; Store.pref.set("coin", c); loadChart(); renderTop(); });
  Market.on("ticker", (sym, d) => {
    const o = (st.tick[sym] = st.tick[sym] || {});
    if (d.lastPrice) o.last = +d.lastPrice;
    if (d.price24hPcnt) o.chg = +d.price24hPcnt * 100;
    if (d.fundingRate) o.fr = +d.fundingRate;
    if (d.openInterestValue) o.oi = +d.openInterestValue;
    if (sym === st.coin) renderTop();
    liveDot(); homeSoon();
  });
  Market.on("kline", (sym, iv, k) => { Chart.live(sym, iv, k); liveDot(); });
  let dotT = 0;
  function liveDot() { $("liveDot").classList.add("on"); clearTimeout(dotT); dotT = setTimeout(() => $("liveDot").classList.remove("on"), 15000); }
  function price(coin = st.coin) { return (st.tick[coin] && st.tick[coin].last) || (coin === st.coin && Chart.bars.length ? Chart.bars[Chart.bars.length - 1].c : 0); }
  function kimp(coin) {
    const u = st.upbit[coin], p = price(coin);
    if (!u || !p || !st.fx) return null;
    return (u.price / (p * st.fx.rate) - 1) * 100;
  }
  function renderTop() {
    const t = st.tick[st.coin] || {}, p = price();
    $("pxMain").textContent = p ? Chart.fmtP(p) : "—";
    const c = $("pxChg");
    c.textContent = t.chg != null ? pctS(t.chg) : "—";
    c.className = "chg " + sgn(t.chg || 0);
    const k = kimp(st.coin);
    $("kpLine").innerHTML = "김프 " + (k == null ? "—" : `<b class="${sgn(k)}">${pctS(k)}</b>`);
    $("fxLine").textContent = st.fx ? "환율 ₩" + st.fx.rate.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "환율 —";
    document.title = st.coin + " 트레이딩 에이전트"; // 탭 제목엔 가격 안 넣음 (너무 자주 바뀌어서, 2026-12-10 사용자 요청)
  }
  async function pollUpbit() {
    if (document.hidden) return;
    try { st.upbit = await Market.upbit(st.trades.filter((t) => t.status === "open" && t.venue === "upbit").map((t) => t.coin).concat(Market.CHART)); renderTop(); if ($("vAcct").classList.contains("on")) renderAcct(); if ($("vMarket").classList.contains("on")) renderKp(); homeSoon(); } catch {}
  }
  async function loadFx() {
    const f = await Market.usdkrw();
    if (f) { st.fx = f; Store.pref.set("fx", f); } else st.fx = Store.pref.get("fx", null);
    renderTop();
  }

  // ---------- 차트 ----------
  // 차트 화면 높이를 상단·하단 막대 크기에 맞춰 정확히 채움
  function fitChartView() {
    if (!$("vChart").classList.contains("on")) return;
    const h = innerHeight - $("topChart").offsetHeight - document.querySelector(".tabs").offsetHeight - 10;
    $("vChart").style.height = Math.max(380, h) + "px";
  }
  addEventListener("resize", fitChartView); fitChartView();
  new ResizeObserver(fitChartView).observe($("topChart"));
  Chart.init($("chart"));
  function buildTfSeg() { seg($("tfSeg"), Object.entries(Market.TF).map(([k, v]) => [v.name, k]), st.tf, (t) => { st.tf = t; Store.pref.set("tf", t); loadChart(); }); }
  buildTfSeg();
  function buildCoinSeg() { seg($("coinSeg"), Market.CHART.map((c) => [c, c]), st.coin, (c) => { st.coin = c; Store.pref.set("coin", c); loadChart(); renderTop(); }); }
  async function setChart(coin, tf) {
    if (coin === st.coin && (!tf || tf === st.tf)) return;
    st.coin = coin; Store.pref.set("coin", coin);
    if (tf && Market.TF[tf]) { st.tf = tf; Store.pref.set("tf", tf); }
    buildCoinSeg(); buildTfSeg(); renderTop();
    await loadChart();
  }
  let curTopics = [];
  async function loadChart() {
    stopTool();
    const coin = st.coin, tf = st.tf;
    try {
      const bars = await Market.klines(coin, tf, 1000);
      if (coin !== st.coin || tf !== st.tf) return;
      Chart.setData(coin, tf, bars);
      updatePosLines();
      await loadDrawings();
      renderTop();
    } catch (e) { toast("시세를 불러오지 못했어요. 인터넷 연결을 확인해 주세요."); }
    const topics = [`kline.${Market.TF[tf].iv}.${coin}USDT`];
    Market.unsub(curTopics.filter((t) => !topics.includes(t)));
    Market.sub(topics); curTopics = topics;
  }
  // 폰이 잠들었거나 인터넷이 끊긴 동안 빠진 캔들 채우기 (2026-12-21)
  let cuBusy = false, cuAt = 0;
  async function catchUp() {
    const b = Chart.bars, coin = st.coin, tf = st.tf;
    if (cuBusy || !b.length || Date.now() - cuAt < 3000) return;
    cuBusy = true; cuAt = Date.now();
    try {
      const need = Math.ceil((Date.now() - b[b.length - 1].t) / Market.TF[tf].ms) + 2;
      if (need > 900) await loadChart(); else Chart.merge(coin, tf, await Market.klines(coin, tf, need));
    } catch {} finally { cuBusy = false; }
  }
  Chart.onGap(catchUp); Market.on("reopen", catchUp);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { Market.wake(); catchUp(); } });
  Market.sub(Market.CHART.map((c) => `tickers.${c}USDT`));

  // 지표 메뉴
  const IND = [["ichi", "일목균형표"], ["bb", "볼린저밴드"], ["vol", "거래량"], ["rsi", "RSI"], ["band", "손절 범위 ±1%"], ["dbl", "내 눌림 진입"], ["fg", "극도의 공포 (코인마켓캡 5↓ 빨강 · 10↓ 주황)"]];
  function buildIndMenu() {
    const m = $("indMenu");
    const row = ([k, n]) => `<label><input type="checkbox" data-k="${k}" ${Chart.show[k] ? "checked" : ""}>${n}</label>`;
    m.innerHTML = IND.slice(0, 5).map(row).join("") + `<div class="mhd">자동 표시</div>` + IND.slice(5).map(row).join("")
      + `<label><input type="checkbox" data-k="log" ${Chart.log ? "checked" : ""}>로그 차트</label>`
      + `<label><input type="checkbox" data-k="mag" ${Chart.magnet ? "checked" : ""}>선 그릴 때 캔들에 붙이기</label>`;
    m.querySelectorAll("input").forEach((i) => i.onchange = () => {
      const k = i.dataset.k;
      if (k === "log") Chart.setLog(i.checked);
      else if (k === "mag") { Chart.magnet = i.checked; Store.pref.set("magnet", i.checked); }
      else Chart.setShow(k, i.checked);
    });
  }
  Chart.magnet = Store.pref.get("magnet", true);
  $("indBtn").onclick = (e) => {
    const m = $("indMenu");
    if (!m.hidden) { m.hidden = true; return; }
    buildIndMenu();
    const r = e.currentTarget.getBoundingClientRect();
    m.style.left = Math.min(r.left, innerWidth - 190) + "px"; m.style.top = r.bottom + 6 + scrollY + "px"; m.hidden = false;
  };
  document.addEventListener("click", (e) => { if (!$("indMenu").contains(e.target) && e.target !== $("indBtn")) $("indMenu").hidden = true; });

  // 그리기 도구
  const ICON = {
    hline: '<svg viewBox="0 0 24 24"><path d="M3 12h18"/></svg>',
    tline: '<svg viewBox="0 0 24 24"><path d="M4 19L20 5"/><circle cx="4" cy="19" r="1.6"/><circle cx="20" cy="5" r="1.6"/></svg>',
    channel: '<svg viewBox="0 0 24 24"><path d="M3 15L15 4M9 20L21 9"/></svg>',
    fib: '<svg viewBox="0 0 24 24"><path d="M3 5h18M3 10h18M3 14h18M3 19h18"/></svg>',
    fibx: '<svg viewBox="0 0 24 24"><path d="M3 19l5-9 4 5"/><path d="M12 4h9M12 8h9M12 12h9"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="M14 7l3 3"/></svg>',
    erase: '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg>',
  };
  const TOOLS = [["hline", "수평선"], ["tline", "추세선"], ["channel", "평행채널"], ["fib", "피보"], ["fibx", "확장 피보"], ["edit", "고치기"], ["erase", "지우기"]];
  const HINT = {
    hline: ["가격을 한 번 누르세요"], tline: ["시작점을 누르세요", "끝점을 누르세요"], fib: ["시작점(1)을 누르세요", "끝점(0)을 누르세요"], fibx: ["추세 시작점(A)을 누르세요", "추세 끝점(B)을 누르세요", "되돌림 지점(C)을 누르세요"],
    channel: ["기준선 시작점을 누르세요", "기준선 끝점을 누르세요", "반대쪽 선 위치를 누르세요"], erase: ["지울 선을 누르세요"], edit: ["동그라미를 끌면 그 점만, 선을 끌면 선 전체가 움직여요"],
  };
  let activeTool = null, step = 0;
  function buildTools() {
    $("toolSeg").innerHTML = TOOLS.map(([k, n]) => `<button data-t="${k}" class="${activeTool === k ? "on" : ""}">${ICON[k]}${n}</button>`).join("");
    $("toolSeg").querySelectorAll("button").forEach((b) => b.onclick = () => (activeTool === b.dataset.t ? stopTool() : startTool(b.dataset.t)));
  }
  function hint() { const h = $("drawHint"); if (!activeTool) { h.hidden = true; return; } h.textContent = HINT[activeTool][Math.min(step, HINT[activeTool].length - 1)]; h.hidden = false; }
  function startTool(t) {
    activeTool = t; step = 0; buildTools(); hint();
    Chart.setTool(t, async (r) => {
      if (r.add) {
        const d = { id: Store.uid("d"), coin: st.coin, tf: st.tf, ...r.add };
        await Store.put("drawings", d); await loadDrawings();
        toast("선을 저장했어요"); stopTool();
      } else if (r.edit) {
        await Store.put("drawings", r.edit); await loadDrawings(); toast("선을 고쳤어요");
      } else if (r.erase) {
        await Store.del("drawings", r.erase.id); await loadDrawings(); toast("선을 지웠어요");
      }
    });
  }
  function stepCount() { if (activeTool && activeTool !== "erase" && activeTool !== "edit") { step++; hint(); } }
  function stopTool() { activeTool = null; step = 0; Chart.setTool(null); buildTools(); hint(); }
  // 선은 그린 시간봉과 그보다 작은 시간봉에서만 보임 (15분봉에 그린 채널이 주봉에서 한 캔들 안에 뭉개지지 않게)
  // 예전에 그린 선(시간봉 기록 없음)은, 지금 시간봉 캔들 2개보다 짧으면 숨김
  const TF_ORDER = ["15m", "1h", "4h", "1d", "1w"];
  function showOnTf(d, tf) {
    if (d.type === "hline") return true;
    if (d.tf) return TF_ORDER.indexOf(tf) <= TF_ORDER.indexOf(d.tf);
    const ts = [d.a, d.b, d.c].filter(Boolean).map((p) => p.t);
    return Math.max(...ts) - Math.min(...ts) >= 2 * Market.TF[tf].ms;
  }
  async function loadDrawings() {
    st.drawings = (await Store.all("drawings")).filter((d) => d.coin === st.coin && showOnTf(d, st.tf)).sort((a, b) => a.u - b.u);
    Chart.setDrawings(st.drawings);
  }
  buildTools();
  $("chart").querySelector(".overlay").addEventListener("pointerdown", stepCount);

  // 지금 차트(그린 선·포지션 선 포함)를 일지에 넣기
  // 패턴 도감 (2026-12-11 사용자 요청)
  // 차트 패턴 16개는 트레이딩뷰 규칙 그대로, 누르면 자세히 (모양 · 완성 · 목표 · 실패 · 설정)
  let patKind = Store.pref.get("patKind2", "chart");
  function openPatterns() {
    sheet(`<div class="sh"><h2>패턴 도감</h2><button class="ghost" id="shX">닫기</button></div>
      <div class="seg" id="patSeg" style="margin-bottom:6px"></div>
      <p class="mut sm" style="margin:0 0 10px">교과서 모양이에요. 그대로 움직인다는 보장은 없어요.</p>
      <div id="patBody"></div>`);
    $("shX").onclick = closeSheet;
    const body = $("patBody");
    const draw = (id) => {
      body.innerHTML = patKind === "candle" ? Patterns.candles() : id ? Patterns.detail(id) : Patterns.list();
      $("patSeg").style.display = id ? "none" : "";
      body.querySelectorAll("[data-pat]").forEach((b) => b.onclick = () => { draw(b.dataset.pat); $("sheet").scrollTop = 0; });
      body.querySelectorAll("[data-back]").forEach((b) => b.onclick = () => { draw(); $("sheet").scrollTop = 0; });
      Patterns.bind(body); cur = id;
    };
    seg($("patSeg"), [["차트 패턴 16", "chart"], ["캔들 패턴", "candle"]], patKind, (v) => { patKind = v; Store.pref.set("patKind2", v); draw(); $("sheet").scrollTop = 0; });
    let cur;
    draw();
    Patterns.load().then(() => { if ($("patBody") === body) draw(cur); });
  }
  $("patBtn").onclick = openPatterns;
  $("shotBtn").onclick = async () => {
    stopTool();
    const img = await chartShot();
    if (!img) { toast("차트를 찍지 못했어요"); return; }
    const p = price();
    const e = { id: Store.uid("s"), kind: "shot", date: today(), time: nowHM(), text: `${st.coin} ${Market.TF[st.tf].name}${p ? " · " + Chart.fmtP(p) : ""}`, mood: [], img, imgEdit: null };
    await Store.put("journal", e); await loadData();
    sheet(`<div class="sh"><h2>일지에 넣었어요</h2><button class="ghost" id="shX">닫기</button></div>
      <p class="mut sm" style="margin-top:0">${esc(e.date)} ${esc(e.time)} · ${esc(e.text)}</p><img class="pic" src="${img}" alt="차트">
      <div class="row"><button class="primary" id="shotDraw">✏️ 지금 그리기·글씨</button><button id="shotGo">일지 보기</button></div>`);
    $("shX").onclick = closeSheet;
    $("shotDraw").onclick = async () => { closeSheet(); await new Promise((r) => setTimeout(r, 50)); await editRecordImage("journal", e, "img"); };
    $("shotGo").onclick = () => { closeSheet(); lastTab = "vJournal"; $("jDate").value = today(); showView("vJournal"); renderJournal(); };
  };

  // 분석 자료
  // 데이터 분석가 화면의 분석 자료 버튼: 코인 고르면 바로 만듦 (차트 화면은 뒤에서 씀)
  function openAna() {
    sheet(`<div class="sh"><h2>분석 자료</h2><button class="ghost" id="shX">닫기</button></div>
      <p class="mut sm" style="margin-top:0">어떤 코인을 볼까요?</p>
      <div class="row">${Market.COINS.map((c) => `<button class="primary" data-ac="${c}">${c}</button>`).join("")}</div>`);
    $("shX").onclick = closeSheet;
    document.querySelectorAll("[data-ac]").forEach((b) => b.onclick = async () => { await setChart(b.dataset.ac); runAnalysis(); });
  }
  $("anaBtn").onclick = () => runAnalysis();
  async function runAnalysis() {
    stopTool();
    sheet(`<div class="sh"><h2>분석 자료</h2><button class="ghost" id="shX">닫기</button></div><p class="mut sm">만드는 중이에요… (시간봉 5개를 함께 읽어요)</p>`);
    $("shX").onclick = closeSheet;
    let text = await Analysis.build(st.coin, st.tf, st.drawings, price());
    if ($("sheet").hidden) return;
    const myPos = st.trades.filter((t) => t.status === "open" && t.coin === st.coin && t.venue !== "upbit");
    if (myPos.length) text += "\n\n[내 진행 중 포지션]\n" + myPos.map((t) => `- ${sideName[t.side]} 진입 ${Chart.fmtP(t.en)}${t.qty ? ` · ${t.qty}개` : ""}${t.sl ? ` · 손절 ${Chart.fmtP(t.sl)}` : ""}${t.tp ? ` · 익절 ${Chart.fmtP(t.tp)}` : ""} (${t.date})`
      + `\n  근거: ${[...(t.basis || [])].join(", ") || "없음"}${t.tf ? ` / 기준 ${Market.TF[t.tf] ? Market.TF[t.tf].name : t.tf}` : ""}${t.why ? `\n  메모: ${t.why}` : ""}${(t.notes || []).slice(-5).map((n) => `\n  포지션 중 생각 (${n.d} ${n.tm}): ${n.text}`).join("")}`).join("\n");
    sheet(`<div class="sh"><h2>분석 자료</h2><button class="ghost" id="shX">닫기</button></div>
      <p class="mut sm" style="margin-top:0">무료 방식이에요. 아래 순서대로 복사해서 Claude 대화창에 붙여 넣으면, 내가 그린 선까지 포함해서 차트를 읽어 줘요.</p>
      <div class="steps">
        <button id="cpText"><i>1</i>분석 글 복사</button>
        <button id="cpImg"><i>2</i>차트 그림 복사 (그린 선 포함)</button>
        <button id="opClaude" class="primary"><i>3</i>Claude 열기</button>
      </div>
      <label>복사될 내용 미리보기</label><textarea class="anaText" id="anaTa" readonly>${esc(text)}</textarea>`);
    $("shX").onclick = closeSheet;
    $("cpText").onclick = async () => {
      try { await navigator.clipboard.writeText(text); } catch { $("anaTa").select(); document.execCommand("copy"); }
      toast("분석 글을 복사했어요");
    };
    $("cpImg").onclick = async () => {
      const c = await chartCanvas(); if (!c) { toast("차트를 그리지 못했어요"); return; }
      const r = await Analysis.copyImage(c);
      toast(r === "copied" ? "차트 그림을 복사했어요" : "차트 그림을 저장했어요 (사진으로 첨부하세요)");
    };
    $("opClaude").onclick = () => window.open("https://claude.ai/new", "_blank", "noopener");
  }

  // ---------- 매매 ----------
  const venueName = { bybit: "바이비트", upbit: "업비트" };
  const sideName = { long: "롱", short: "숏", buy: "현물" };
  function tradePnl(t, exitPrice) {
    const ex = exitPrice ?? t.exit;
    if (!ex || !t.en || !t.qty) return null;
    const s = t.side === "short" ? -1 : 1;
    return s * (ex - t.en) * t.qty - (t.fee || 0);
  }
  const curOf = (t) => (t.venue === "upbit" ? "KRW" : "USD");
  const money = (v, cur) => (cur === "KRW" ? krw(v) : usd(v));
  function livePrice(t) { return t.venue === "upbit" ? st.upbit[t.coin] && st.upbit[t.coin].price : price(t.coin); }
  function toKrw(v, cur) { return cur === "KRW" ? v : st.fx ? v * st.fx.rate : null; }

  let trFilter = "all";
  seg($("trFilter"), [["전체", "all"], ["진행 중", "open"], ["종료", "closed"]], trFilter, (v) => { trFilter = v; calSel = null; renderTrades(); });
  // 설정(내 규칙 · 거부 기준 · 매매 시간 · 출금 목표 · 중요 일정)을 폰·PC가 같이 쓰게: 하나씩 기록(legacy/set_이름)으로 두면 동기화·백업에 같이 들어감 (2026-12-21 사용자 요청)
  const CFG_KEYS = ["rules", "risk", "hours", "wdTarget", "wdPct", "events"], cfgT = {};
  const cfgEmpty = (v) => v == null || v === "" || (typeof v === "object" && !Object.keys(v).length);
  const cfgSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function cfgSet(k, v) {
    Store.pref.set(k, v); Store.pref.set("cfgOk_" + k, 1);
    clearTimeout(cfgT[k]); cfgT[k] = setTimeout(() => { cfgT[k] = 0; Store.put("legacy", { id: "set_" + k, v }); }, 700);
  }
  // 처음 만날 때 두 기기에 다 적혀 있으면: 일정·규칙은 합치고, 숫자는 먼저 올라온 쪽을 씀
  function cfgMerge(k, mine, got) {
    if (cfgEmpty(mine)) return got;
    if (k === "events") return [...new Map([...(got || []), ...mine].map((e) => [`${e.d}|${e.t}|${e.name}`, e])).values()];
    if (k === "rules") { const g = String(got || ""), has = new Set(g.split("\n").map((x) => x.trim())); return [g, ...String(mine).split("\n").filter((x) => x.trim() && !has.has(x.trim()))].filter(Boolean).join("\n"); }
    return got;
  }
  async function cfgLoad() {
    for (const k of CFG_KEYS) {
      if (cfgT[k]) continue; // 지금 고치는 중
      const rec = await Store.get("legacy", "set_" + k); if (!rec) continue;
      const mine = Store.pref.get(k, null);
      if (!Store.pref.get("cfgOk_" + k, 0)) {
        const v = cfgMerge(k, mine, rec.v);
        if (!cfgSame(v, rec.v)) { cfgSet(k, v); continue; }
        Store.pref.set("cfgOk_" + k, 1);
      }
      if (!cfgSame(mine, rec.v)) Store.pref.set(k, rec.v);
    }
  }
  // 동기화가 끝났는데 저장소에 없는 설정은 이 기기 것을 올림
  async function cfgSeed() {
    for (const k of CFG_KEYS) { const v = Store.pref.get(k, null); if (!cfgEmpty(v) && !cfgT[k] && !(await Store.get("legacy", "set_" + k))) cfgSet(k, v); }
  }
  async function loadData() {
    await cfgLoad();
    // 업비트 USDT·USDC 사고팔기는 거래소 사이 돈 옮기기라 매매에서 뺌
    st.trades = (await Store.all("trades")).filter((t) => !(t.venue === "upbit" && (t.coin === "USDT" || t.coin === "USDC"))).sort((a, b) => (b.date + (b.time || "")).localeCompare(a.date + (a.time || "")));
    st.journal = (await Store.all("journal")).sort((a, b) => (b.date + (b.time || "")).localeCompare(a.date + (a.time || "")));
    st.cash = await Store.all("cash");
    const bbDates = st.trades.filter((t) => t.src === "bybit" && t.status === "closed").map((t) => t.closeDate || t.date).sort();
    st.bybitFrom = bbDates[0] || null;
    const ubDates = st.trades.filter((t) => t.src === "upbit" && t.status === "closed").map((t) => t.closeDate || t.date).sort();
    st.upbitFrom = ubDates[0] || null;
    st.upSnap = (await Store.get("legacy", "upbit_snapshot")) || null;
    st.bbSnap = (await Store.get("legacy", "bybit_snapshot")) || null;
    st.manual = (await Store.get("legacy", "manual_assets")) || null;
    updatePosLines();
  }
  // 손익 계산용: 바이비트 자동 기록이 있는 기간의 '노트에서 옮긴 바이비트 매매'는 빼고 셈 (같은 매매가 두 번 잡히지 않게)
  const shadowed = (t) => {
    if (t.src !== "note") return false;
    const from = t.venue === "upbit" ? st.upbitFrom : st.bybitFrom;
    return !!from && (t.closeDate || t.date) >= from;
  };
  // 종료 손익 = 매매 손익 + 펀딩비(fund: 받은 돈 +, 낸 돈 −). 2026-12-21 사용자 요청
  const netPnl = (t) => { const p = t.pnl ?? tradePnl(t); return p == null ? null : p + (t.fund || 0); };
  const realPnl = (t) => (shadowed(t) ? null : netPnl(t));
  // 손익 날짜: 오전 9시 마감 (09:00 전에 청산한 매매는 전날 손익). 2026-12-01 사용자 요청
  const DAY_CUT = "09:00";
  const prevDay = (d) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() - 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  const pnlDay = (t) => {
    const d = t.closeDate || t.date || "", tm = t.closeTime || (t.src === "upbit" && t.date === t.closeDate ? t.time : "") || "";
    return d && tm && tm < DAY_CUT ? prevDay(d) : d;
  };
  const tradeDay = () => (nowHM() < DAY_CUT ? prevDay(today()) : today());
  // 본절: 수수료를 뺀 손익이 진입 금액(진입가 × 수량)의 ±0.2% 안이면 본절 (2026-11-27 사용자 기준). 승률 계산에서는 뺌
  const BE_PCT = 0.2;
  const beBy = (p, base) => p != null && base > 0 && Math.abs(p) <= base * BE_PCT / 100;
  const isBE = (t) => t.status === "closed" && beBy(realPnl(t), (t.en || 0) * (t.qty || 0));
  const isWin = (t) => realPnl(t) > 0 && !isBE(t), isLoss = (t) => realPnl(t) < 0 && !isBE(t);
  // 차트에 진행 중 포지션의 진입·손절·익절 선 (바이비트 차트라 업비트 원화 기록은 제외)
  function updatePosLines() { Chart.setPositions(st.trades.filter((t) => t.status === "open" && t.coin === st.coin && t.venue !== "upbit")); }
  // 매매 목록: 진행 중 → 달(요약, 접기) → 날짜(그날 손익) → 한 줄 매매
  const openMonths = new Set([today().slice(0, 7)]);
  const WD = ["일", "월", "화", "수", "목", "금", "토"];
  function tradeLine(t) {
    const cur = curOf(t), open = t.status === "open", lp = open ? livePrice(t) : null;
    const p = open ? (lp ? tradePnl(t, lp) : null) : realPnl(t) ?? netPnl(t);
    const ex = open ? lp : t.exit, s = t.side === "short" ? -1 : 1;
    const pct = ex && t.en ? (ex / t.en - 1) * 100 * s : null;
    const dup = shadowed(t);
    return `<div class="tline${dup ? " dup" : ""}" data-id="${t.id}"${dup ? ' title="자동 기록과 겹쳐서 손익 합계에서 뺐어요"' : ""}><span class="badge ${t.side === "buy" ? "spot" : t.side}">${sideName[t.side]}</span><b class="tc">${esc(t.coin)}</b>${!open && isBE(t) ? '<i class="betag">본절</i>' : ""}<span class="tv">${venueName[t.venue]}${dup ? " · 노트 (중복, 합계 제외)" : ""}</span>
      <span class="tp"><b class="${sgn(p || 0)}">${p == null ? "—" : (p > 0 ? "+" : "") + money(p, cur)}</b><small class="${sgn(pct || 0)}">${pct == null ? "" : pctS(pct)}</small></span></div>`;
  }
  // 달력 (매매 기록 맨 위에 항상): 날마다 손익(색), 익절·손절 수, 보유 중인 포지션 띠. 날짜를 누르면 아래 목록이 그날 매매로 바뀜, 다시 누르면 원래대로
  let calM = today().slice(0, 7), calSel = null;
  const shortC = (v) => {
    const a = Math.abs(v), s = v > 0 ? "+" : v < 0 ? "-" : "";
    if (cur === "KRW") return s + (a >= 1e8 ? (a / 1e8).toFixed(1) + "억" : a >= 1e4 ? Math.round(a / 1e4) + "만" : Math.round(a));
    return s + "$" + (a >= 1e4 ? Math.round(a / 1e3) + "k" : a >= 1e3 ? (a / 1e3).toFixed(1) + "k" : Math.round(a));
  };
  function renderCalendar(box) {
    const dOf = pnlDay, td = tradeDay();
    const [y, mo] = calM.split("-").map(Number), first = new Date(y, mo - 1, 1), nDays = new Date(y, mo, 0).getDate();
    const live = st.trades.filter((t) => !shadowed(t));
    const closedOn = (d) => live.filter((t) => t.status === "closed" && dOf(t) === d);
    const heldOn = (d) => live.filter((t) => t.date && t.date <= d && (t.status === "open" ? d <= td : d <= dOf(t)) && !(t.status === "closed" && t.date === dOf(t)));
    // 보유 띠: 진입(분할 청산 묶음)마다 한 줄. 들고 있던 날들이 끊기지 않고 이어진 선으로 (2026-12-02 사용자 요청)
    const groups = new Map();
    for (const t of live) {
      if (!t.date) continue;
      const k = entryKey(t), g = groups.get(k) || { side: t.side === "buy" ? "spot" : t.side, s: t.date, e: "", open: false };
      if (t.date < g.s) g.s = t.date;
      if (t.status === "open") g.open = true; else if (dOf(t) > g.e) g.e = dOf(t);
      groups.set(k, g);
    }
    const all = [...groups.values()].map((g) => Object.assign(g, { e: g.open ? td : g.e || g.s })).filter((g) => g.e > g.s).sort((a, b) => a.s.localeCompare(b.s));
    // 현물은 코인이 여러 개여도 한 줄로 합침 (들고 있던 날이 겹치면 이어 붙임). 줄은 3칸까지라 선물 먼저 자리를 줌 (2026-12-07 사용자 요청)
    const spot = [];
    for (const g of all.filter((x) => x.side === "spot")) { const l = spot[spot.length - 1]; if (l && g.s <= l.e) { if (g.e > l.e) l.e = g.e; if (g.open) l.open = true; } else spot.push({ side: "spot", s: g.s, e: g.e, open: g.open }); }
    const bars = all.filter((x) => x.side !== "spot").concat(spot);
    const laneEnd = [];
    for (const b of bars) { let l = laneEnd.findIndex((e) => e < b.s); if (l < 0) l = laneEnd.length; laneEnd[l] = b.e; b.lane = l; }
    const cells = [];
    for (let i = 0; i < first.getDay(); i++) cells.push(`<div class="cd empty"></div>`);
    let mSum = 0, mOk = true, mTp = 0, mSl = 0, mBe = 0;
    for (let n = 1; n <= nDays; n++) {
      const d = calM + "-" + String(n).padStart(2, "0"), cl = closedOn(d), held = heldOn(d), sum = sumPnl(cl);
      const tp = cl.filter(isWin).length, sl = cl.filter(isLoss).length, be = cl.filter(isBE).length;
      mTp += tp; mSl += sl; mBe += be; if (sum == null) mOk = false; else mSum += sum;
      const ins = live.filter((t) => t.date === d).length;
      const hb = bars.filter((b) => b.s <= d && d <= b.e && b.lane < 3), col = (first.getDay() + n - 1) % 7;
      cells.push(`<button class="cd${col === 0 ? " c0" : col === 6 ? " c6" : ""}${cl.length && be < cl.length ? (sum > 0 ? " win" : sum < 0 ? " loss" : "") : ""}${d === td ? " today" : ""}${d === calSel ? " sel" : ""}" data-d="${d}">
        <span class="cn">${n}</span>
        ${cl.length && sum != null ? `<b class="${sgn(sum)}">${shortC(sum)}</b>` : ""}
        <span class="cm">${tp ? `<i class="tp">익${tp > 1 ? tp : ""}</i>` : ""}${sl ? `<i class="sl">손${sl > 1 ? sl : ""}</i>` : ""}${be ? `<i class="be">본${be > 1 ? be : ""}</i>` : ""}${ins ? `<i class="in">●${ins > 1 ? ins : ""}</i>` : ""}</span>
        ${hb.length ? `<span class="hold">${hb.map((b) => `<i class="${b.side}${d === b.s ? " s" : ""}${d === b.e && !b.open ? " e" : ""}" style="bottom:${b.lane * 6}px"></i>`).join("")}</span>` : ""}
      </button>`);
    }
    const wr = mTp + mSl ? Math.round(mTp / (mTp + mSl) * 100) : 0;
    box.innerHTML = `<div class="tgroup cal">
      <div class="calh"><button id="calPrev" aria-label="이전 달">‹</button><b>${y}년 ${mo}월</b><button id="calNext" aria-label="다음 달">›</button></div>
      <div class="cals"><span>손익 <b class="${sgn(mSum)}">${mOk ? sgC(mSum) : "—"}</b></span><span><i class="tp">익절</i> ${mTp}</span><span><i class="sl">손절</i> ${mSl}</span>${mBe ? `<span><i class="be">본절</i> ${mBe}</span>` : ""}<span>승률 ${wr}%</span></div>
      <div class="cgrid">${WD.map((w, i) => `<span class="cw${i === 0 ? " sun" : i === 6 ? " sat" : ""}">${w}</span>`).join("")}${cells.join("")}</div>
      <div class="clg"><span><i class="hold-k long"></i>롱 보유</span><span><i class="hold-k short"></i>숏 보유</span><span><i class="hold-k spot"></i>현물 보유</span><span>● 진입</span></div>
    </div>`;
    const mv = (k) => { const x = new Date(y, mo - 1 + k, 1); calM = x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0"); renderTrades(); };
    $("calPrev").onclick = () => mv(-1); $("calNext").onclick = () => mv(1);
    box.querySelectorAll(".cd[data-d]").forEach((b) => b.onclick = () => { calSel = calSel === b.dataset.d ? null : b.dataset.d; renderTrades(); });
  }
  // 달력에서 고른 날의 매매 (종료·진입·보유 중)
  function dayDetail(sel) {
    const dOf = pnlDay, td = tradeDay();
    const heldOn = (d) => st.trades.filter((t) => !shadowed(t) && t.date && t.date <= d && (t.status === "open" ? d <= td : d <= dOf(t)) && !(t.status === "closed" && t.date === dOf(t)));
    let detail = "";
    {
      const cl = st.trades.filter((t) => t.status === "closed" && dOf(t) === sel);
      const ins = st.trades.filter((t) => t.date === sel && !cl.includes(t));
      const held = heldOn(sel).filter((t) => !cl.includes(t) && !ins.includes(t));
      const w = WD[new Date(sel + "T00:00:00").getDay()], ds = sumPnl(cl);
      const grp = (title, list) => list.length ? `<div class="tday"><span>${title}</span><span>${list.length}건</span></div>${list.map(tradeLine).join("")}` : "";
      detail = `<div class="tgroup"><div class="tmon static"><b>${+sel.slice(5, 7)}/${+sel.slice(8)} (${w})</b><span>${cl.length ? `손익 <b class="${sgn(ds || 0)}">${ds == null ? "—" : sgC(ds)}</b>` : "종료한 매매 없음"}</span></div>
        ${grp("종료 (익절·손절)", cl)}${grp("진입", ins)}${grp("보유 중", held)}
        ${!cl.length && !ins.length && !held.length ? `<div class="empty" style="padding:14px">이날은 매매가 없어요.</div>` : ""}</div>`;
    }
    // 그날 일지: 매매 아래에 짧게, 누르면 일지 화면에서 그날 전체 (2026-12-08 사용자 요청)
    const js = st.journal.filter((j) => j.date === sel).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
    const kindName = (j) => j.kind === "memo" && j.trade ? "체크" : j.kind === "shot" ? "차트" : j.kind === "talk" ? "상담" : "일지";
    detail += `<div class="tgroup dayJ"><div class="tday"><span>일지</span><span>${js.length ? js.length + "개" : ""}</span></div>
      ${js.length ? js.map((j) => `<button class="jline" type="button"><span class="jt">${esc(j.time || "")}</span><span class="badge ${j.kind === "talk" ? "open" : "spot"}">${kindName(j)}</span>${j.mood && j.mood.length ? `<span class="mut sm">${esc(j.mood.join(" · "))}</span>` : ""}${j.text ? `<p>${esc(j.text)}</p>` : j.img ? `<p class="mut">사진</p>` : ""}</button>`).join("") : `<div class="empty" style="padding:14px">이날은 일지가 없어요.</div>`}</div>`;
    return detail + `<button class="ghost calAll" id="calAll">전체 기록 보기</button>`;
  }
  function renderTrades() {
    const box = $("trList"), out = [];
    renderCalendar($("trCal"));
    if (calSel) {
      box.innerHTML = dayDetail(calSel);
      box.querySelectorAll(".tline").forEach((el) => el.onclick = () => tradeDetail(el.dataset.id));
      box.querySelectorAll(".jline").forEach((el) => el.onclick = () => jumpJournal(calSel));
      $("calAll").onclick = () => { calSel = null; renderTrades(); };
      return;
    }
    const open = st.trades.filter((t) => t.status === "open");
    const closed = st.trades.filter((t) => t.status === "closed");
    if (trFilter !== "closed" && open.length) out.push(`<div class="tgroup"><div class="tmon static"><b>진행 중</b><span>${open.length}건</span></div>${open.map(tradeLine).join("")}</div>`);
    if (trFilter !== "open") {
      const dOf = pnlDay;
      const sorted = closed.slice().sort((a, b) => (dOf(b) + (b.time || "")).localeCompare(dOf(a) + (a.time || "")));
      const months = [...new Set(sorted.map((t) => dOf(t).slice(0, 7)))];
      for (const m of months) {
        const ts = sorted.filter((t) => dOf(t).startsWith(m)), counted = ts.filter((t) => realPnl(t) != null && !isBE(t));
        const wins = counted.filter(isWin).length, sum = sumPnl(ts);
        const isOpen = openMonths.has(m);
        let body = "";
        if (isOpen) {
          const days = [...new Set(ts.map(dOf))];
          body = days.map((d) => {
            const dt = ts.filter((t) => dOf(t) === d), ds = sumPnl(dt), w = WD[new Date(d + "T00:00:00").getDay()];
            return `<div class="tday"><span>${+d.slice(5, 7)}/${+d.slice(8)} (${w})</span><b class="${sgn(ds || 0)}">${ds == null ? "" : sgC(ds)}</b></div>${dt.map(tradeLine).join("")}`;
          }).join("");
        }
        out.push(`<div class="tgroup"><button class="tmon" data-m="${m}"><b><small>${m.slice(0, 4)}년</small> ${+m.slice(5)}월</b><span>${ts.length}건 · 승률 ${counted.length ? Math.round(wins / counted.length * 100) : 0}% · <b class="${sgn(sum || 0)}">${sum == null ? "—" : sgC(sum)}</b></span><i>${isOpen ? "▾" : "▸"}</i></button>${body}</div>`);
      }
    }
    box.innerHTML = out.length ? out.join("") : `<div class="empty">아직 기록이 없어요. <b>+ 새 매매</b>로 시작해 보세요.</div>`;
    box.querySelectorAll(".tline").forEach((el) => el.onclick = () => tradeDetail(el.dataset.id));
    box.querySelectorAll(".tmon[data-m]").forEach((b) => b.onclick = () => { const m = b.dataset.m; openMonths.has(m) ? openMonths.delete(m) : openMonths.add(m); renderTrades(); });
  }
  function tradeRow(t) {
    const cur = curOf(t), lp = t.status === "open" ? livePrice(t) : null;
    const pnl = t.status === "open" ? (lp ? tradePnl(t, lp) : null) : netPnl(t);
    const pct = t.status === "open" && lp && t.en ? ((lp / t.en - 1) * 100 * (t.side === "short" ? -1 : 1)) : null;
    return `<div class="item" data-id="${t.id}">
      <div class="l1"><div><span class="badge ${t.side === "buy" ? "spot" : t.side}">${sideName[t.side]}</span><b>${esc(t.coin)}</b> <span class="mut sm">${venueName[t.venue]}${t.src === "bybit" || t.src === "upbit" ? " 자동" : ""} ·${esc(Market.TF[t.tf] ? Market.TF[t.tf].name : t.tf || "")}</span>${t.status === "open" ? ' <span class="badge open">진행 중</span>' : t.hit ? ` <span class="badge spot">${esc(t.hit)}</span>` : ""}</div>
      <b class="num ${sgn(pnl || 0)}">${pnl == null ? "—" : money(pnl, cur)}</b></div>
      <div class="l2"><span>${esc(t.date)} ${esc(t.time || "")} · 진입 ${t.en ? Chart.fmtP(t.en) : "—"}${t.exit ? " → " + Chart.fmtP(t.exit) : ""}</span><span>${pct != null ? `<b class="${sgn(pct)}">${pctS(pct)}</b>` : esc((t.basis || []).slice(0, 3).join(" · "))}</span></div>
    </div>`;
  }

  $("newTrade").onclick = () => tradeForm();
  function tradeForm(old) {
    const t = old || { venue: "bybit", coin: st.coin, side: "long", tf: st.tf, basis: [], mood: [] };
    const nn = old ? [] : newsNear(60), rl = rulesText();
    sheet(`<div class="sh"><h2>${old ? "매매 수정" : "새 매매"}</h2><button class="ghost" id="shX">닫기</button></div>
      ${old ? "" : `<div class="card">
        ${rl ? `<div class="rulesT"><b>내 매매 규칙</b>${esc(rl)}</div>` : ""}
        ${nn.map((e) => `<div class="chk warn"><i>!</i><span>${esc(newsText(e))}</span></div>`).join("")}
        <label>진입 전 체크</label><div class="ckl" id="fChk">${CHECK.map((c, i) => `<label><input type="checkbox" data-i="${i}">${esc(c)}</label>`).join("")}</div>
      </div>`}
      <div class="card">
        <label>거래소</label><div class="chips" id="fVen"></div>
        <div class="row"><div><label>종목</label><div class="chips" id="fCoin"></div></div><div id="sideW"><label>방향</label><div class="chips side" id="fSide"></div></div></div>
        <label>기준 시간봉</label><div class="chips" id="fTf"></div>
        <div class="row">
          <div><label for="fEn">진입가</label><div class="inp"><input id="fEn" type="number" inputmode="decimal" step="any" value="${t.en || ""}"><button type="button" id="fNow">현재가</button></div></div>
          <div><label for="fQty">수량 (코인 개수)</label><input id="fQty" type="number" inputmode="decimal" step="any" value="${t.qty || ""}" placeholder="예: 0.05"></div>
        </div>
        <div class="row">
          <div><label for="fSl">손절가</label><input id="fSl" type="number" inputmode="decimal" step="any" value="${t.sl || ""}"></div>
          <div><label for="fTp">익절가</label><input id="fTp" type="number" inputmode="decimal" step="any" value="${t.tp || ""}"></div>
        </div>
        <div id="fRisk" style="margin-top:8px"></div>
      </div>
      <div class="card">
        <label>시장 단계 <small class="mut" id="fPhG"></small></label><div class="chips" id="fPh"></div>
        <p class="mut sm" style="margin:6px 0 0">${PH_TXT}</p>
        <label>확신</label><div class="chips" id="fConf"></div>
        <label>매매 근거</label><div class="chips" id="fBasis"></div>
        <label for="fWhy">근거 메모</label><textarea id="fWhy" rows="3" placeholder="왜 이 자리에서 들어가는지">${esc(t.why || "")}</textarea>
      </div>
      <div class="card">
        <label>지금 심리 상태</label><div class="chips" id="fMood"></div>
        <label for="fMoodT">떠오르는 생각</label><textarea id="fMoodT" rows="2" placeholder="지금 머릿속에 있는 말을 그대로">${esc(t.moodText || "")}</textarea>
        <label class="chk" style="display:flex;gap:8px;align-items:center;color:var(--tx);font-weight:500"><input type="checkbox" id="fSnap" ${old ? "" : "checked"} style="width:18px;min-height:0">기준 시간봉 차트를 매매 기록과 일지에 저장 (그린 선 포함)</label>
      </div>
      <div class="err" id="fErr"></div>
      <button class="primary" id="fSave" style="width:100%;min-height:50px;margin-top:4px">${old ? "수정 저장" : "기록 저장"}</button>`);
    $("shX").onclick = closeSheet;
    let venue = t.venue, side = t.side, coin = t.coin, tf = t.tf;
    const sideBox = () => {
      $("sideW").style.display = venue === "upbit" ? "none" : "";
      if (venue === "upbit") side = "buy"; else if (side === "buy") side = "long";
      chips($("fSide"), [["롱", "long"], ["숏", "short"]], [side], false, (v) => v);
      $("fSide").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { side = b.dataset.v; risk(); guess(); }));
    };
    let getPh = chips($("fPh"), PH, t.phase ? [t.phase] : [], false), phPicked = !!t.phase;
    $("fPh").addEventListener("click", () => (phPicked = true));
    const getConf = chips($("fConf"), CONF, t.conf ? [t.conf] : [], false);
    // 시장 단계 추천: 4시간·1시간 구조를 계산해서 미리 골라 둠 (내가 고르면 그대로)
    let gq = 0;
    async function guess() {
      if (venue === "upbit" || !Market.COINS.includes(coin)) { $("fPhG").textContent = ""; return; }
      const my = ++gq; $("fPhG").textContent = "· 계산 중";
      const g = await phaseGuess(coin, side);
      if (my !== gq || !$("fPh")) return;
      $("fPhG").textContent = g ? `· 차트 추천 ${g}` : "";
      if (g && !phPicked) getPh = chips($("fPh"), PH, [g], false);
    }
    chips($("fVen"), [["바이비트 선물", "bybit"], ["업비트 현물", "upbit"]], [venue], false);
    $("fVen").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { venue = b.dataset.v; sideBox(); risk(); guess(); }));
    chips($("fCoin"), Market.COINS, [coin], false);
    $("fCoin").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { coin = b.dataset.v; guess(); }));
    chips($("fTf"), Object.entries(Market.TF).map(([k, v]) => [v.name, k]), [tf], false);
    $("fTf").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => (tf = b.dataset.v)));
    sideBox();
    const getBasis = chips($("fBasis"), BASIS.concat((t.basis || []).filter((b) => !BASIS.includes(b))), t.basis || [], true);
    const getMood = chips($("fMood"), MOODS, t.mood || [], true);
    $("fNow").onclick = () => { const p = venue === "upbit" ? st.upbit[coin] && st.upbit[coin].price : price(coin); if (p) { $("fEn").value = p; risk(); } };
    function risk() {
      const en = +$("fEn").value, q = +$("fQty").value, sl = +$("fSl").value, tp = +$("fTp").value, cur = venue === "upbit" ? "KRW" : "USD";
      const s = side === "short" ? -1 : 1, out = [];
      if (en && sl) out.push(`손절까지 ${((sl / en - 1) * 100).toFixed(2)}%` + (q ? ` (${money(s * (sl - en) * q, cur)})` : ""));
      if (en && tp) out.push(`익절까지 ${((tp / en - 1) * 100).toFixed(2)}%` + (q ? ` (${money(s * (tp - en) * q, cur)})` : ""));
      let rr = "";
      if (en && sl && tp && (tp - en) * s > 0 && (en - sl) * s > 0) {
        const R = (tp - en) / (en - sl);
        rr = R < 1 ? `<div class="chk warn"><i>!</i><span>손익비 1 : ${R.toFixed(2)} · 1:1보다 나빠요 (승률 ${Math.round(100 / (1 + R))}% 넘어야 이득)</span></div>`
          : `<div class="mut sm">손익비 <b>1 : ${R.toFixed(2)}</b> → 승률 <b>${Math.round(100 / (1 + R))}%</b> 넘으면 이득</div>`;
      }
      // 계좌 대비 위험 (선물): 손절되면 계좌의 몇 %를 잃는지
      let big = "";
      const eq = venue === "upbit" ? null : futEq(), c = riskCfg();
      if (venue !== "upbit" && en && sl && (en - sl) * s > 0) {
        if (eq && q) { const rp = Math.abs(en - sl) * q / eq * 100; big = `<div class="riskBig ${rp > c.per + 1e-9 ? "no" : "ok"}">손절되면 계좌 <b>−${rp.toFixed(1)}%</b><small>기준 ${c.per}% · ${money(Math.abs(en - sl) * q, "USD")}</small></div>`; }
        else if (!eq) big = `<div class="mut sm">바이비트 자산을 알면 계좌 대비 위험 %를 보여 줘요 (설정 → 자산)</div>`;
        if (eq) big += `<button type="button" class="sm" id="fFit" style="margin-top:6px">계좌 ${c.per}%만 잃는 수량 넣기</button>`;
      }
      $("fRisk").innerHTML = `<div class="mut sm">${out.join(" · ")}</div>${rr}${big}`;
      if ($("fFit")) $("fFit").onclick = () => { const d = Math.abs(en - sl); if (!d) return; $("fQty").value = +(eq * c.per / 100 / d).toFixed(coin === "BTC" ? 3 : 2); risk(); };
    }
    ["fEn", "fQty", "fSl", "fTp"].forEach((i) => $(i).addEventListener("input", risk)); risk(); guess();
    const chkDone = () => (old ? null : [...$("fChk").querySelectorAll("input")].filter((x) => x.checked).map((x) => CHECK[+x.dataset.i]));
    if (!old) $("fChk").addEventListener("change", () => { const b = $("fSave"); b.dataset.s = ""; b.textContent = "기록 저장"; });
    $("fSave").onclick = async () => {
      const en = +$("fEn").value;
      if (!en) { $("fErr").textContent = "진입가를 넣어 주세요."; return; }
      const done = chkDone();
      if (done && done.length < CHECK.length && $("fSave").dataset.s !== "1") { $("fSave").dataset.s = "1"; $("fSave").textContent = "체크 생략하고 저장 (한 번 더 누르기)"; $("fErr").textContent = `진입 전 체크 ${CHECK.length - done.length}개가 남았어요.`; return; }
      const was = old && old.status === "closed" ? [old.en, old.qty, old.side, old.venue].join("|") : null;
      const n = Object.assign(old || { id: Store.uid("t"), date: today(), time: nowHM(), status: "open" }, {
        venue, coin, side: venue === "upbit" ? "buy" : side, tf, en, qty: +$("fQty").value || 0, sl: +$("fSl").value || 0, tp: +$("fTp").value || 0,
        basis: getBasis(), why: $("fWhy").value.trim(), mood: getMood(), moodText: $("fMoodT").value.trim(),
        phase: getPh()[0] || "", conf: getConf()[0] || "",
      });
      // 끝난 매매의 진입가·수량을 고치면 손익도 다시 계산 (자동 기록은 거래소 손익 그대로)
      if (was && n.exit && n.src !== "bybit" && n.src !== "upbit" && was !== [n.en, n.qty, n.side, n.venue].join("|")) n.pnl = tradePnl(n);
      if (done) {
        n.chk = { done: done.length, skip: done.length < CHECK.length };
        if (n.chk.skip) await Store.put("journal", { id: "chk_" + n.id, kind: "memo", trade: n.id, date: today(), time: nowHM(), mood: [], text: `체크 생략 · ${n.coin} ${sideName[n.side]} 진입 (빠진 것: ${CHECK.filter((c) => !done.includes(c)).join(", ")})` });
      }
      const shot = $("fSnap").checked ? await captureEntry(n) : null;
      await Store.put("trades", n); await loadData(); closeSheet(); renderTrades(); renderHome();
      toast(shot ? `매매 기록 · ${Market.TF[tf].name} 차트를 일지에 넣었어요` : "매매를 기록했어요");
    };
  }

  function tradeDetail(id) {
    const t = st.trades.find((x) => x.id === id); if (!t) return;
    const auto = t.src === "bybit" || t.src === "upbit"; // 자동 기록: 진행 중인 건 거래소에서 바로 다시 들어오므로 삭제 단추 없음
    const cur = curOf(t), lp = livePrice(t), pnl = t.status === "open" ? (lp ? tradePnl(t, lp) : null) : netPnl(t);
    sheet(`<div class="sh"><h2><span class="badge ${t.side === "buy" ? "spot" : t.side}">${sideName[t.side]}</span>${esc(t.coin)} ${venueName[t.venue]}</h2><button class="ghost" id="shX">닫기</button></div>
      <div class="card"><div class="kv">
        <span>날짜</span><b>${esc(t.date)} ${esc(t.time || "")}</b>
        <span>시간봉</span><b>${esc(Market.TF[t.tf] ? Market.TF[t.tf].name : t.tf || "—")}</b>
        <span>진입가 · 수량</span><b>${Chart.fmtP(t.en)} · ${t.qty || "—"}</b>
        <span>손절 · 익절</span><b>${t.sl ? Chart.fmtP(t.sl) : "—"} · ${t.tp ? Chart.fmtP(t.tp) : "—"}</b>
        ${t.phase || t.conf ? `<span>시장 단계 · 확신</span><b>${esc(t.phase || "—")} · ${esc(t.conf || "—")}</b>` : ""}
        ${t.chk ? `<span>진입 전 체크</span><b class="${t.chk.skip ? "dn" : ""}">${t.chk.skip ? `생략 (${t.chk.done}/${CHECK.length})` : "다 함"}</b>` : ""}
        ${t.status === "open" ? `<span>현재가</span><b>${lp ? Chart.fmtP(lp) : "—"}</b><span>평가 손익</span><b class="${sgn(pnl || 0)}">${pnl == null ? "—" : money(pnl, cur)}</b>`
        : `<span>청산가</span><b>${t.exit ? Chart.fmtP(t.exit) : "—"} (${esc(t.closeDate || "")})</b><span>실현 손익</span><b class="${sgn(pnl || 0)}">${pnl == null ? "—" : money(pnl, cur)}</b><span>결과</span><b>${esc(t.hit || "—")}</b>`}
        ${t.fund ? `<span>펀딩비${t.status === "open" ? " (지금까지)" : " (손익에 포함)"}</span><b class="${sgn(t.fund)}">${money(t.fund, curOf(t))}</b>` : ""}
      </div></div>
      <div class="card"><h3>매매 근거</h3><div class="chips">${(t.basis || []).map((b) => `<button class="on" disabled>${esc(b)}</button>`).join("") || '<span class="mut sm">없음</span>'}</div>${t.why ? `<p style="white-space:pre-wrap;margin:10px 0 0">${esc(t.why)}</p>` : ""}</div>
      <div class="card"><h3>심리 상태</h3><div class="chips">${(t.mood || []).map((b) => `<button class="on" disabled>${esc(b)}</button>`).join("") || '<span class="mut sm">없음</span>'}</div>${t.moodText ? `<p style="white-space:pre-wrap;margin:10px 0 0">${esc(t.moodText)}</p>` : ""}
        ${t.lesson ? `<h3 style="margin-top:14px">청산 후 생각</h3><p style="white-space:pre-wrap;margin:0">${esc(t.lesson)}</p>` : ""}</div>
      ${(t.notes || []).length ? `<div class="card"><h3>포지션 동안 남긴 생각</h3>${t.notes.map((n) => noteLine(n, t.id, true)).join("")}</div>` : ""}
      ${["img", "imgRes"].map((f) => {
        const name = f === "img" ? "진입 때 차트" : "결과 차트";
        return t[f] ? `<div class="card"><div class="sh" style="margin-bottom:8px"><h3 style="margin:0">${name}</h3><button class="sm" data-draw="${f}">✏️ 그리기·수정</button></div><img class="pic" src="${t[f]}" alt="${name}" data-view="${f}"></div>`
          : `<button class="addPic" data-add="${f}">+ ${name} 사진 넣기 <small>(스크린샷)</small></button>`;
      }).join("")}
      <input type="file" id="dPic" accept="image/*" hidden>
      <div class="row wrap">${t.status === "open" ? `${t.src === "bybit" || t.src === "upbit" ? "" : '<button id="dClose">청산 기록</button>'}<button class="primary" id="dBasis">근거 적기</button>` : auto ? "" : '<button id="dReopen">진행 중으로 되돌리기</button>'}<button id="dEdit">수정</button>${auto && t.status === "open" ? "" : '<button class="danger" id="dDel">삭제</button>'}</div>`);
    $("shX").onclick = closeSheet;
    $("dEdit").onclick = () => tradeForm(t);
    $("sheetIn").querySelectorAll("[data-nd]").forEach((b) => b.onclick = async () => { if (await delNote(t.id, b.dataset.at)) { tradeDetail(t.id); renderOpen(); } });
    $("sheetIn").querySelectorAll("[data-draw]").forEach((b) => b.onclick = async () => { closeSheet(); await new Promise((r) => setTimeout(r, 50)); await editRecordImage("trades", t, b.dataset.draw); tradeDetail(t.id); });
    $("sheetIn").querySelectorAll("[data-view]").forEach((im) => im.onclick = () => viewImg(im.src));
    let addField = null;
    $("sheetIn").querySelectorAll("[data-add]").forEach((b) => b.onclick = () => { addField = b.dataset.add; $("dPic").click(); });
    $("dPic").onchange = async (e) => {
      const f = e.target.files[0]; if (!f || !addField) return;
      t[addField] = await shrink(f, 1600); t[addField + "Edit"] = null;
      await Store.put("trades", t); await loadData(); toast("사진을 넣었어요"); tradeDetail(t.id);
    };
    if ($("dClose")) $("dClose").onclick = () => closeForm(t);
    if ($("dBasis")) $("dBasis").onclick = () => basisForm(t.id);
    if ($("dReopen")) $("dReopen").onclick = async () => { Object.assign(t, { status: "open", exit: 0, pnl: null, hit: "" }); await Store.put("trades", t); await loadData(); tradeDetail(t.id); renderTrades(); };
    if ($("dDel")) $("dDel").onclick = async (e) => {
      if (e.target.dataset.s !== "1") { e.target.dataset.s = "1"; e.target.textContent = "한 번 더 누르면 삭제"; return; }
      if (auto) await Store.bury(t.id);
      await Store.del("trades", t.id); await loadData(); closeSheet(); renderTrades(); toast("삭제했어요");
    };
  }
  // 진입 차트 자동 캡처: 근거에 적은 시간봉(15분이면 15분, 1시간이면 1시간)으로 찍어서
  // ① 매매 기록의 '진입 때 차트' ② 일지(차트 기록)에 넣음. 다 찍으면 보던 차트로 돌아감
  async function captureEntry(t) {
    if (!Market.CHART.includes(t.coin)) return null;
    const tf = Market.TF[t.tf] ? t.tf : st.tf, prev = { coin: st.coin, tf: st.tf };
    await setChart(t.coin, tf);
    const img = await chartShot();
    if (prev.coin !== st.coin || prev.tf !== st.tf) setChart(prev.coin, prev.tf);
    if (!img) return null;
    if (!t.imgEdit) t.img = img;
    const sid = "shot_" + t.id + "_" + (t.date || today()), old = await Store.get("journal", sid);
    const text = `${t.coin} ${Market.TF[tf].name} · ${sideName[t.side]} 진입 ${t.en ? Chart.fmtP(t.en) : ""}${(t.basis || []).length ? " · " + t.basis.join(", ") : ""}${t.why ? " · " + t.why : ""}`;
    if (old && old.imgEdit) {
      // 이미 그림을 그려 둔 캡처는 덮지 않고 새로 하나 더 남김
      await Store.put("journal", { id: sid + "_" + Date.now().toString(36), kind: "shot", trade: t.id, date: today(), time: nowHM(), text, mood: t.mood || [], img, imgEdit: null });
    } else {
      await Store.put("journal", Object.assign(old || { id: sid, kind: "shot", trade: t.id, date: today(), time: nowHM() }, { text, mood: t.mood || [], img, imgEdit: null }));
    }
    return img;
  }
  // 진입 근거 빠른 입력 (칩 · 시간봉 · 한 줄 메모 · 심리 · 차트 그림)
  function basisForm(id) {
    const t = st.trades.find((x) => x.id === id); if (!t) return;
    const chartOk = t.venue !== "upbit" && Market.CHART.includes(t.coin);
    sheet(`<div class="sh"><h2><span class="badge ${t.side === "buy" ? "spot" : t.side}">${sideName[t.side]}</span>${esc(t.coin)} 진입 근거</h2><button class="ghost" id="shX">닫기</button></div>
      <div class="card">
        <div class="mut sm">진입 ${t.en ? Chart.fmtP(t.en) : "—"}${t.qty ? ` · ${t.qty}개` : ""}${t.sl ? ` · 손절 ${Chart.fmtP(t.sl)}` : ""}${t.tp ? ` · 익절 ${Chart.fmtP(t.tp)}` : ""}</div>
        <label>근거</label><div class="chips" id="bBasis"></div>
        <label>기준 시간봉</label><div class="chips" id="bTf"></div>
        <label for="bWhy">한 줄 메모</label><textarea id="bWhy" rows="2" placeholder="예: 4시간 채널 하단 + RSI 다이버전스">${esc(t.why || "")}</textarea>
        <label>지금 심리</label><div class="chips" id="bMood"></div>
        <label>감정 세기</label><div class="chips" id="bLv"></div>
        <div class="row" style="margin-top:0"><div><label>잠</label><div class="chips" id="bSleep"></div></div><div><label>잃은 걸 되찾고 싶은 마음</label><div class="chips" id="bChase"></div></div></div>
        ${chartOk ? `<p class="mut sm" id="bShotNote" style="margin:12px 0 0">📷 저장하면 고른 시간봉 차트(그린 선 · 진입선 포함)가 <b>매매 기록과 일지에 자동으로</b> 들어가요.</p>` : ""}
      </div>
      <button class="primary" id="bSave" style="width:100%;min-height:50px">저장</button>`);
    $("shX").onclick = closeSheet;
    const getB = chips($("bBasis"), BASIS.concat((t.basis || []).filter((b) => !BASIS.includes(b))), t.basis || [], true);
    let tf = t.tf || st.tf;
    chips($("bTf"), Object.entries(Market.TF).map(([k, v]) => [v.name, k]), [tf], false);
    $("bTf").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => (tf = b.dataset.v)));
    const getM = chips($("bMood"), MOODS, t.mood || [], true);
    const feel = Object.assign({ lv: "", sleep: "", chase: "" }, t.feel || {});
    const one = (el, items, k) => { chips(el, items, [String(feel[k])], false); el.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => (feel[k] = b.dataset.v))); };
    one($("bLv"), [["1 잔잔", "1"], ["2", "2"], ["3 보통", "3"], ["4", "4"], ["5 매우 셈", "5"]], "lv");
    one($("bSleep"), [["잘 잠", "충분"], ["부족", "부족"]], "sleep");
    one($("bChase"), [["없음", "없음"], ["조금", "조금"], ["강함", "강함"]], "chase");
    $("bSave").onclick = async () => {
      $("bSave").disabled = true; $("bSave").textContent = "저장하는 중…";
      Object.assign(t, { basis: getB(), tf, why: $("bWhy").value.trim(), mood: getM(), feel });
      const shot = chartOk ? await captureEntry(t) : null;
      await Store.put("trades", t); await loadData(); closeSheet(); renderHome(); renderTrades();
      toast(shot ? `진입 근거 저장 · ${Market.TF[tf].name} 차트를 일지에 넣었어요` : "진입 근거를 저장했어요");
    };
  }

  function closeForm(t) {
    sheet(`<div class="sh"><h2>청산 기록</h2><button class="ghost" id="shX">닫기</button></div>
      <div class="card">
        <div class="row" style="margin-top:0"><div><label for="cEx">청산가</label><div class="inp"><input id="cEx" type="number" inputmode="decimal" step="any"><button type="button" id="cNow">현재가</button></div></div>
        <div><label for="cFee">수수료 (${curOf(t) === "KRW" ? "원" : "$"})</label><input id="cFee" type="number" inputmode="decimal" step="any" value="${t.fee || ""}"></div></div>
        <div class="row"><button type="button" id="cTp" ${t.tp ? "" : "disabled"}>익절가로</button><button type="button" id="cSl" ${t.sl ? "" : "disabled"}>손절가로</button></div>
        <div class="mut sm" id="cRes" style="margin-top:8px"></div>
        <label>결과</label><div class="chips" id="cHit"></div>
        <label>지금 심리 상태</label><div class="chips" id="cMood"></div>
        <label for="cLes">청산 후 생각 · 배운 점</label><textarea id="cLes" rows="3">${esc(t.lesson || "")}</textarea>
        <label class="chk" style="display:flex;gap:8px;align-items:center;color:var(--tx);font-weight:500"><input type="checkbox" id="cSnap" checked style="width:18px;min-height:0">지금 차트 그림을 결과로 저장</label>
      </div>
      <button class="primary" id="cSave" style="width:100%;min-height:50px">청산 저장</button>`);
    $("shX").onclick = closeSheet;
    let hit = "";
    const getMood = chips($("cMood"), MOODS, [], true);
    const setHit = (h) => { hit = h; chips($("cHit"), [["적중 O", "O"], ["미적중 X", "X"], ["부분", "부분"]], [h], false); $("cHit").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => (hit = b.dataset.v))); };
    setHit("");
    const calc = () => { const ex = +$("cEx").value; t.fee = +$("cFee").value || 0; const p = ex ? tradePnl(t, ex) : null; $("cRes").innerHTML = p == null ? "" : `실현 손익 <b class="${sgn(p)}">${money(p, curOf(t))}</b>`; if (p != null && !hit) setHit(p > 0 ? "O" : p < 0 ? "X" : "부분"); };
    $("cNow").onclick = () => { const p = livePrice(t); if (p) { $("cEx").value = p; calc(); } };
    $("cTp").onclick = () => { $("cEx").value = t.tp; setHit("O"); calc(); };
    $("cSl").onclick = () => { $("cEx").value = t.sl; setHit("X"); calc(); };
    ["cEx", "cFee"].forEach((i) => $(i).addEventListener("input", calc));
    $("cSave").onclick = async () => {
      const ex = +$("cEx").value; if (!ex) { toast("청산가를 넣어 주세요"); return; }
      Object.assign(t, { status: "closed", exit: ex, closeDate: today(), closeTime: nowHM(), fee: +$("cFee").value || 0, hit, lesson: $("cLes").value.trim() });
      t.pnl = tradePnl(t);
      const m = getMood(); if (m.length) t.closeMood = m;
      if ($("cSnap").checked && t.coin === st.coin) t.imgRes = (await chartShot()) || t.imgRes || null;
      await Store.put("trades", t); await loadData(); closeSheet(); renderTrades(); toast("청산을 기록했어요");
    };
  }

  // ---------- 일지 ----------
  const isDiary = (j) => j.kind === "diary" || (j.kind === "memo" && !j.trade); // 예전 홈 메모도 일지로 봄
  $("jDate").value = today();
  let getMood = chips($("moodChips"), MOODS, [], true), jImg, jImgEdit, jEdit = null;
  // 그리기 편집기 열기 (뒤로가기로도 닫힘). 저장하면 { img: 합친 그림, edit: { base, marks } }
  async function editImage(base, marks) {
    const layer = { type: "markup" };
    layers.push(layer); history.pushState({ ta: layers.length }, "");
    const r = await Markup.open(base, marks);
    if (layers[layers.length - 1] === layer) { layers.pop(); ignorePop++; history.back(); }
    return r;
  }
  function jPrev(src) {
    $("jImgPrev").innerHTML = src ? `<div class="thumbW"><img class="thumb" src="${src}" alt="첨부 사진"><button type="button" class="thumbX" aria-label="사진 지우기">✕</button></div><button type="button" class="sm" id="jDraw">✏️ 그리기·글씨</button>` : "";
    if (src) $("jDraw").onclick = async () => {
      const ed = jImgEdit !== undefined ? jImgEdit : jEdit ? jEdit.imgEdit : null;
      const r = await editImage((ed && ed.base) || src, ed && ed.marks);
      if (!r) return;
      jImg = r.img; jImgEdit = r.edit || (ed ? null : null); if (!r.edit && ed) jImg = ed.base;
      jPrev(jImg); $("jMsg").textContent = "그림을 고쳤어요. 저장을 눌러야 반영돼요.";
    };
    if (!src) return;
    $("jImgPrev").querySelector(".thumb").onclick = () => viewImg(src);
    $("jImgPrev").querySelector(".thumbX").onclick = () => { jImg = null; jImgEdit = null; jPrev(null); $("jMsg").textContent = "사진을 뺐어요. 저장을 눌러야 반영돼요."; };
  }
  // 사진 크게 보기
  function viewImg(src, onEdit) {
    sheet(`<div class="sh"><h2>사진</h2><div class="row" style="margin:0;flex:none;gap:6px">${onEdit ? '<button class="sm" id="shDraw">✏️ 그리기·수정</button>' : ""}<button class="ghost" id="shX">닫기</button></div></div><img class="pic" src="${src}" alt="사진">`);
    $("shX").onclick = closeSheet;
    if (onEdit) $("shDraw").onclick = () => { closeSheet(); setTimeout(onEdit, 50); };
  }
  // 저장된 기록의 사진 그리기·수정 (field: "img" / "imgRes")
  async function editRecordImage(store, rec, field) {
    const ed = rec[field + "Edit"];
    const r = await editImage((ed && ed.base) || rec[field], ed && ed.marks);
    if (!r) return false;
    rec[field] = r.edit ? r.img : (ed ? ed.base : r.img);
    rec[field + "Edit"] = r.edit || null;
    await Store.put(store, rec); await loadData();
    toast("그림을 저장했어요");
    return true;
  }
  // 일지 쓰는 칸 (홈·일지 화면이 같은 칸을 씀)
  const jTa = $("jText"), jCard = $("diaryCard");
  let jDraft = null; // 지난 일지를 고치는 동안 쓰던 글을 잠깐 보관
  const jGrow = () => { jTa.style.height = "auto"; if (jTa.scrollHeight) jTa.style.height = jTa.scrollHeight + "px"; };
  const jInJournal = () => jCard.parentElement.id === "jSlot";
  const jDay = () => jEdit ? jEdit.date : jInJournal() ? $("jDate").value || today() : today();
  function jTitle() { const d = jDay(); $("jTitle").textContent = (d === today() ? "오늘의" : d.slice(5).replace("-", "/")) + " 일지" + (jEdit ? " 고치기" : ""); }
  function fillForm(j, draft) {
    jEdit = j || null; jImg = draft ? draft.img : undefined; jImgEdit = draft ? draft.imgEdit : undefined;
    const x = draft || j || {};
    jTa.value = x.text || "";
    getMood = chips($("moodChips"), MOODS, x.mood || [], true);
    jPrev(x.img);
    $("jSave").textContent = j ? "고친 내용 저장" : "저장";
    jTitle(); jGrow();
  }
  const jEmpty = () => !jEdit && !jTa.value.trim() && !getMood().length && !jImg;
  function jOpen(on) { jCard.classList.toggle("open", on); jGrow(); }
  // 고치던 것을 끝내고 쓰던 글로 되돌림
  function endEdit() { if (!jEdit) return; const d = jDraft; jDraft = null; fillForm(null, d); }
  function formHome() {
    if (!jInJournal()) { jTitle(); return; }
    $("jHome").appendChild(jCard);
    endEdit(); $("jCancel").hidden = true; $("jMsg").textContent = "";
    jTitle(); jOpen(!jEmpty());
  }
  function formJournal() {
    $("jSlot").appendChild(jCard); $("jCancel").hidden = false; $("jMsg").textContent = "";
    jTitle(); jOpen(true);
  }
  function openWrite() { jOpen(true); jTa.focus(); }
  jTa.addEventListener("input", jGrow);
  jTa.addEventListener("focus", () => { if (!jEdit) $("jMsg").textContent = ""; jOpen(true); });
  document.addEventListener("click", (e) => { // 아무것도 안 적고 다른 곳을 누르면 다시 접힘
    if (!jInJournal() && jCard.classList.contains("open") && e.target.isConnected && !jCard.contains(e.target) && jEmpty()) jOpen(false);
  });
  $("jNew").onclick = () => { endEdit(); formJournal(); jTa.focus(); };
  $("jCancel").onclick = formHome;
  $("jImgBtn").onclick = () => $("jImg").click();
  $("jImg").onchange = async (e) => { const f = e.target.files[0]; if (!f) return; jImg = await shrink(f); jImgEdit = null; jPrev(jImg); e.target.value = ""; };
  // PC: 일지 칸이 보일 때 Ctrl+V로 스크린샷 붙여넣기
  document.addEventListener("paste", async (e) => {
    if (!jCard.offsetParent || Markup.isOpen() || (e.target.matches && e.target.matches("input,textarea") && e.target !== jTa)) return;
    const it = [...(e.clipboardData ? e.clipboardData.items : [])].find((x) => x.type.startsWith("image/"));
    if (!it) return;
    e.preventDefault(); jOpen(true);
    jImg = await shrink(it.getAsFile()); jImgEdit = null; jPrev(jImg);
    $("jMsg").textContent = "스크린샷을 붙여 넣었어요. 저장을 눌러야 반영돼요.";
  });
  $("jDate").onchange = () => { if (jEdit) formHome(); jTitle(); renderJournal(); };
  $("jSave").onclick = async () => {
    const text = $("jText").value.trim(), mood = getMood();
    const img = jImg === undefined ? (jEdit && jEdit.img) || null : jImg;
    const imgEdit = jImgEdit === undefined ? (jEdit && jEdit.imgEdit) || null : jImgEdit;
    if (!text && !mood.length && !img) { $("jMsg").textContent = "내용을 적어 주세요."; return; }
    $("jSave").disabled = true; $("jMsg").textContent = "저장하는 중…";
    try {
      const wasEdit = !!jEdit;
      const e = Object.assign({}, jEdit || { id: Store.uid("j"), kind: "diary", date: jDay(), time: nowHM() }, { text, mood, img, imgEdit: img ? imgEdit : null });
      await Store.put("journal", e);
      await loadData();
      if (wasEdit) endEdit(); else fillForm(null);
      formHome(); jTa.blur(); jOpen(!jEmpty()); renderJournal();
      $("jMsg").textContent = (wasEdit ? "고쳤어요 · " : "저장했어요 · ") + nowHM(); toast(wasEdit ? "일지를 고쳤어요" : "일지를 저장했어요");
    } catch (x) {
      $("jMsg").textContent = "저장하지 못했어요: " + (x && (x.message || x.name) || x);
    } finally { $("jSave").disabled = false; }
  };
  // 일지 보기: 모든 일지를 최신순으로 쭉 (날짜마다 구분선), 카드를 누르면 수정·삭제 (2026-12-08 사용자 요청: 1번 방식)
  let feedDays = 14;
  const dayLbl = (d) => { const x = new Date(d + "T00:00:00"); return `${x.getMonth() + 1}월 ${x.getDate()}일 (${WD[x.getDay()]})`; };
  // 달력 등에서 특정 날 일지로 이동
  function jumpJournal(d) {
    const all = [...new Set(st.journal.map((j) => j.date))].sort().reverse(), i = all.indexOf(d);
    if (i >= feedDays) feedDays = i + 7;
    openRec("vJournal");
    const g = document.querySelector(`#dayList .jDayG[data-day="${d}"]`);
    if (g) g.scrollIntoView({ block: "start" }); else scrollTo({ top: 0 });
  }
  function renderJournal() {
    $("jDate").value = today();
    const kindName = (j) => j.kind === "memo" && j.trade ? "체크" : j.kind === "shot" ? "차트" : j.kind === "talk" ? "상담" : "";
    const all = [...new Set(st.journal.map((j) => j.date))].sort().reverse(), days = all.slice(0, feedDays), td = today();
    // 한 줄씩: 시간 · 기분 · 첫 줄. 누르면 펼쳐서 전체 내용 + 수정·삭제
    const card = (j) => `<div class="jRow" data-id="${j.id}"><div class="jR1"><span class="t">${esc(j.time || "")}</span>${kindName(j) ? `<span class="badge ${j.kind === "talk" ? "open" : "spot"}">${kindName(j)}</span>` : ""}<span class="jx">${esc(j.text || (j.img ? "사진" : ""))}</span>${j.mood && j.mood.length ? `<span class="jm">${esc(j.mood[0])}</span>` : ""}${j.img ? `<span class="jm">📷</span>` : ""}</div><div class="jMore">${j.mood && j.mood.length > 1 ? `<div class="mut sm">${esc(j.mood.join(" · "))}</div>` : ""}${j.img ? `<img class="thumb" data-img="${j.id}" src="${j.img}" alt="첨부 사진">` : ""}<div class="jAct"><button class="ghost sm" data-edit="${j.id}"${isDiary(j) ? "" : " hidden"}>수정</button><button class="ghost sm danger" data-del="${j.id}">삭제</button></div></div></div>`;
    $("dayList").innerHTML = days.length ? days.map((d) => {
      const js = st.journal.filter((j) => j.date === d).sort((a, b) => (b.time || "").localeCompare(a.time || ""));
      return `<div class="jDayG" data-day="${d}"><div class="jDayH"><b>${dayLbl(d)}</b>${d === td ? `<span class="badge open">오늘</span>` : ""}</div><div class="jBox">${js.map(card).join("")}</div></div>`;
    }).join("") + (all.length > days.length ? `<button class="ghost pMore" id="pMore" type="button">더 보기 (${all.length - days.length}일)</button>` : "")
      : `<div class="empty">아직 일지가 없어요. + 쓰기를 눌러 첫 일지를 적어 보세요.</div>`;
    if ($("pMore")) $("pMore").onclick = () => { feedDays += 30; renderJournal(); };
    // 카드를 누르면 수정·삭제 버튼이 나옴
    $("dayList").querySelectorAll(".jRow").forEach((el) => el.onclick = (e) => { if (e.target.closest("button,img")) return; const on = !el.classList.contains("open"); $("dayList").querySelectorAll(".jRow.open").forEach((x) => x.classList.remove("open")); el.classList.toggle("open", on); });
    $("dayList").querySelectorAll("[data-edit]").forEach((b) => b.onclick = () => {
      const j = st.journal.find((x) => x.id === b.dataset.edit); if (!j) return;
      if (!jEdit) jDraft = { text: jTa.value, mood: getMood(), img: jImg, imgEdit: jImgEdit };
      formJournal(); fillForm(j);
      jCard.scrollIntoView({ behavior: "smooth", block: "center" }); jTa.focus();
    });
    $("dayList").querySelectorAll("[data-img]").forEach((im) => im.onclick = () => {
      const j = st.journal.find((x) => x.id === im.dataset.img);
      viewImg(im.src, j ? async () => { if (await editRecordImage("journal", j, "img")) renderJournal(); } : null);
    });
    $("dayList").querySelectorAll("[data-del]").forEach((b) => b.onclick = async () => {
      if (b.dataset.s !== "1") { b.dataset.s = "1"; b.textContent = "한 번 더 누르면 삭제"; return; }
      await Store.del("journal", b.dataset.del); await loadData(); renderJournal();
    });
  }

  // ---------- 회계 ----------
  let pnlRange = "month";
  seg($("pnlSeg"), [["이번 달", "month"], ["지난달", "prev"], ["올해", "year"], ["전체", "all"]], pnlRange, (v) => { pnlRange = v; renderAcct(); });
  function inRange(d) {
    if (!d) return false;
    const [y, m] = tradeDay().split("-").map(Number), ym = (yy, mm) => `${yy}-${String(mm).padStart(2, "0")}`;
    if (pnlRange === "month") return d.startsWith(ym(y, m));
    if (pnlRange === "prev") return d.startsWith(m === 1 ? ym(y - 1, 12) : ym(y, m - 1));
    if (pnlRange === "year") return d.startsWith(String(y));
    return true;
  }
  function renderAcct() {
    if ($("wdBody")) renderCash();
    renderKp(); renderAcct2();
  }
  function renderKp() {
    $("aFx").textContent = st.fx ? "₩" + st.fx.rate.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";
    $("aFxNote").textContent = st.fx ? "기준 " + new Date(st.fx.at).toLocaleDateString("ko-KR") + " · 하루 한 번 갱신" : "불러오는 중";
    const u = st.upbit.USDT;
    $("aUsdt").textContent = u ? "₩" + u.price.toLocaleString("ko-KR") : "—";
    $("aUsdtNote").textContent = u && st.fx ? `환율 대비 ${pctS((u.price / st.fx.rate - 1) * 100)}` : "";
    $("kpTable").innerHTML = `<table><tr><th>종목</th><th>업비트</th><th>바이비트(원화)</th><th>김프</th></tr>${Market.COINS.map((c) => {
      const up = st.upbit[c], p = price(c), k = kimp(c);
      return `<tr><td><b>${c}</b></td><td>${up ? krw(up.price) : "—"}</td><td>${p && st.fx ? krw(p * st.fx.rate) : "—"}</td><td class="${sgn(k || 0)}">${k == null ? "—" : pctS(k)}</td></tr>`;
    }).join("")}</table>`;
  }
  function renderAcct2() {
    const closed = st.trades.filter((t) => t.status === "closed" && inRange(pnlDay(t)) && !shadowed(t));
    const sum = (v) => closed.filter((t) => t.venue === v).reduce((a, t) => a + (realPnl(t) ?? 0), 0);
    const by = sum("bybit"), ub = sum("upbit"), tot = (toKrw(by, "USD") ?? 0) + ub;
    const wins = closed.filter(isWin).length, bes = closed.filter(isBE).length, dec = closed.filter((t) => isWin(t) || isLoss(t)).length;
    $("pnlBody").innerHTML = `<div class="kv" style="margin-top:12px">
      <span>바이비트 (선물)</span><b class="${sgn(by)}">${usd(by)}${st.fx ? ` <span class="mut sm">${krw(by * st.fx.rate)}</span>` : ""}</b>
      <span>업비트 (현물)</span><b class="${sgn(ub)}">${krw(ub)}</b>
      <span>합계 (원화)</span><b class="${sgn(tot)}" style="font-size:18px">${krw(tot)}</b>
      <span>종료한 매매</span><b>${closed.length}건 · 수익 ${wins}건${bes ? ` · 본절 ${bes}건` : ""}${dec ? ` (승률 ${Math.round(wins / dec * 100)}%)` : ""}</b>
    </div>`;
    const open = st.trades.filter((t) => t.status === "open");
    $("openBody").innerHTML = open.length ? `<table><tr><th>포지션</th><th>진입</th><th>현재</th><th>평가 손익</th></tr>${open.map((t) => {
      const lp = livePrice(t), p = lp ? tradePnl(t, lp) : null;
      return `<tr><td><span class="badge ${t.side === "buy" ? "spot" : t.side}">${sideName[t.side]}</span>${t.coin}</td><td>${Chart.fmtP(t.en)}</td><td>${lp ? Chart.fmtP(lp) : "—"}</td><td class="${sgn(p || 0)}">${p == null ? "—" : money(p, curOf(t))}</td></tr>`;
    }).join("")}</table>` : `<div class="empty">진행 중인 포지션이 없어요.</div>`;
  }

  // ---------- 홈 ----------
  let cur = Store.pref.get("cur", "USD");
  const fmtC = (v, c = cur) => (c === "KRW" ? krw(v) : usd(v));
  const sgC = (v, c = cur) => (v > 0 ? "+" : "") + fmtC(v, c);
  const conv = (v, from, to = cur) => { if (from === to) return v; if (!st.fx) return null; return from === "USD" ? v * st.fx.rate : v / st.fx.rate; };
  $("curBtn").onclick = () => { cur = cur === "USD" ? "KRW" : "USD"; Store.pref.set("cur", cur); renderHome(); };
  const ymNow = () => today().slice(0, 7);
  function sumPnl(list) {
    let v = 0, ok = true;
    for (const t of list) { const p = realPnl(t); if (p == null) continue; const c = conv(p, curOf(t)); if (c == null) ok = false; else v += c; }
    return ok ? v : null;
  }
  // 업비트 자산 = 원화 + 코인 수량 × 지금 업비트 가격 (PC가 남긴 잔고 기록으로 계산, 폰에서도 보임)
  function bybitEquity() {
    if (Bybit.equity) return Bybit.equity;
    const s = st.bbSnap; return s && s.v ? { v: s.v, w: s.w, at: s.at } : null;
  }
  // 직접 넣은 자산 금액: 동기화되는 기록(legacy/manual_assets)에 두고, 예전 기기 저장값은 처음 한 번 옮김
  const mget = (k) => (st.manual && st.manual[k] != null ? st.manual[k] : Store.pref.get(k, "")) || "";
  let mT = 0;
  const mset = (k, v) => {
    Store.pref.set(k, v);
    st.manual = Object.assign({ id: "manual_assets" }, st.manual || {}, { [k]: v });
    clearTimeout(mT); mT = setTimeout(() => Store.put("legacy", st.manual), 600);
  };
  function moveManual() {
    if (st.manual) return;
    const b = Store.pref.get("asBybit", ""), u = Store.pref.get("asUpbit", "");
    if (b || u) { st.manual = { id: "manual_assets", asBybit: b, asUpbit: u }; Store.put("legacy", st.manual); }
  }
  function upbitEquity() {
    const s = st.upSnap; if (!s) return null;
    let v = s.krw || 0;
    for (const [c, a] of Object.entries(s.coins || {})) v += a.qty * ((st.upbit[c] && st.upbit[c].price) || a.avg || 0);
    return Math.round(v);
  }
  function renderHero() {
    const closed = st.trades.filter((t) => t.status === "closed");
    const mPl = sumPnl(closed.filter((t) => pnlDay(t).startsWith(tradeDay().slice(0, 7)))), pl = sumPnl(closed);
    let un = 0, unB = 0, unU = 0, unBu = 0, bbOpen = 0, bbMiss = false;
    for (const t of st.trades.filter((x) => x.status === "open")) {
      const lp = livePrice(t), p = lp ? tradePnl(t, lp) : null, c = p == null ? null : conv(p, curOf(t));
      if (t.venue !== "upbit") { bbOpen++; if (p == null || curOf(t) !== "USD") bbMiss = true; else unBu += p; }
      if (c != null) { un += c; if (t.venue === "upbit") unU += c; else unB += c; }
    }
    const ubAuto = upbitEquity();
    // 바이비트 자동 잔고 = 미실현 뺀 잔고 + 지금 가격의 미실현 (잔고는 5분마다라 미실현이 늦게 따라와서). 가격을 모르면 바이비트 값 그대로
    const bbAuto = bybitEquity(), bbLive = bbAuto && bbAuto.w != null && !bbMiss && (bbOpen || Math.abs(bbAuto.v - bbAuto.w) < 0.01) ? bbAuto.w + unBu : null;
    const bb = bbAuto ? (bbLive != null ? bbLive : bbAuto.v) : +mget("asBybit") || 0, ub = ubAuto != null ? ubAuto : +mget("asUpbit") || 0;
    const eqU = bb ? conv(bb, "USD") : 0, eqK = ub ? conv(ub, "KRW") : 0, has = !!(bb || ub);
    const eq = has && eqU != null && eqK != null ? eqU + eqK : null;
    // 바이비트 자동 잔고에는 미실현이 이미 들어 있음. 손으로 넣은 값엔 더해 줌
    const eqShow = eq == null ? null : eq + (bbAuto ? 0 : unB) + (ubAuto != null ? 0 : unU);
    const base = eqShow == null ? 0 : eqShow - un;
    const pc = (x, b) => (eqShow != null && b > 0 ? `${x >= 0 ? "+" : "−"}${Math.abs(x / b * 100).toFixed(1)}%` : "");
    const sym = cur === "KRW" ? "₩" : "$";
    const num = (v) => fmtC(Math.abs(v)).slice(1);
    $("hHero").innerHTML = `<div class="hl">현재 자산</div>`
      + (eqShow == null
        ? `<div class="hv empty">${has ? "환율을 불러오는 중…" : "자산을 아직 몰라요"}</div>${has ? "" : `<button class="primary" id="hSet">설정에서 바이비트 연결 · 자산 입력</button>`}`
        : `<div class="hv"><span class="cs">${eqShow < 0 ? "-" : ""}${sym}</span>${num(eqShow)}</div>`
          + `<div class="hsub">${bb ? `<span>바이비트 <b>${usd(bb)}</b>${bbAuto ? " · 자동" : ""}</span>` : ""}${ub ? `<span>업비트 <b>${krw(ub)}</b>${ubAuto != null ? " · 자동" : ""}</span>` : ""}${un ? `<span>미실현 <b class="${sgn(un)}">${sgC(un)}</b></span>` : ""}</div>`)
      + `<div class="hrow"><div><span>이번 달</span><b class="${sgn(mPl || 0)}">${mPl == null ? "—" : sgC(mPl)}</b><small class="${sgn(mPl || 0)}">${mPl == null ? "" : pc(mPl, base - mPl)}</small></div>`
      + `<div><span>누적</span><b class="${sgn(pl || 0)}">${pl == null ? "—" : sgC(pl)}</b><small class="${sgn(pl || 0)}">${pl == null ? "" : pc(pl, base - pl)}</small></div></div>`;
    { const c = cashCalc(), done = c.target > 0 && c.mOutAll >= c.target;
      $("hHero").insertAdjacentHTML("beforeend", (c.target > 0 ? wdBar(c) : `<div class="hwd"><span>이번 달 출금</span><b>${krw(c.mOutAll)}</b></div>`) + (done ? "" : wdSugHtml(c))); }
    $("hHero").insertAdjacentHTML("beforeend", `<button class="hlink" id="hAcct">돈 관리 · 출금 내역 <i>›</i></button>`);
    $("hAcct").onclick = () => showView("vAcct");
    if ($("hSet")) $("hSet").onclick = () => showView("vSet");
    $("curSym").textContent = sym;
  }
  // 폰: 트레이딩뷰 앱이 링크를 가로채면서 /chart/?symbol= 의 코인을 무시하고 마지막 차트를 열어서, 코인이 주소에 들어간 종목 페이지로 엶 (2026-12-06 사용자 요청)
  if (/Android|iPhone|iPad/i.test(navigator.userAgent)) document.querySelectorAll('.lk a[href*="tradingview.com/chart/?symbol=BYBIT"]').forEach((a) => {
    const [ex, s] = decodeURIComponent(a.href.split("symbol=")[1]).split(":");
    a.href = `https://www.tradingview.com/symbols/${s}/?exchange=${ex}`;
  });
  function pickCoin(c) { setChart(c); }
  function renderTicks() {
    $("hTick").innerHTML = Market.COINS.map((c) => {
      const t = st.tick[c] || {}, p = price(c), k = kimp(c);
      return `<button class="tick" data-c="${c}"><span class="t1">${c}<span class="chg ${sgn(t.chg || 0)}">${t.chg != null ? pctS(t.chg) : "—"}</span></span><b>${p ? Chart.fmtP(p) : "—"}</b><small>김프 <span class="${sgn(k || 0)}">${k == null ? "—" : pctS(k)}</span> · 차트 ›</small></button>`;
    }).join("");
    $("hTick").querySelectorAll(".tick").forEach((b) => b.onclick = () => { pickCoin(b.dataset.c); lastTab = "vChart"; showView("vChart"); });
  }
  // 진행 중 포지션에 그때그때 생각 적기 (포지션 기록의 notes에 시간순으로 쌓임)
  async function addNote(id, text) {
    const t = st.trades.find((x) => x.id === id); if (!t || !text) return;
    t.notes = [...(t.notes || []), { at: Date.now(), d: today(), tm: nowHM(), text }];
    await Store.put("trades", t); await loadData(); toast("생각을 남겼어요");
  }
  async function delNote(id, at) {
    const t = st.trades.find((x) => x.id === id); if (!t) return false;
    const n = (t.notes || []).find((x) => String(x.at) === String(at)); if (!n) return false;
    if (!confirm(`이 생각을 지울까요?\n\n"${n.text}"`)) return false;
    t.notes = t.notes.filter((x) => x !== n);
    await Store.put("trades", t); await loadData(); toast("생각을 지웠어요"); return true;
  }
  // full: 날짜 항상 표시 (상세 화면)
  const noteLine = (n, id, full) => `<div class="pn"><span class="pnT"><span class="mut">${!full && n.d === today() ? "" : esc(n.d.slice(5)) + " "}${esc(n.tm)}</span> ${esc(n.text)}</span>${id ? `<button class="pnDel" data-nd="${id}" data-at="${n.at}" aria-label="이 생각 지우기">✕</button>` : ""}</div>`;
  // 진행 중 포지션 접기: 접으면 코인·손익·%만 보이고 근거·생각 칸은 숨김. 이 기기에서 기억 (2026-12-06 사용자 요청)
  let openFold = !!Store.pref.get("openFold", false);
  $("hOpenFold").onclick = () => { openFold = !openFold; Store.pref.set("openFold", openFold); foldOpen(); };
  function foldOpen() { $("hOpen").classList.toggle("fold", openFold); $("hOpenFold").textContent = openFold ? "펼치기" : "접기"; }
  function renderOpen() {
    // 생각을 쓰는 중이면 다시 그리지 않음 (쓰던 글이 지워지지 않게)
    const typing = [...$("hOpen").querySelectorAll(".pnIn")].some((x) => x.value.trim() || document.activeElement === x);
    if (typing) return;
    const open = st.trades.filter((t) => t.status === "open");
    $("hOpenFold").hidden = !open.length; foldOpen();
    const td = new Date(today()).getTime();
    $("hOpen").innerHTML = open.length ? open.map((t) => {
      const days = Math.max(1, Math.round((td - new Date(t.date).getTime()) / 864e5) + 1);
      const has = (t.basis && t.basis.length) || t.why;
      const line = has
        ? `<div class="bline"><span>${esc([...(t.basis || []), t.why].filter(Boolean).join(" · "))}</span><button class="sm ghost" data-b="${t.id}">수정</button></div>`
        : `<div class="bline need"><span>근거 미입력</span><button class="sm primary" data-b="${t.id}">근거 적기</button></div>`;
      const notes = (t.notes || []).slice(-2);
      const pn = `<div class="pnote">${notes.map((n) => noteLine(n, t.id)).join("")}<div class="pnRow"><textarea class="pnIn" rows="1" data-n="${t.id}" placeholder="지금 이 포지션에 대한 생각" enterkeyhint="done" autocomplete="off" spellcheck="false"></textarea><button class="sm primary" data-ns="${t.id}">남기기</button></div></div>`;
      // 수량·규모 (규모 = 수량 × 지금 가격, 선물은 레버리지 옆에 증거금도). 2026-12-07 사용자 요청
      const lp = livePrice(t), q = +t.qty || 0, size = q && (lp || t.en) ? q * (lp || t.en) : null, cur = curOf(t);
      const qs = q ? q.toLocaleString("en-US", { maximumFractionDigits: q >= 100 ? 0 : q >= 1 ? 3 : 5 }) : "";
      const l3 = q ? `<div class="l3"><span>${qs} ${esc(t.coin)}</span>${size ? `<span>규모 <b>${money(size, cur)}</b></span>` : ""}${t.lev > 1 && size ? `<span>${t.lev}배 · 증거금 ${money(size / t.lev, cur)}</span>` : ""}${t.fund ? `<span>펀딩비 <b class="${sgn(t.fund)}">${money(t.fund, cur)}</b></span>` : ""}</div>` : "";
      return tradeRow(t).replace(`<b>${esc(t.coin)}</b>`, `<i class="live"></i><b>${esc(t.coin)}</b>`).replace(/(<div class="l2"><span>)/, `$1보유 ${days}일 · `).replace(/<\/div>\s*$/, l3 + line + pn + "</div>");
    }).join("") : `<div class="empty">진행 중인 포지션이 없어요.</div>`;
    $("hOpen").querySelectorAll(".item").forEach((el) => el.onclick = () => tradeDetail(el.dataset.id));
    $("hOpen").querySelectorAll("[data-b]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); basisForm(b.dataset.b); });
    $("hOpen").querySelectorAll(".pnote").forEach((x) => x.onclick = (e) => e.stopPropagation());
    const send = async (id) => { const inp = $("hOpen").querySelector(`.pnIn[data-n="${id}"]`), v = inp.value.trim(); if (!v) return; inp.value = ""; inp.blur(); await addNote(id, v); renderOpen(); };
    $("hOpen").querySelectorAll("[data-ns]").forEach((b) => b.onclick = () => send(b.dataset.ns));
    $("hOpen").querySelectorAll("[data-nd]").forEach((b) => b.onclick = async () => { if (await delNote(b.dataset.nd, b.dataset.at)) renderOpen(); });
    $("hOpen").querySelectorAll(".pnIn").forEach((inp) => {
      inp.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); send(inp.dataset.n); } };
      inp.oninput = () => { inp.style.height = "auto"; inp.style.height = inp.scrollHeight + 2 + "px"; };
    });
  }
  function renderHome() {
    $("topDate").textContent = new Date().toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "short" });
    renderHero(); renderRules(); renderNews(); renderFng(); renderTicks(); renderOpen();
  }
  // 공포·탐욕 지수: 코인마켓캡 (브라우저에서 바로 못 받아서 GitHub가 1시간마다 받아 둔 파일). 없으면 alternative.me 로 대신
  // 10 이하 빨강, 5 이하 깜빡임 + (허락했으면) 폰 알림. 2026-11-29 사용자 요청
  const FNG_URL = "https://raw.githubusercontent.com/luckybaby8837-dev/trading-agent/data/fng.json";
  const fngName = (v) => (v < 20 ? "극단적 공포" : v < 40 ? "공포" : v < 60 ? "중립" : v < 80 ? "탐욕" : "극단적 탐욕");
  st.fng = Store.pref.get("fng", null);
  async function loadFng() {
    let f = null;
    try { const r = await fetch(FNG_URL + "?t=" + Math.floor(Date.now() / 300e3)); if (r.ok) { const j = await r.json(); if (j && j.v != null) f = j; } } catch {}
    if (!f) try {
      const j = await (await fetch("https://api.alternative.me/fng/?limit=8")).json();
      const d = (j.data || []).map((x) => ({ v: +x.value, t: +x.timestamp })).reverse();
      if (d.length) f = { src: "alternative.me", v: d[d.length - 1].v, t: d[d.length - 1].t, list: d, at: Math.floor(Date.now() / 1000) };
    } catch {}
    if (f) { st.fng = f; Store.pref.set("fng", f); }
    renderFng(); fngAlarm();
  }
  function renderFng() {
    const f = st.fng, box = $("hFng");
    if (!f || f.v == null) { box.hidden = true; return; }
    const v = f.v, lv = v <= 5 ? " x" : v <= 10 ? " r" : "";
    const prev = f.list && f.list.length > 1 ? f.list[f.list.length - 2].v : null;
    const old = Date.now() / 1000 - (f.at || f.t) > 6 * 3600;
    const when = new Date(f.t * 1000), ws = `${when.getMonth() + 1}/${when.getDate()} ${when.toTimeString().slice(0, 5)}`;
    const cmc = f.src === "coinmarketcap";
    box.hidden = false; box.className = "card fng" + lv;
    box.innerHTML = `<div class="fngTop"><span>공포·탐욕 지수 <small>${cmc ? "코인마켓캡" : "alternative.me (대신)"}</small></span><b>${v}</b></div>
      <div class="fngBar"><i style="left:${Math.max(0, Math.min(100, v))}%"></i></div>
      <div class="fngSub"><span>${fngName(v)}${prev != null ? ` · 전날 ${prev}` : ""}</span><span>${old ? "업데이트 늦음 · " : ""}${ws}</span></div>
      ${v <= 5 ? `<div class="fngAlert">5 이하 · 아주 드문 극단 공포${"Notification" in window && Notification.permission === "default" ? ` <button class="sm" id="fngPerm">폰 알림 켜기</button>` : ""}</div>` : v <= 10 ? `<div class="fngNote">10 이하 · 극단 공포</div>` : ""}`;
    const b = $("fngPerm"); if (b) b.onclick = () => Notification.requestPermission().then(() => { renderFng(); fngAlarm(); });
  }
  // 5 이하가 되면 그날 한 번만 진동 + 알림 (앱이 열려 있을 때)
  function fngAlarm() {
    const f = st.fng; if (!f || f.v > 5) return;
    const day = today(); if (Store.pref.get("fngAlarm", "") === day) return;
    Store.pref.set("fngAlarm", day);
    notifyMe(`공포·탐욕 지수 ${f.v}`, "5 이하 · 아주 드문 극단 공포 구간이에요", "fng");
  }
  // 진동 + 폰 알림 (앱이 열려 있을 때, 알림은 허락했을 때만)
  function notifyMe(title, body, tag) {
    alarmLog({ t: Date.now(), title, body, tag });
    try { navigator.vibrate && navigator.vibrate([300, 150, 300]); } catch {}
    if ("Notification" in window && Notification.permission === "granted" && navigator.serviceWorker)
      navigator.serviceWorker.ready.then((r) => r.showNotification(title, { body, icon: "icon-192.png", tag })).catch(() => {});
  }
  // ---------- 알람 모음: 이 기기에서 울린 알람을 30일(최대 200개) 보관 (2026-12-16 사용자 요청) ----------
  const alarmList = () => { const a = Store.pref.get("alarms", []); return Array.isArray(a) ? a : []; };
  const alarmSave = (a) => Store.pref.set("alarms", a.filter((x) => x.t > Date.now() - 30 * 864e5).sort((x, y) => y.t - x.t).slice(0, 200));
  function alarmLog(x) { alarmSave([x, ...alarmList()]); alarmBadge(); if ($("alBody")) alarmOpened(); }
  function alarmBadge() {
    const seen = +Store.pref.get("alarmSeen", 0), n = alarmList().filter((x) => x.t > seen).length;
    $("alCnt").hidden = !n; $("alCnt").textContent = n > 99 ? "99+" : n;
    $("alBtn").setAttribute("aria-label", n ? `알람 모음, 새 알람 ${n}개` : "알람 모음");
  }
  // 종류: [이름, 눌렀을 때 갈 화면, 그 화면에서 보여 줄 자리]
  const alarmKind = (tag = "") => tag.startsWith("liq") ? ["청산", "vMarket", "lqBody"] : tag.startsWith("fr") ? ["펀딩비", "vMarket", "ttBody"] : ["공포·탐욕", "vMarket", "hFng"];
  function alarmOpened() {
    const seen = +Store.pref.get("alarmSeen", 0), L = alarmList(), yd = new Date(Date.now() - 864e5).toDateString(), td = new Date().toDateString();
    let day = "", h = "";
    for (const x of L) {
      const d = new Date(x.t), ds = d.toDateString();
      if (ds !== day) { day = ds; h += `<div class="alDay">${ds === td ? "오늘" : ds === yd ? "어제" : `${d.getMonth() + 1}월 ${d.getDate()}일 (${"일월화수목금토"[d.getDay()]})`}</div>`; }
      h += `<button class="alRow${x.t > seen ? " new" : ""}" data-tag="${esc(x.tag)}"><time>${x.noTime ? "—" : d.toTimeString().slice(0, 5)}</time><span><b>${esc(x.title)}</b><small>${esc(x.body)}</small></span><em>${alarmKind(x.tag)[0]}</em></button>`;
    }
    $("alBody").innerHTML = h || `<div class="empty">아직 울린 알람이 없어요</div>`;
    $("alBody").querySelectorAll(".alRow").forEach((b) => b.onclick = () => {
      const [, v, id] = alarmKind(b.dataset.tag);
      closeSheet(); showView(v);
      setTimeout(() => { const el = $(id); if (el) (el.closest(".card") || el).scrollIntoView({ block: "center" }); }, 150);
    });
    Store.pref.set("alarmSeen", Date.now()); alarmBadge();
  }
  $("alBtn").onclick = () => {
    sheet(`<div class="sh"><h2>알람 모음</h2><button class="ghost" id="shX">닫기</button></div><div id="alBody"></div>
      <details class="nt"><summary>어떤 알람이 울리나요?</summary><p class="mut sm">
        · 청산: 1시간에 BTC 1억 달러, ETH 5천만 달러를 넘을 때<br>
        · 펀딩비: 거래소 3곳이 모두 과열일 때 (하루 한 번)<br>
        · 공포·탐욕 지수: 5 이하일 때 (하루 한 번)<br><br>
        앱이 열려 있을 때만 울려요. 30일 동안 보관하고, 폰과 PC는 따로 쌓여요.</p></details>`);
    $("shX").onclick = closeSheet; alarmOpened();
  };
  // 모음이 생기기 전에 울린 알람: 남아 있는 '마지막으로 울린 때'만 한 번 옮겨 옴 (금액은 남아 있지 않음)
  if (!Store.pref.get("alarmsInit", 0)) {
    const old = [], nb = "알람 모음이 생기기 전 기록 · 자세한 숫자는 없어요";
    const dayT = (s) => new Date(s + "T00:00:00").getTime();
    for (const c of Market.COINS) {
      for (const i of [0, 1]) for (const lv of [1, 2]) {
        const t = +Store.pref.get(`liqAl_${c}_${i}_${lv}`, 0), nm = `${c} ${i ? "숏" : "롱"} ${lv > 1 ? "초대량" : "대량"} 청산`;
        if (t) old.push({ t, title: nm, body: nb, tag: `liq_${c}_${i}` });
        const hh = +Store.pref.get(`liqAlH_${c}_${i}_${lv}`, 0);
        if (hh) old.push({ t: hh * 3600e3, title: nm, body: nb, tag: `liqH_${c}_${i}` });
      }
      for (const s of ["hot", "cold"]) { const d = Store.pref.get(`frAlarm_${c}_${s}`, ""); if (d) old.push({ t: dayT(d), noTime: 1, title: `${c} 펀딩비 ${s === "hot" ? "롱 과열" : "숏 과열"}`, body: nb, tag: `frAlarm_${c}_${s}` }); }
    }
    const fd = Store.pref.get("fngAlarm", ""); if (fd) old.push({ t: dayT(fd), noTime: 1, title: "공포·탐욕 지수 5 이하", body: nb, tag: "fng" });
    alarmSave([...alarmList(), ...old]); Store.pref.set("alarmSeen", Date.now()); Store.pref.set("alarmsInit", 1);
  }
  alarmBadge();
  function renderRules() { const r = rulesText(), b = $("hRules"); b.hidden = !r; b.innerHTML = r ? `<div class="rulesT"><b>내 매매 규칙</b>${esc(r)}</div>` : ""; }
  let hT = 0;
  function homeSoon() { if (hT || !$("vHome").classList.contains("on") || document.hidden) return; hT = setTimeout(() => { hT = 0; renderHero(); renderTicks(); }, 1000); }
  function renderSet() {
    const a = bybitEquity();
    $("asBybit").value = a ? a.v.toFixed(2) : mget("asBybit");
    $("asBybit").disabled = !!a;
    const u = upbitEquity();
    $("asUpbit").value = u != null ? u : mget("asUpbit");
    $("asUpbit").disabled = u != null;
    renderFontPick();
  }
  // 숫자 글꼴 고르기
  const FONTS = [
    { k: "plex", short: "IBM Plex", name: "IBM Plex Sans KR", note: "시크릿 노트와 같은 글꼴", css: "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@400;500;600;700&display=swap", fam: '"IBM Plex Sans KR"' },
    { k: "noto", short: "Noto", name: "Noto Sans KR", note: "구글 기본 고딕", css: "https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;600;700&display=swap", fam: '"Noto Sans KR"' },
    { k: "nanum", short: "나눔고딕", name: "나눔고딕", note: "둥글고 넓은 숫자", css: "https://fonts.googleapis.com/css2?family=Nanum+Gothic:wght@400;700;800&display=swap", fam: '"Nanum Gothic"' },
    { k: "roboto", short: "Roboto", name: "Roboto", note: "안드로이드 기본 숫자", css: "https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&display=swap", fam: "Roboto" },
    { k: "pretendard", short: "Pretendard", name: "Pretendard", note: "지금 앱 글자", css: null, fam: '"Pretendard"' },
  ];
  const loaded = new Set();
  function loadFont(f) {
    if (!f.css || loaded.has(f.k)) return;
    loaded.add(f.k);
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = f.css; document.head.appendChild(l);
  }
  function applyFont(k) {
    const f = FONTS.find((x) => x.k === k) || FONTS[0];
    loadFont(f);
    document.documentElement.style.setProperty("--mono", `${f.fam},"Pretendard",system-ui,sans-serif`);
    if (document.fonts) document.fonts.ready.then(() => Chart.retheme());
    return f.k;
  }
  let numFont = applyFont(Store.pref.get("numFont", "plex"));
  function renderFontPick() {
    FONTS.forEach(loadFont);
    const ff = (f) => f.fam.replace(/"/g, "&quot;") + ",sans-serif";
    const curF = FONTS.find((x) => x.k === numFont) || FONTS[0];
    $("fontPick").innerHTML = `<div class="chips">${FONTS.map((f) => `<button class="${f.k === numFont ? "on" : ""}" data-k="${f.k}" style="font-family:${ff(f)}">${f.short}</button>`).join("")}</div>
      <div class="fpv" style="font-family:${ff(curF)}">$2,246.58 · +1.54%</div>`;
    $("fontPick").querySelectorAll("[data-k]").forEach((b) => b.onclick = () => { numFont = applyFont(b.dataset.k); Store.pref.set("numFont", numFont); renderFontPick(); });
  }

  $("asBybit").oninput = () => mset("asBybit", $("asBybit").value);
  $("asUpbit").oninput = () => mset("asUpbit", $("asUpbit").value);

  // ---------- 출금 (회계팀) ----------
  // 출금·입금 기록: { kind: "out"|"in", venue, amount, cur, rate(그때 환율), type: "profit"|"principal"|"auto", date, memo }
  // 계산은 시크릿 노트와 같은 방식: 날짜순으로 손익·출금을 쌓으면서, "이익+원금(자동)" 출금은 그때까지 출금 가능한 이익만큼을 이익, 나머지를 원금으로 나눔
  const toKRWr = (v, c, r) => (c === "KRW" ? v : st.fx || r ? v * (r || st.fx.rate) : null);
  const WD_TYPE = { profit: "이익 출금", principal: "원금 출금", auto: "이익+원금 출금" };
  // 출금 합계에서 빼는 기록: 거래소 이동으로 표시한 것, 또는 업비트 자동 기록이 시작된 뒤의 노트 기록(같은 돈이 자동 기록과 겹침)
  const UB_AUTO_FROM = "2026-10-14";
  const isDupNote = (c) => c.src === "note" && ((c.date || "") >= UB_AUTO_FROM || /합계/.test(c.memo || ""));
  const cashOff = (c) => (c.move != null ? !!c.move : isDupNote(c));
  const offTag = (c) => (c.move ? "거래소 이동" : "중복 · 자동 기록과 겹침");
  function cashCalc() {
    const ym = ymNow(), ev = [];
    let ok = true;
    for (const t of st.trades.filter((x) => x.status === "closed")) {
      const p = realPnl(t); if (p == null) continue;
      const k = toKRWr(p, curOf(t), t.rate); if (k == null) { ok = false; continue; }
      ev.push({ d: pnlDay(t), t: "pl", v: k });
    }
    for (const c of st.cash) {
      if (cashOff(c)) continue; // 바이비트↔업비트처럼 내 거래소끼리 옮긴 돈, 자동 기록과 겹친 노트 기록은 출금이 아님
      const k = toKRWr(c.amount, c.cur, c.rate); if (k == null) { ok = false; continue; }
      ev.push({ d: c.date, t: c.kind, k: c.type, v: k, id: c.id });
    }
    ev.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : (a.t === "pl" ? 0 : 1) - (b.t === "pl" ? 0 : 1)));
    let pl = 0, out = 0, outP = 0, inn = 0, mPl = 0, mOut = 0, mOutAll = 0, mOutP = 0, mIn = 0;
    const split = {};
    for (const x of ev) {
      const m = x.d.slice(0, 7) === ym;
      if (x.t === "pl") { pl += x.v; if (m) mPl += x.v; }
      else if (x.t === "out") {
        const pp = x.k === "principal" ? x.v : x.k === "auto" ? Math.max(0, x.v - Math.max(0, pl - (out - outP))) : 0;
        out += x.v; outP += pp; split[x.id] = { profit: x.v - pp, principal: pp };
        if (m) { mOut += x.v - pp; mOutP += pp; mOutAll += x.v; }
      } else { inn += x.v; if (m) mIn += x.v; }
    }
    const pct = +Store.pref.get("wdPct", 50) || 50, target = +Store.pref.get("wdTarget", 0) || 0;
    const wdb = Math.max(0, pl - (out - outP));
    const sug = mPl > 0 ? Math.max(0, Math.min(wdb, mPl * pct / 100 - mOut)) : 0;
    return { ok, pl, mPl, mOut, mOutP, mOutAll, mIn, wdb, sug, pct, target, split };
  }
  const fromKRW = (v) => conv(v, "KRW");
  const FK = (v) => { const x = fromKRW(v); return x == null ? "—" : fmtC(x); };
  function wdBar(c) {
    if (!(c.target > 0)) return `<div class="wprog"><span>이번 달 출금 ${krw(c.mOutAll)}</span></div>`;
    const r = c.mOutAll / c.target, p = Math.round(r * 100), done = r >= 1;
    return `<div class="wprog${done ? " ok" : ""}"><div class="wbar"><i style="width:${Math.min(100, p)}%"></i></div><span>${done ? `✓ 이번 달 출금 목표 달성 · ${krw(c.mOutAll)} / ${krw(c.target)} (${p}%)` : `이번 달 출금 ${krw(c.mOutAll)} / 목표 ${krw(c.target)} (${p}%)`}</span></div>`;
  }
  function wdSugHtml(c) {
    if (!c.ok && !st.fx) return "";
    if (c.sug > 0) return `<div class="wsug">이번 달 출금 추천 <b>${FK(c.sug)}</b> <small>이번 달 이익의 ${c.pct}%</small></div>`;
    if (c.mPl <= 0) return `<div class="wsug mutd">이번 달은 아직 이익이 없어서 출금 추천이 없어요</div>`;
    return `<div class="wsug mutd">이번 달 추천만큼 이미 출금했어요 · 이번 달 이익 출금 ${krw(c.mOut)}</div>`;
  }
  const money2 = (x) => (x.cur === "KRW" ? krw(x.amount) : usd(x.amount));
  function renderCash() {
    const c = cashCalc();
    $("wdBody").innerHTML = wdSugHtml(c) + wdBar(c)
      + `<div class="kv" style="margin-top:12px">
        <span>이번 달 실현 손익</span><b class="${sgn(c.mPl)}">${FK(c.mPl)}</b>
        <span>이번 달 출금</span><b>${krw(c.mOutAll)}</b>
        <span class="ind">└ 이익</span><b>${krw(c.mOut)}</b>
        <span class="ind">└ 원금</span><b>${krw(c.mOutP)}</b>
        <span>이번 달 입금</span><b>${krw(c.mIn)}</b>
        <span>출금 가능 이익 <small class="mut">(누적 이익 − 이익 출금)</small></span><b>${FK(c.wdb)}</b></div>`;
    $("wdTarget").value = c.target || ""; $("wdPct").value = Store.pref.get("wdPct", "") || "";
    // 내역: 달마다 묶어서 전부
    const list = st.cash.slice().sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
    const months = [...new Set(list.map((x) => x.date.slice(0, 7)))];
    $("wdList").innerHTML = list.length ? months.map((m) => {
      const xs = list.filter((x) => x.date.startsWith(m));
      let o = 0, i = 0; for (const x of xs) { if (cashOff(x)) continue; const k = toKRWr(x.amount, x.cur, x.rate) || 0; if (x.kind === "out") o += k; else i += k; }
      return `<div class="wdm"><b>${m.replace("-", "년 ")}월</b><span>출금 ${krw(o)}${i ? ` · 입금 ${krw(i)}` : ""}</span></div>` + xs.map((x) => {
        const sp = c.split[x.id], off = cashOff(x), tag = off ? offTag(x) : x.kind === "out" ? WD_TYPE[x.type] || "출금" : x.type === "interest" ? "이자" : "입금";
        const detail = !off && x.kind === "out" && x.type === "auto" && sp ? `<small class="mut">이익 ${krw(sp.profit)} · 원금 ${krw(sp.principal)}</small>` : "";
        return `<div class="kvrow wdr"><span><span class="badge ${x.kind === "out" ? "spot" : "open"}">${tag}</span>${esc(x.date.slice(5))} · ${venueName[x.venue]}${x.src === "note" ? " · 노트" : ""}${x.memo ? " · " + esc(x.memo) : ""}${detail ? "<br>" + detail : ""}</span><span><b class="${off ? "mut" : x.kind === "in" ? "up" : ""}">${x.kind === "in" ? "+" : "−"}${money2(x)}</b> <button class="sm ghost" data-wmove="${x.id}">${off ? (x.kind === "in" ? "입금으로" : "출금으로") : "이동으로"}</button> <button class="sm ghost danger" data-wdel="${x.id}">삭제</button></span></div>`;
      }).join("");
    }).join("") : `<div class="empty">아직 출금·입금 기록이 없어요.<br>노트 기록은 설정 → 데이터 → 노트 백업을 다시 불러오면 들어와요.</div>`;
    $("wdList").querySelectorAll("[data-wmove]").forEach((b) => b.onclick = async () => {
      const x = st.cash.find((y) => y.id === b.dataset.wmove); if (!x) return;
      const off = cashOff(x);
      await Store.put("cash", Object.assign({}, x, { move: !off })); await loadData(); renderCash(); renderHome();
      toast(off ? "합계에 다시 넣었어요" : "거래소 이동으로 바꿨어요 · 합계에서 빠져요");
    });
    $("wdList").querySelectorAll("[data-wdel]").forEach((b) => b.onclick = async () => {
      if (b.dataset.s !== "1") { b.dataset.s = "1"; b.textContent = "한 번 더"; return; }
      if (b.dataset.wdel.startsWith("ub_")) await Store.bury(b.dataset.wdel);
      await Store.del("cash", b.dataset.wdel); await loadData(); renderCash(); renderHome();
    });
  }
  $("wdTarget").oninput = () => { cfgSet("wdTarget", $("wdTarget").value); renderCash(); };
  $("wdPct").oninput = () => { cfgSet("wdPct", $("wdPct").value); renderCash(); };
  $("wdAdd").onclick = () => {
    sheet(`<div class="sh"><h2>출금 · 입금 기록</h2><button class="ghost" id="shX">닫기</button></div>
      <div class="card">
        <label>종류</label><div class="chips" id="cKind"></div>
        <label>거래소</label><div class="chips" id="cVen"></div>
        <div id="cTypeW"><label>무슨 돈인가요?</label><div class="chips" id="cType"></div><p class="mut sm" style="margin:6px 0 0">잘 모르겠으면 "이익+원금"을 고르세요. 출금 가능한 이익만큼은 이익, 넘는 부분은 원금으로 자동으로 나눠요.</p></div>
        <div class="row"><div><label for="cAmt" id="cAmtL">금액</label><input id="cAmt" type="number" inputmode="decimal" step="any"></div><div><label for="cDate">날짜</label><input id="cDate" type="date" value="${today()}"></div></div>
        <div id="cRateW"><label for="cRate">그날 환율 (원/달러)</label><input id="cRate" type="number" inputmode="decimal" step="any" value="${st.fx ? st.fx.rate.toFixed(1) : ""}"></div>
        <label for="cMemo">메모</label><input id="cMemo" placeholder="예: 생활비">
      </div><div class="err" id="cErr"></div>
      <button class="primary" id="cSave" style="width:100%;min-height:50px">저장</button>`);
    $("shX").onclick = closeSheet;
    let kind = "out", venue = "bybit", type = "auto";
    const lab = () => { $("cAmtL").textContent = venue === "upbit" ? "금액 (₩)" : "금액 ($)"; $("cRateW").hidden = venue === "upbit"; };
    chips($("cKind"), [["출금", "out"], ["입금", "in"], ["거래소 이동", "move"]], [kind], false);
    $("cKind").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { kind = b.dataset.v; $("cTypeW").hidden = kind !== "out"; }));
    chips($("cVen"), [["바이비트", "bybit"], ["업비트", "upbit"]], [venue], false);
    $("cVen").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { venue = b.dataset.v; lab(); }));
    chips($("cType"), [["이익+원금 (자동)", "auto"], ["이익만", "profit"], ["원금만", "principal"]], [type], false);
    $("cType").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => (type = b.dataset.v)));
    lab();
    $("cSave").onclick = async () => {
      const amount = +$("cAmt").value;
      if (!(amount > 0)) { $("cErr").textContent = "금액을 넣어 주세요."; return; }
      const move = kind === "move"; if (move) kind = "out";
      await Store.put("cash", { id: Store.uid("c"), kind, move, venue, amount, cur: venue === "upbit" ? "KRW" : "USD", rate: +$("cRate").value || (st.fx ? st.fx.rate : 0), type: kind === "out" ? type : "", date: $("cDate").value || today(), memo: $("cMemo").value.trim() });
      await loadData(); closeSheet(); renderCash(); renderHome(); toast(move ? "거래소 이동을 기록했어요 (출금에서 빠져요)" : kind === "out" ? "출금을 기록했어요" : "입금을 기록했어요");
    };
  };

  // ---------- 팀 ----------
  const usdOf = (v, c) => (c === "USD" ? v : st.fx ? v / st.fx.rate : null);
  const pnlOf = (t) => realPnl(t);
  const closedSorted = () => st.trades.filter((t) => t.status === "closed").sort((a, b) => ((b.closeDate || b.date) + (b.time || "")).localeCompare((a.closeDate || a.date) + (a.time || "")));
  const daysAgo = (n) => { const d = new Date(Date.now() - n * 864e5); return new Date(d - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 10); };

  // ---------- 심리 코치 (경고만, 막지 않음) ----------
  const MIND = { cool: 30, streak: 2, perDay: 4 };
  // ---------- 팔콘 방식 도구 ----------
  const PH = ["PP", "PC", "CP", "CC"];
  const PH_TXT = "앞 글자 = 4시간 큰 구조, 뒤 글자 = 1시간 작은 구조 · P는 내 방향과 같음, C는 반대";
  const CONF = ["높음", "보통", "불확실"];
  const CHECK = ["중요 뉴스 일정 확인", "4시간 큰 방향 확인", "롱은 싼 구간 · 숏은 비싼 구간", "손절가 · 목표가 정함", "손익비 괜찮음 (1:1 이상)"];
  async function phaseGuess(coin, side) {
    try {
      const [b4, b1] = await Promise.all([Market.klines(coin, "4h", 500), Market.klines(coin, "1h", 500)]);
      const big = Ind.structure(b4, 8).trend, small = Ind.structure(b1, 8).trend, s = side === "short" ? -1 : 1;
      if (!big || !small) return null;
      return (big === s ? "P" : "C") + (small === s ? "P" : "C");
    } catch { return null; }
  }
  // 중요 일정 (CPI·금리 등): 앞뒤 1시간이면 경고
  const evList = () => (Store.pref.get("events", []) || []).filter((e) => e && e.d);
  const evTs = (e) => new Date(e.d + "T" + (e.t || "00:00") + ":00").getTime();
  const newsNear = (win = 60) => { const now = Date.now(); return evList().filter((e) => Math.abs(evTs(e) - now) <= win * 60e3); };
  const newsText = (e) => { const m = Math.round((evTs(e) - Date.now()) / 60e3); return `${e.name || "중요 일정"} ${m > 0 ? m + "분 뒤" : m < 0 ? -m + "분 전" : "지금"} 발표 · 앞뒤 1시간은 진입 주의`; };
  // 매매 시간: 정해 둔 시간 밖 진입은 틸트 점수에 더함
  const hoursCfg = () => Object.assign({ from: 6, to: 24 }, Store.pref.get("hours", {}));
  const inHours = (h) => { const c = hoursCfg(); return c.from <= c.to ? h >= c.from && h < c.to : h >= c.from || h < c.to; };
  const rulesText = () => String(Store.pref.get("rules", "") || "").trim();
  // 내 승률이면 연속 손실 몇 번까지가 보통인지 (N번 매매 중 가장 긴 연속 손실 ≈ log(N·승률) ÷ log(1 ÷ 패율))
  function streakNormal() {
    const from = daysAgo(89), es = entries(from).filter((e) => e.closed && e.pl != null && e.cd >= from);
    if (es.length < 10) return null;
    const d = es.filter((e) => !e.be).length, p = d ? es.filter((e) => e.win).length / d : 0, q = 1 - p, N = Math.max(es.length, 30);
    if (p <= 0) return null;
    return { p, N, n: es.length, max: q <= 0 ? 0 : Math.max(1, Math.round(Math.log(N * p) / Math.log(1 / q))) };
  }
  const tsOf = (d, tm) => (d ? new Date(d + "T" + (tm || "00:00").slice(0, 5) + ":00").getTime() : null);
  const entryTs = (t) => (t.date && t.time ? tsOf(t.date, t.time) : null);
  // 청산 시각: 바이비트 기록의 closeTime, 없으면 같은 날 기록의 시각(대략)
  const closeTs = (t) => (t.closeTime ? tsOf(t.closeDate || t.date, t.closeTime) : t.src === "bybit" && t.time && (!t.closeDate || t.closeDate === t.date) ? tsOf(t.date, t.time) : null);
  // 진입 단위로 묶기 (바이비트 분할 청산 여러 건 = 진입 1번)
  const entryKey = (t) => `${t.coin}|${t.side}|${t.date}|${t.time || t.id}`;
  function entries(from) {
    const m = new Map();
    for (const t of st.trades) {
      if (shadowed(t) || !t.date || (from && t.date < from && (t.closeDate || t.date) < from)) continue;
      const k = entryKey(t); if (!m.has(k)) m.set(k, { k, t, list: [] }); m.get(k).list.push(t);
    }
    for (const e of m.values()) {
      e.b = e.list.find((x) => (x.basis || []).length || x.tf || (x.mood || []).length) || e.t;
      e.closed = e.list.every((x) => x.status === "closed");
      let pl = 0, ok = e.closed; for (const x of e.list) { const p = realPnl(x); if (p == null) continue; const u = usdOf(p, curOf(x)); if (u == null) ok = false; else pl += u; }
      e.pl = ok ? pl : null;
      let base = 0; for (const x of e.list) { const u = usdOf((x.en || 0) * (x.qty || 0), curOf(x)); if (u) base += u; }
      e.be = e.closed && beBy(e.pl, base); e.win = e.pl > 0 && !e.be; e.loss = e.pl < 0 && !e.be;
      const cts = e.list.map(closeTs).filter(Boolean); e.cts = cts.length ? Math.max(...cts) : null;
      e.cd = e.list.map(pnlDay).sort().pop();
    }
    return [...m.values()];
  }
  const lossCloses = () => st.trades.filter((t) => t.status === "closed" && !shadowed(t) && isLoss(t)).map((t) => ({ t, ts: closeTs(t) })).filter((x) => x.ts);
  // 손절 직후(MIND.cool분 안) 들어간 진입
  function revenge(es) {
    const ls = lossCloses(), out = [];
    for (const e of es) {
      const a = entryTs(e.t); if (!a) continue;
      const l = ls.find((x) => !e.list.includes(x.t) && x.ts < a && a - x.ts <= MIND.cool * 60e3);
      if (l) out.push({ e, l, gap: Math.round((a - l.ts) / 60e3) });
    }
    return out;
  }
  function lossStreak() {
    const es = entries(daysAgo(60)).filter((e) => e.closed && e.pl != null).sort((a, b) => (b.cd + (b.cts || 0)).localeCompare(a.cd + (a.cts || 0)));
    let n = 0; for (const e of es) { if (e.be) continue; if (e.pl < 0) n++; else break; }
    return { n, last: es[0] && es[0].cd };
  }
  function mindChecks() {
    const out = [], now = Date.now();
    const last = lossCloses().sort((a, b) => b.ts - a.ts)[0];
    if (last && now >= last.ts && now - last.ts < MIND.cool * 60e3) out.push({ lv: "warn", text: `손절 ${Math.max(1, Math.round((now - last.ts) / 60e3))}분 전 · ${MIND.cool}분은 쉬어 가요 (복수 매매 주의)` });
    const s = lossStreak();
    const sn = s.n >= 2 ? streakNormal() : null;
    if (sn) out.push(s.n <= sn.max ? { lv: "info", text: `${s.n}연속 손실은 정상 범위 · 승률 ${Math.round(sn.p * 100)}%면 ${sn.N}번 중 ${sn.max}연속은 보통 나와요 (전략 문제 아님)` } : { lv: "warn", text: `${s.n}연속 손실 · 내 승률로 보통 나오는 ${sn.max}연속보다 많아요, 방법·컨디션 점검` });
    if (s.n >= MIND.streak) out.push(s.last === tradeDay() ? { lv: "warn", text: `${s.n}연속 손절 · 오늘은 여기까지가 좋아요` } : { lv: "info", text: `최근 ${s.n}연속 손절 · 다음 진입은 한 번 더 확인해요` });
    const tl = tiltScore();
    if (tl.v >= 60) out.unshift({ lv: "warn", text: `틸트 ${tl.v}점 · 감정이 많이 흔들려요, 오늘은 쉬어 가요` });
    const n = entries(today()).filter((e) => e.t.date === today()).length;
    if (n >= MIND.perDay) out.push({ lv: "warn", text: `오늘 진입 ${n}번 · 과매매 주의` });
    const noBasis = st.trades.filter((t) => t.status === "open" && !(t.basis && t.basis.length) && !t.why);
    if (noBasis.length) out.push({ lv: "warn", text: `근거 없이 들고 있는 포지션 ${noBasis.length}건`, go: "home" });
    if (!st.journal.some((j) => j.date === today() && isDiary(j))) out.push({ lv: "info", text: "오늘 일지를 아직 안 썼어요", go: "journal" });
    return out;
  }

  // 틸트 점수 (0~100): 선물 계좌를 망가뜨리는 감정 신호를 묶어서 셈
  const HOT_MOODS = ["복수심", "조급함", "욕심", "불안", "두려움"];
  function tiltScore() {
    const parts = [], now = Date.now(), add = (v, why) => { if (v > 0) parts.push({ v: Math.round(v), why }); };
    const s = lossStreak(); if (s.n >= 1 && s.last >= daysAgo(1)) add(Math.min(30, s.n * 10), `연속 손절 ${s.n}번`);
    const last = lossCloses().sort((a, b) => b.ts - a.ts)[0];
    if (last && now >= last.ts) { const m = (now - last.ts) / 60e3; if (m < MIND.cool) add(20, `손절한 지 ${Math.max(1, Math.round(m))}분`); else if (m < 120) add(10, `손절한 지 ${Math.round(m)}분`); }
    const td = entries(today()).filter((e) => e.t.date === today());
    if (td.length >= 3) add(Math.min(24, (td.length - 2) * 8), `오늘 진입 ${td.length}번`);
    { const hc = hoursCfg(); if (td.some((e) => e.t.time && !inHours(+e.t.time.slice(0, 2)))) add(10, `정한 시간(${hc.from}~${hc.to}시) 밖 매매`); }
    { const sn = s.n >= 2 ? streakNormal() : null; if (sn && s.n > sn.max) add(10, `보통(${sn.max}연속)보다 긴 연속 손실`); }
    // 손실 뒤 크기·레버리지를 키웠는지 (가장 최근 진입 vs 그 전 손실 진입)
    const rec = entries(daysAgo(2)).filter((e) => entryTs(e.t)).sort((a, b) => entryTs(b.t) - entryTs(a.t)), cur = rec[0];
    if (cur && now - entryTs(cur.t) < 24 * 36e5) {
      const pl = rec.slice(1).find((e) => e.closed && e.pl != null && e.pl < 0);
      if (pl) {
        const nv = (e) => e.list.reduce((a, x) => a + (x.en || 0) * (x.qty || 0), 0), r = nv(pl) ? nv(cur) / nv(pl) : 0;
        if (r >= 1.3) add(20, `손실 뒤 크기를 ${r.toFixed(1)}배로 키움`);
        if (pl.t.lev && cur.t.lev > pl.t.lev) add(10, `손실 뒤 레버리지 ${pl.t.lev}→${cur.t.lev}배`);
      }
    }
    const eq = futEq(), c = riskCfg(); if (eq) { const dl = -todayFutPnl() / eq * 100; if (dl > 0) add(Math.min(20, dl / c.day * 20), `오늘 손실 −${dl.toFixed(1)}%`); }
    const op = st.trades.filter((t) => t.status === "open"), fs = op.map((t) => t.feel || {});
    if (fs.some((f) => f.chase === "강함")) add(15, "되찾고 싶은 마음 강함"); else if (fs.some((f) => f.chase === "조금")) add(7, "되찾고 싶은 마음 조금");
    if (fs.some((f) => f.sleep === "부족")) add(5, "잠 부족");
    if (fs.some((f) => +f.lv >= 4)) add(5, "감정이 셈");
    const hm = [...new Set(op.flatMap((t) => t.mood || []).filter((m) => HOT_MOODS.includes(m)))];
    if (hm.length) add(10, `진입 심리: ${hm.join(", ")}`);
    const v = Math.min(100, parts.reduce((a, p) => a + p.v, 0));
    return { v, parts: parts.sort((a, b) => b.v - a.v), lv: v >= 60 ? "hot" : v >= 30 ? "warm" : "calm" };
  }
  const CALM = ["차트를 끄고 5분 걷기", "물 한 잔 마시고 숨을 천천히 10번 쉬기", "방금 손절한 이유를 한 줄로 적기", "다음 진입 조건을 미리 적어 두고 그때까지 기다리기", "오늘 손실 한도까지 남은 금액 확인하기", "상담사에게 지금 마음 털어놓기"];

  // ---------- 리스크 매니저 (거부권) ----------
  const RISK_DEF = { per: 3, day: 8, lev: 20 };
  const riskCfg = () => Object.assign({}, RISK_DEF, Store.pref.get("risk", {}));
  const futEq = () => { const a = bybitEquity(); if (a && a.v) return a.v; const m = +mget("asBybit"); return m > 0 ? m : null; };
  const isFut = (t) => t.venue !== "upbit" && t.side !== "buy";
  function todayFutPnl() {
    let v = 0; const td = tradeDay();
    for (const t of st.trades) if (t.status === "closed" && isFut(t) && !shadowed(t) && pnlDay(t) === td) { const p = realPnl(t); if (p != null) v += p; }
    return v;
  }
  const liqEst = (side, en, lev) => (lev > 0 && en ? (side === "long" ? en * (1 - 1 / lev + 0.005) : en * (1 + 1 / lev - 0.005)) : null);
  function judge({ side, en, sl, qty, lev, liq, open }) {
    const c = riskCfg(), eq = futEq(), no = [];
    let riskPct = null, locked = false;
    if (!sl) no.push("손절가가 없어요");
    else if ((side === "long" && sl >= en) || (side === "short" && sl <= en)) { if (open) { locked = true; riskPct = 0; } else no.push("손절가가 진입가 반대쪽이에요"); }
    if (lev > c.lev) no.push(`레버리지 ${lev}배 · 기준 ${c.lev}배 넘음`);
    if (sl && qty && eq && !locked) { riskPct = Math.abs(en - sl) * qty / eq * 100; if (riskPct > c.per + 1e-9) no.push(`손절 시 계좌 −${riskPct.toFixed(1)}% · 기준 ${c.per}% 넘음`); }
    const lq = liq || liqEst(side, en, lev);
    if (sl && lq && ((side === "long" && sl <= lq) || (side === "short" && sl >= lq))) no.push("청산가가 손절가보다 먼저 와요");
    const dl = eq ? -todayFutPnl() / eq * 100 : null;
    if (!open && dl != null && dl >= c.day) no.push(`오늘 손실 −${dl.toFixed(1)}% · 하루 한도 ${c.day}% 도달`);
    return { ok: !no.length, no, riskPct, liq: lq, locked };
  }
  function riskChecks() {
    const out = [], c = riskCfg(), eq = futEq();
    for (const t of st.trades.filter((t) => t.status === "open" && isFut(t))) {
      const j = judge({ side: t.side, en: t.en, sl: t.sl, qty: t.qty, lev: t.lev, liq: t.liq, open: true });
      if (!j.ok) out.push({ lv: "warn", text: `${t.coin} ${sideName[t.side]} 거부 · ${j.no[0]}` });
    }
    if (eq) { const dl = -todayFutPnl() / eq * 100; if (dl >= c.day) out.push({ lv: "warn", text: `오늘 손실 −${dl.toFixed(1)}% · 하루 한도 도달, 오늘은 진입 거부` }); }
    for (const e of newsNear(60)) out.push({ lv: "warn", text: newsText(e) });
    return out;
  }
  function weekStats(n = 7) {
    const from = daysAgo(n - 1), cl = st.trades.filter((t) => t.status === "closed" && pnlDay(t) >= from);
    let pl = 0, wins = 0, loss = 0, be = 0, ok = true;
    for (const t of cl) { const p = pnlOf(t); if (p == null) continue; if (isBE(t)) be++; else if (p > 0) wins++; else if (p < 0) loss++; const u = usdOf(p, curOf(t)); if (u == null) ok = false; else pl += u; }
    const opened = st.trades.filter((t) => t.date >= from);
    const withBasis = opened.filter((t) => (t.basis && t.basis.length) || t.why).length;
    const moods = {}; for (const t of opened) for (const m of t.mood || []) moods[m] = (moods[m] || 0) + 1;
    for (const j of st.journal.filter((j) => j.date >= from)) for (const m of j.mood || []) moods[m] = (moods[m] || 0) + 1;
    const top = Object.entries(moods).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([m, c]) => `${m} ${c}`);
    return { n: cl.length, wins, loss, be, pl: ok ? pl : null, opened: opened.length, withBasis, top };
  }
  // 차트분석팀: 근거 칩별 성과
  function basisStats() {
    const m = {};
    for (const t of st.trades.filter((t) => t.status === "closed")) {
      const p = pnlOf(t); if (p == null) continue; const u = usdOf(p, curOf(t)); if (u == null) continue;
      for (const b of t.basis || []) { const o = (m[b] = m[b] || { n: 0, w: 0, d: 0, pl: 0 }); o.n++; if (isWin(t)) o.w++; if (!isBE(t)) o.d++; o.pl += u; }
    }
    return Object.entries(m).map(([b, o]) => ({ b, ...o, rate: o.d ? o.w / o.d : 0 })).sort((a, b) => b.n - a.n || b.rate - a.rate);
  }
  // 트렌드팀: 시장 온도
  let lsr = {}, lsrAt = 0;
  async function loadLsr() {
    if (Date.now() - lsrAt < 5 * 60e3) return;
    lsrAt = Date.now();
    for (const c of Market.COINS) { const r = await Market.longShort(c); if (r) lsr[c] = r; }
  }
  const frS = (v) => (v == null ? "—" : (v * 100 >= 0 ? "+" : "") + (v * 100).toFixed(4) + "%");
  const bigUsd = (v) => (v >= 1e9 ? "$" + (v / 1e9).toFixed(2) + "B" : v >= 1e6 ? "$" + (v / 1e6).toFixed(0) + "M" : usd(v, 0));
  // 펀딩비 3곳 비교 (바이낸스·바이비트·비트겟). 3곳이 모두 같은 방향으로 과열되면 알람 (2026-12-01 사용자 요청)
  // 기준 (8시간마다 정산, 평소 +0.01%): +0.03% 이상 = 롱 과열, −0.01% 이하 = 숏 과열 (2026-12-01 사용자 선택, 최근 3달 ETH 숏 과열 2번 정도)
  const FR = { hot: 0.0003, cold: -0.0001 };
  const FR_EX = [["bn", "바이낸스"], ["by", "바이비트"], ["bg", "비트겟"]];
  st.fr3 = {};
  async function loadFr3() {
    const get = async (u, f) => { try { const v = f(await (await fetch(u)).json()); if (Number.isFinite(v)) return v; } catch {} return null; };
    await Promise.all(Market.COINS.map(async (c) => {
      const o = (st.fr3[c] = st.fr3[c] || {});
      const [bn, bg] = await Promise.all([
        get(`https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${c}USDT`, (j) => +j.lastFundingRate),
        get(`https://api.bitget.com/api/v2/mix/market/current-fund-rate?symbol=${c}USDT&productType=usdt-futures`, (j) => +j.data[0].fundingRate),
      ]);
      if (bn != null) o.bn = bn;
      if (bg != null) o.bg = bg;
    }));
    frAlarm();
  }
  const fr3Of = (c) => { const o = st.fr3[c] || {}, by = st.tick[c] && st.tick[c].fr; return { bn: o.bn, by, bg: o.bg }; };
  // 3곳 값이 다 있고, 3곳 모두 같은 쪽 기준을 넘었을 때만
  function frState(c) {
    const f = fr3Of(c), vs = [f.bn, f.by, f.bg];
    if (vs.some((v) => v == null)) return null;
    if (vs.every((v) => v >= FR.hot)) return "hot";
    if (vs.every((v) => v <= FR.cold)) return "cold";
    return null;
  }
  const frList = (c) => { const f = fr3Of(c); return FR_EX.map(([k, n]) => `${n} ${frS(f[k])}`).join(", "); };
  // 고래 vs 개미: OKX 상위 5% 트레이더(미결제 포지션 규모 기준)의 포지션 롱 비중 vs OKX 전체 계좌 롱 비중 (4시간 단위 30일)
  // OKX는 브라우저에서 바로 못 받아서 GitHub가 10분마다 받아 둔 파일(data 브랜치 okx.json)을 읽음. 없으면 바이낸스 상위 20%로 대신. 2026-12-01 사용자 요청
  const OKX_URL = "https://raw.githubusercontent.com/luckybaby8837-dev/trading-agent/data/okx.json";
  st.whale = {}; st.whaleSrc = "";
  let whaleAt = 0;
  // 그래프에 겹쳐 그릴 가격 (4시간봉 시가 = 그 시각 가격, 마지막은 현재가) 2026-12-21 사용자 요청
  st.whPx = {};
  let whPxAt = 0, whPxOn = Store.pref.get("whPx", true);
  async function loadWhalePx() {
    if (Date.now() - whPxAt < 4 * 60e3) return;
    whPxAt = Date.now();
    await Promise.all(Market.COINS.map(async (c) => {
      try {
        const b = await Market.klines(c, "4h", 200);
        if (b.length) st.whPx[c] = { pts: b.map((x) => ({ t: x.t, v: x.o })), now: b[b.length - 1].c };
      } catch { whPxAt = 0; }
    }));
  }
  const loadWhale = () => Promise.all([loadWhaleRatio(), loadWhalePx()]);
  async function loadWhaleRatio() {
    if (Date.now() - whaleAt < 4 * 60e3) return;
    whaleAt = Date.now();
    try {
      const r = await fetch(OKX_URL + "?t=" + Math.floor(Date.now() / 300e3));
      if (r.ok) {
        const j = await r.json();
        if (Market.COINS.every((c) => j[c] && j[c].top && j[c].top.length && j[c].all && j[c].all.length)) {
          for (const c of Market.COINS) st.whale[c] = { w: j[c].top, a: j[c].all };
          st.whaleSrc = "okx"; return;
        }
      }
    } catch {}
    const g = async (k, c) => (await (await fetch(`https://fapi.binance.com/futures/data/${k}?symbol=${c}USDT&period=4h&limit=180`)).json()).map((x) => ({ t: +x.timestamp, v: +x.longAccount * 100 }));
    await Promise.all(Market.COINS.map(async (c) => {
      try {
        const [w, a] = await Promise.all([g("topLongShortPositionRatio", c), g("globalLongShortAccountRatio", c)]);
        if (w.length && a.length) { st.whale[c] = { w, a }; st.whaleSrc = "binance"; }
      } catch { whaleAt = 0; }
    }));
  }
  const whaleWho = () => (st.whaleSrc === "binance" ? "바이낸스 상위 20%" : "OKX 상위 5%");
  // 자료가 딱 30일치라 30일 전이 몇 시간 모자라면 첫 값을 씀 (8시간까지)
  const agoV = (arr, h) => { const t = arr[arr.length - 1].t - h * 3600e3; let b = null; for (const x of arr) if (x.t <= t) b = x; if (!b && arr[0].t - t <= 8 * 3600e3) b = arr[0]; return b ? b.v : null; };
  // 롱 비중 변화 표에 볼 기간을 여러 개 골라 봄 (고른 것 기억) 2027-01-02 사용자 요청
  const WH_CH = [[12, "12시간"], [24, "24시간"], [72, "3일"], [168, "7일"], [336, "14일"], [720, "30일"]];
  let whCh = Store.pref.get("whCh", [24, 168]);
  if (!Array.isArray(whCh) || !WH_CH.some(([h]) => whCh.includes(h))) whCh = [24, 168];
  function whChTable(c) {
    const d = st.whale[c], now = (a) => a[a.length - 1].v;
    const cell = (a, h) => { const o = agoV(a, h); return `<td>${o == null ? "—" : `${ppS(now(a) - o)}<small class="mut">${o.toFixed(1)}%에서</small>`}</td>`; };
    return `<table class="dst whCh"><tr><th>롱 비중 변화</th><th>고래</th><th>전체</th></tr>${WH_CH.filter(([h]) => whCh.includes(h)).map(([h, n]) => `<tr><td>${n} 전보다</td>${cell(d.w, h)}${cell(d.a, h)}</tr>`).join("")}</table>`;
  }
  function whaleSum(c) {
    const d = st.whale[c]; if (!d) return null;
    const w = d.w[d.w.length - 1].v, a = d.a[d.a.length - 1].v, df = (now, old) => (old == null ? null : now - old);
    return { w, a, dw1: df(w, agoV(d.w, 24)), da1: df(a, agoV(d.a, 24)), dw7: df(w, agoV(d.w, 168)), da7: df(a, agoV(d.a, 168)), at: d.w[d.w.length - 1].t };
  }
  const hmS = (t) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  // 마지막 값의 시각: 오늘이면 시:분, 아니면 날짜까지. 1시간 넘게 지났으면 늦었다고 표시
  const whAtS = (t) => `${new Date(t).toDateString() === new Date().toDateString() ? "" : md(t) + " "}${hmS(t)} 기준${Date.now() - t > 3600e3 ? " (늦음)" : ""}`;
  const ppS = (v) => (v == null ? "—" : (v >= 0 ? "+" : "") + v.toFixed(1) + "%p");
  // 고래 그래프: 두 선을 한 칸에, 높이를 예전의 2배로 하고 눈금을 촘촘하게 (2026-12-03 사용자 요청)
  // 50%보다 위(롱이 많음)는 옅은 초록, 아래(숏이 많음)는 옅은 빨강 바탕. 누르면 그 시점 값
  const md = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
  // 확대·축소 (2026-12-30 사용자 요청): 보이는 구간 = 전체 30일 중 a~b (0~1). 두 손가락 벌리기·좁히기, PC는 휠, 끌면 옆으로
  let whZ = { a: 0, b: 1 };
  const WH_MIN = 2 / 30; // 가장 크게 확대하면 2일
  function whZoomSet(a, b) {
    let s = Math.min(1, Math.max(WH_MIN, b - a)); a = Math.max(0, Math.min(1 - s, a));
    whZ = { a, b: a + s };
  }
  function drawWhale(el) {
    const c = el.dataset.c, D = st.whale[c]; if (!D) return;
    const W = Math.max(260, el.clientWidth || 320), H = 300, L = 36, R = 48, T = 10, B = 20, pw = W - L - R, ph = H - T - B;
    const T0 = Math.min(D.w[0].t, D.a[0].t), T1 = Math.max(D.w[D.w.length - 1].t, D.a[D.a.length - 1].t);
    const t0 = T0 + whZ.a * (T1 - T0), t1 = T0 + whZ.b * (T1 - T0), zoomed = whZ.b - whZ.a < 0.999;
    // 보이는 구간 + 양 끝 바깥 점 하나씩 (선이 칸 끝까지 이어지게)
    const cut = (arr) => { const i0 = Math.max(0, arr.findIndex((p) => p.t >= t0) - 1); let i1 = arr.findIndex((p) => p.t > t1); i1 = i1 < 0 ? arr.length - 1 : i1; return arr.slice(i0, i1 + 1); };
    const d = { w: cut(D.w), a: cut(D.a) };
    const inV = (p) => p.t >= t0 && p.t <= t1;
    const vals = [...d.w, ...d.a].filter(inV).map((x) => x.v);
    if (!vals.length) vals.push(...[...d.w, ...d.a].map((x) => x.v));
    const mn = Math.min(...vals), mx = Math.max(...vals), span = Math.max(mx - mn, zoomed ? 2 : 4);
    const step = [0.5, 1, 2, 5, 10].find((s) => span / s <= 9) || 10, pad = span * 0.06;
    const lo = Math.max(0, Math.floor((mn - pad) / step) * step), hi = Math.min(100, Math.ceil((mx + pad) / step) * step);
    const X = (t) => L + (t - t0) / (t1 - t0 || 1) * pw, Y = (v) => T + (hi - v) / (hi - lo) * ph;
    const path = (arr) => arr.map((p, k) => `${k ? "L" : "M"}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join("");
    const y50 = Math.max(T, Math.min(T + ph, Y(50)));
    let g = `<rect x="${L}" y="${T}" width="${pw}" height="${y50 - T}" class="bgUp"/><rect x="${L}" y="${y50}" width="${pw}" height="${T + ph - y50}" class="bgDn"/>`;
    for (let v = lo; v <= hi + 1e-9; v = +(v + step).toFixed(2)) if (v !== 50) g += `<line x1="${L}" x2="${L + pw}" y1="${Y(v)}" y2="${Y(v)}" class="g"/><text x="${L - 6}" y="${Y(v) + 3.5}" class="ya">${+v.toFixed(1)}%</text>`;
    if (lo < 50 && hi > 50) g += `<line x1="${L}" x2="${L + pw}" y1="${Y(50)}" y2="${Y(50)}" class="g50"/><text x="${L - 6}" y="${Y(50) + 3.5}" class="ya y50">50%</text>`;
    const xl = (t, k) => k === 2 && whZ.b > 0.999 ? "지금" : t1 - t0 < 4 * 864e5 ? `${md(t)} ${String(new Date(t).getHours()).padStart(2, "0")}시` : md(t);
    const xs = [t0, t0 + (t1 - t0) / 2, t1].map((t, k) => `<text x="${X(t)}" y="${H - 5}" class="xa" text-anchor="${k === 0 ? "start" : k === 2 ? "end" : "middle"}">${xl(t, k)}</text>`).join("");
    const lastIn = (arr) => arr.filter(inV).pop() || arr[arr.length - 1];
    const lw = lastIn(d.w), la = lastIn(d.a);
    // 가격 선: 눈금은 따로 (30일 최저~최고를 칸 높이에 맞춤)
    const px = whPxOn && st.whPx[c] ? st.whPx[c].pts.filter((p) => p.t >= t0 && p.t < t1).concat(whZ.b > 0.999 ? { t: t1, v: st.whPx[c].now } : []) : [];
    const hasPx = px.length > 1, pv = px.map((p) => p.v), pMn = Math.min(...pv), pMx = Math.max(...pv);
    const YP = (v) => T + 16 + (pMx - v) / (pMx - pMn || 1) * (ph - 32);
    const pF = (v) => Math.round(v).toLocaleString("en-US");
    let price = "";
    if (hasPx) {
      const ext = (v, dy) => { const p = px.find((q) => q.v === v), x = X(p.t); return `<text x="${Math.max(L + 24, Math.min(L + pw - 24, x))}" y="${YP(v) + dy}" class="pT" text-anchor="middle">${pF(v)}</text>`; };
      price = `<path d="${px.map((p, k) => `${k ? "L" : "M"}${X(p.t).toFixed(1)},${YP(p.v).toFixed(1)}`).join("")}" class="lP"/>${ext(pMx, -5)}${ext(pMn, 13)}`;
    }
    // 오른쪽 끝 값 이름표: 서로 14px 이상 떨어지게
    const lbs = [{ k: "w", y: Y(lw.v) }, { k: "a", y: Y(la.v) }].concat(hasPx ? { k: "p", y: YP(px[px.length - 1].v) } : []).sort((p, q) => p.y - q.y);
    for (let n = 0; n < 20; n++) for (let k = 1; k < lbs.length; k++) { const o = 14 - (lbs[k].y - lbs[k - 1].y); if (o > 0.1) { lbs[k].y += o / 2; lbs[k - 1].y -= o / 2; } }
    const ly = Object.fromEntries(lbs.map((b) => [b.k, b.y])), yw = ly.w, ya = ly.a;
    const end = `<circle cx="${X(lw.t)}" cy="${Y(lw.v)}" r="3.5" class="dW"/><circle cx="${X(la.t)}" cy="${Y(la.v)}" r="3.5" class="dA"/>
      <text x="${L + pw + 6}" y="${yw + 4}" class="eW">${lw.v.toFixed(1)}%</text><text x="${L + pw + 6}" y="${ya + 4}" class="eA">${la.v.toFixed(1)}%</text>` + (hasPx ? `<text x="${L + pw + 6}" y="${ly.p + 4}" class="eP">${pF(px[px.length - 1].v)}</text>` : "");
    const cid = "whClip" + c;
    el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><clipPath id="${cid}"><rect x="${L}" y="0" width="${pw}" height="${H}"/></clipPath></defs>${g}${xs}<g clip-path="url(#${cid})">${price}<path d="${path(d.a)}" class="lA"/><path d="${path(d.w)}" class="lW"/></g>${end}
      <g class="hv" style="display:none"><line y1="${T}" y2="${T + ph}" class="hl"/><circle r="4" class="dW"/><circle r="4" class="dA"/></g></svg><div class="whTip" hidden></div>`;
    const svg = el.querySelector("svg"), hv = svg.querySelector(".hv"), tip = el.querySelector(".whTip");
    const near = (arr, t) => arr.reduce((b, p) => (Math.abs(p.t - t) < Math.abs(b.t - t) ? p : b), arr[0]);
    const show = (ev) => {
      const r = svg.getBoundingClientRect(), x = Math.max(L, Math.min(L + pw, ev.clientX - r.left)), t = t0 + (x - L) / pw * (t1 - t0);
      const pw_ = near(d.w.filter(inV).length ? d.w.filter(inV) : d.w, t), pa = near(d.a, pw_.t), xx = X(pw_.t);
      hv.style.display = ""; hv.querySelector("line").setAttribute("x1", xx); hv.querySelector("line").setAttribute("x2", xx);
      const [c1, c2] = hv.querySelectorAll("circle"); c1.setAttribute("cx", xx); c1.setAttribute("cy", Y(pw_.v)); c2.setAttribute("cx", X(pa.t)); c2.setAttribute("cy", Y(pa.v));
      const dt = new Date(pw_.t);
      tip.hidden = false;
      tip.innerHTML = `<b>${md(pw_.t)} ${dt.getMinutes() ? hmS(pw_.t) : String(dt.getHours()).padStart(2, "0") + "시"}</b><span><i class="kW"></i>고래 ${pw_.v.toFixed(1)}%</span><span><i class="kA"></i>전체 ${pa.v.toFixed(1)}%</span>` + (hasPx ? `<span><i class="kP"></i>${c} ${pF(near(px, pw_.t).v)}</span>` : "");
      tip.style.left = Math.min(W - tip.offsetWidth - 2, Math.max(2, xx - tip.offsetWidth / 2)) + "px";
      tip.style.top = (ev.clientY - r.top < H / 2 ? H - B - tip.offsetHeight - 4 : 0) + "px";
    };
    const hide = () => { hv.style.display = "none"; tip.hidden = true; };
    el._wh = { show, hide, L, pw };
    whZoomUi(el);
    if (el._whOn) return;
    el._whOn = true;
    // 손가락 2개: 벌리면 확대, 좁히면 축소, 같이 움직이면 옆으로. 손가락 1개: 그 시점 값. 마우스: 휠 = 확대, 끌기 = 옆으로
    const P = new Map(); let pin = null, drag = null, raf = 0;
    const redraw = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; drawWhale(el); }); };
    const fx = (cx) => { const r = el.getBoundingClientRect(), g = el._wh; return Math.max(0, Math.min(1, (cx - r.left - g.L) / g.pw)); };
    const two = () => { const [p, q] = [...P.values()]; return { d: Math.max(20, Math.hypot(p.x - q.x, p.y - q.y)), cx: (p.x + q.x) / 2 }; };
    const pinchTo = (m) => {
      const s = Math.min(1, Math.max(WH_MIN, pin.s * pin.d / m.d)), a = pin.a + pin.f * pin.s - fx(m.cx) * s;
      whZoomSet(a, a + s); redraw();
    };
    // 폰: 두 손가락은 터치로 직접 받음 (브라우저가 화면 확대·스크롤로 가져가지 않게)
    const tp = (e) => { const [p, q] = e.touches; return { d: Math.max(20, Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY)), cx: (p.clientX + q.clientX) / 2 }; };
    el.addEventListener("touchstart", (e) => { if (e.touches.length === 2) { e.preventDefault(); const m = tp(e); pin = { d: m.d, f: fx(m.cx), a: whZ.a, s: whZ.b - whZ.a, t: 1 }; el._wh.hide(); } }, { passive: false });
    el.addEventListener("touchmove", (e) => { if (e.touches.length === 2 && pin) { e.preventDefault(); pinchTo(tp(e)); } }, { passive: false });
    el.addEventListener("touchend", (e) => { if (e.touches.length < 2 && pin && pin.t) { pin = null; setTimeout(() => el._wh.hide(), 50); } });
    el.addEventListener("pointerdown", (e) => {
      P.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pin && pin.t) return;
      if (P.size === 2) { const m = two(); pin = { d: m.d, f: fx(m.cx), a: whZ.a, s: whZ.b - whZ.a }; el._wh.hide(); }
      else if (e.pointerType === "mouse") { drag = { x: e.clientX, a: whZ.a, moved: false }; el._wh.show(e); }
      else el._wh.show(e);
    });
    el.addEventListener("pointermove", (e) => {
      if (P.has(e.pointerId)) P.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pin) { if (!pin.t && P.size === 2) pinchTo(two()); return; }
      if (drag && e.buttons) {
        const dx = (e.clientX - drag.x) / el._wh.pw, s = whZ.b - whZ.a;
        if (Math.abs(e.clientX - drag.x) > 4) drag.moved = true;
        if (drag.moved && s < 0.999) { whZoomSet(drag.a - dx * s, drag.a - dx * s + s); redraw(); return; }
      }
      if (e.pointerType === "mouse" || e.buttons) el._wh.show(e);
    });
    const up = (e) => { P.delete(e.pointerId); if (P.size < 2 && pin && !pin.t) pin = null; if (e.pointerType === "mouse") drag = null; else if (!P.size) setTimeout(() => el._wh.hide(), 1500); };
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") { drag = null; el._wh.hide(); } });
    el.addEventListener("wheel", (e) => {
      e.preventDefault();
      const f = fx(e.clientX), s0 = whZ.b - whZ.a, s = s0 * (e.deltaY > 0 ? 1.25 : 0.8), anchor = whZ.a + f * s0;
      whZoomSet(anchor - f * Math.min(1, Math.max(WH_MIN, s)), anchor - f * Math.min(1, Math.max(WH_MIN, s)) + s); redraw();
    }, { passive: false });
  }
  // 기간 버튼 (2일·7일·14일·30일) — 오른쪽 끝(지금)에 맞춤
  function whZoomUi(el) {
    const box = el.parentNode && el.parentNode.querySelector(".whZ"); if (!box) return;
    const s = whZ.b - whZ.a, days = Math.round(s * 30 * 10) / 10;
    box.querySelectorAll("button[data-d]").forEach((b) => b.classList.toggle("on", whZ.b > 0.999 && Math.abs(+b.dataset.d - days) < 0.05));
    box.querySelector("span").textContent = s > 0.999 ? "30일 전체" : `${days < 3 ? days.toFixed(1) : Math.round(days)}일 보는 중${whZ.b > 0.999 ? "" : " · 지난 구간"}`;
    if (box._on) return; box._on = true;
    box.querySelectorAll("button[data-d]").forEach((b) => b.onclick = () => { const s2 = +b.dataset.d / 30; whZoomSet(1 - s2, 1); drawWhale(el); });
  }
  let whRz = 0;
  addEventListener("resize", () => { clearTimeout(whRz); whRz = setTimeout(() => { if ($("vMarket").classList.contains("on")) document.querySelectorAll(".whC").forEach(drawWhale); }, 200); });
  function whaleNote(s) {
    const gap = s.w - s.a;
    const base = `고래 롱 비중이 전체보다 ${Math.abs(gap).toFixed(1)}%p ${gap >= 0 ? "높아요" : "낮아요"}`;
    if (s.dw7 != null && s.da7 != null && Math.abs(s.dw7) >= 1 && Math.abs(s.da7) >= 1 && Math.sign(s.dw7) !== Math.sign(s.da7))
      return `${base} · 7일 동안 고래는 롱 ${s.dw7 > 0 ? "늘리고" : "줄이고"}, 전체는 롱 ${s.da7 > 0 ? "늘리는" : "줄이는"} 중 (서로 반대)`;
    return base;
  }
  // BTC·ETH 는 버튼으로 바꿔 보기 (스크롤 줄이기, 마지막에 본 코인 기억) 2026-12-03 사용자 요청
  let whCoin = Store.pref.get("whCoin", "BTC");
  function renderWhale() {
    const box = $("whBody"); if (!box) return;
    if (!Market.COINS.includes(whCoin)) whCoin = Market.COINS[0];
    const okx = st.whaleSrc !== "binance", cur = whaleSum(whCoin);
    $("whSrc").textContent = okx ? "OKX 롱 비중" + (cur ? " · " + whAtS(cur.at) : "") : "바이낸스 선물 · 롱 비중 (OKX 자료를 못 받아 대신)";
    $("whNote").textContent = okx
      ? "고래 = OKX에서 미결제 포지션 규모 상위 5% 트레이더의 포지션 기준, 전체 = OKX 모든 계좌 수 기준 (개미가 대부분). 그래프는 4시간 단위 최근 30일이고, 맨 끝 값은 약 10분마다 갱신돼요. 두 손가락으로 벌리면 확대, 좁히면 축소, 확대한 채로 두 손가락을 옆으로 밀면 지난 구간을 봐요 (PC는 마우스 휠과 끌기)."
      : "고래 = 바이낸스 증거금 상위 20% 계좌의 포지션 기준, 전체 = 모든 계좌 수 기준 (개미가 대부분). 그래프는 4시간 단위 최근 30일이에요.";
    box.innerHTML = `<div class="seg" id="whSeg" style="margin-bottom:8px"></div>` + [whCoin].map((c) => {
      const s = whaleSum(c);
      if (!s) return `<div class="wh"><b>${c}</b> <span class="mut sm">불러오는 중…</span></div>`;
      return `<div class="wh"><div class="whTop"><b>${c}</b><span><i class="kW"></i>고래(${okx ? "상위 5%" : "상위 20%"}) 롱 <b>${s.w.toFixed(1)}%</b></span><span><i class="kA"></i>전체 롱 <b>${s.a.toFixed(1)}%</b></span></div>
        <label class="whPx"><input type="checkbox" id="whPxT"${whPxOn ? " checked" : ""}><i class="kP"></i>${c} 가격 겹쳐 보기</label>
        <div class="whC" data-c="${c}"></div>
        <div class="whZ"><button data-d="2">2일</button><button data-d="7">7일</button><button data-d="14">14일</button><button data-d="30">30일</button><span></span></div>
        <div class="whD"><small class="mut">롱 비중 변화 기간 (여러 개 고를 수 있어요)</small>${WH_CH.map(([h, n]) => `<button data-h="${h}" aria-pressed="${whCh.includes(h)}" class="${whCh.includes(h) ? "on" : ""}">${n}</button>`).join("")}</div>
        <div class="whChB">${whChTable(c)}</div>
        <p class="mut sm whN">${whaleNote(s)}</p></div>`;
    }).join("");
    seg($("whSeg"), Market.COINS.map((c) => [c, c]), whCoin, (v) => { whCoin = v; Store.pref.set("whCoin", v); renderWhale(); });
    box.querySelectorAll(".whD button").forEach((b) => b.onclick = () => {
      const h = +b.dataset.h, on = whCh.includes(h);
      if (on && whCh.length === 1) return; // 하나는 남겨 둠
      whCh = on ? whCh.filter((x) => x !== h) : [...whCh, h]; Store.pref.set("whCh", whCh);
      b.classList.toggle("on", !on); b.setAttribute("aria-pressed", String(!on));
      box.querySelector(".whChB").innerHTML = whChTable(whCoin);
    });
    if ($("whPxT")) $("whPxT").onchange = (e) => { whPxOn = e.target.checked; Store.pref.set("whPx", whPxOn); box.querySelectorAll(".whC").forEach(drawWhale); };
    box.querySelectorAll(".whC").forEach(drawWhale);
  }
  const whaleText = (c) => { const s = whaleSum(c); return s ? `고래 vs 개미(${st.whaleSrc === "binance" ? "바이낸스" : "OKX"} 선물 롱 비중): 고래(${whaleWho()} 포지션) ${s.w.toFixed(1)}% (24시간 ${ppS(s.dw1)}, 7일 ${ppS(s.dw7)}) · 전체 계좌 ${s.a.toFixed(1)}% (24시간 ${ppS(s.da1)}, 7일 ${ppS(s.da7)})` : "고래 vs 개미: 못 불러옴"; };
  // 펀딩비 막대 (공포지수처럼): −0.03% ~ +0.05% 범위, 과열 기준선과 기본값(+0.01%) 표시, 3곳 값을 점으로
  const FRG = { lo: -0.0003, hi: 0.0005 }, FR_COL = { bn: "#f0b90b", by: "#4f8cff", bg: "#1fc7d4" };
  const frPos = (v) => Math.max(0, Math.min(100, (v - FRG.lo) / (FRG.hi - FRG.lo) * 100));
  function frGauge(c) {
    const f = fr3Of(c), s = frState(c);
    const seen = [], marks = FR_EX.filter(([k]) => f[k] != null).map(([k, n]) => { const x = frPos(f[k]), up = seen.filter((y) => Math.abs(y - x) < 2).length; seen.push(x); return `<i class="frDot" style="left:${x.toFixed(1)}%;top:calc(50% - ${up * 9}px);background:${FR_COL[k]}" title="${n} ${frS(f[k])}"></i>`; }).join("");
    const tick = (v, t) => `<span class="frTk" style="left:${frPos(v)}%"><em>${t}</em></span>`;
    return `<div class="frG${s ? " " + s : ""}"><div class="frGTop"><b>${c}</b>${s ? `<small class="${s === "hot" ? "up" : "dn"}">3곳 모두 ${s === "hot" ? "롱 과열" : "숏 과열"}</small>` : ""}</div>
      <div class="frBar" style="--c1:${frPos(FR.cold)}%;--c2:${frPos(FR.hot)}%">${tick(FR.cold, frS(FR.cold).replace("0000%", "%").replace("00%", "%"))}${tick(0.0001, "기본")}${tick(FR.hot, "+0.03%")}${marks}</div>
      <div class="frLg">${FR_EX.map(([k, n]) => `<span><i style="background:${FR_COL[k]}"></i>${n} <b class="${f[k] == null ? "" : f[k] >= FR.hot ? "up" : f[k] <= FR.cold ? "dn" : ""}">${frS(f[k])}</b></span>`).join("")}</div></div>`;
  }
  // 금액을 억·만 단위로 (1억 달러 = $100M)
  const eok = (v) => { const a = Math.abs(v); return a >= 1e8 ? (a / 1e8).toFixed(a >= 1e9 ? 0 : 1).replace(/\.0$/, "") + "억" : a >= 1e4 ? Math.round(a / 1e4).toLocaleString() + "만" : Math.round(a).toLocaleString(); };
  const eokS = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + eok(v);
  // 막대 그래프 (실제 픽셀 크기). items: [{a: 위 막대, b: 아래 막대, off: 흐리게, tip: 누르면 보일 글}]
  function drawBars(el, items, o) {
    const W = Math.max(260, el.clientWidth || 320), H = o.H || 110, L = 50, R = 6, T = 8, B = 18, pw = W - L - R, ph = H - T - B;
    const mx = Math.max(1, ...items.map((x) => Math.max(x.a, x.b)));
    // o.sqrt: 큰 막대 하나 때문에 나머지가 납작해지지 않게 제곱근 높이 (청산 그래프, 2026-12-06 사용자 요청)
    const zero = T + ph / 2, f = o.sqrt ? Math.sqrt : (v) => v, sc = ph / 2 / f(mx), hgt = (v) => f(v) * sc, bw = pw / items.length, gap = Math.min(3, bw * 0.25);
    // 위·아래 숫자는 각 쪽의 실제 최대값을 그 막대 높이에 적음 (위아래가 같은 눈금이라 예전엔 아래에도 위쪽 최대가 적혀 헷갈렸음, 2026-12-06)
    const mA = Math.max(0, ...items.map((x) => x.a)), mB = Math.max(0, ...items.map((x) => x.b));
    let g = `<line x1="${L}" x2="${L + pw}" y1="${zero}" y2="${zero}" class="g50"/>`;
    if (mA > 0) g += `<text x="${L - 5}" y="${Math.min(zero - 4, zero - hgt(mA) + 8).toFixed(1)}" class="ya">${o.yt[0]}${eok(mA)}</text>`;
    if (mB > 0) g += `<text x="${L - 5}" y="${Math.max(zero + 12, zero + hgt(mB)).toFixed(1)}" class="ya">${o.yt[1]}${eok(mB)}</text>`;
    if (o.line && o.line <= mx) g += `<line x1="${L}" x2="${L + pw}" y1="${zero - hgt(o.line)}" y2="${zero - hgt(o.line)}" class="thr"/><line x1="${L}" x2="${L + pw}" y1="${zero + hgt(o.line)}" y2="${zero + hgt(o.line)}" class="thr"/>`
      + `<text x="${L + pw - 2}" y="${(zero - hgt(o.line) - 3).toFixed(1)}" class="thrT">알림 ${eok(o.line)}</text>`;
    items.forEach((x, i) => {
      const X = (L + i * bw + gap / 2).toFixed(1), w = Math.max(1, bw - gap).toFixed(1), off = x.off ? " bOff" : "";
      if (x.a > 0) g += `<rect x="${X}" y="${(zero - Math.max(1, hgt(x.a))).toFixed(1)}" width="${w}" height="${Math.max(1, hgt(x.a)).toFixed(1)}" class="${o.ca}${off}"/>`;
      if (x.b > 0) g += `<rect x="${X}" y="${zero}" width="${w}" height="${Math.max(1, hgt(x.b)).toFixed(1)}" class="${o.cb}${off}"/>`;
    });
    g += o.xl.map((t, k) => `<text x="${k === 0 ? L : k === 2 ? L + pw : L + pw / 2}" y="${H - 4}" text-anchor="${k === 0 ? "start" : k === 2 ? "end" : "middle"}">${t}</text>`).join("");
    el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g}<rect class="hb" y="${T}" height="${ph}" style="display:none"/></svg><div class="whTip" hidden></div>`;
    const svg = el.querySelector("svg"), tip = el.querySelector(".whTip"), hb = svg.querySelector(".hb");
    const show = (ev) => {
      const r = svg.getBoundingClientRect(), i = Math.max(0, Math.min(items.length - 1, Math.floor((ev.clientX - r.left - L) / bw)));
      hb.style.display = ""; hb.setAttribute("x", L + i * bw); hb.setAttribute("width", bw);
      tip.hidden = false; tip.innerHTML = items[i].tip;
      tip.style.left = Math.min(W - tip.offsetWidth - 2, Math.max(2, L + i * bw + bw / 2 - tip.offsetWidth / 2)) + "px";
    };
    const hide = () => { hb.style.display = "none"; tip.hidden = true; };
    svg.addEventListener("pointerdown", show); svg.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" || e.buttons) show(e); });
    svg.addEventListener("pointerleave", hide); svg.addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") setTimeout(hide, 1500); });
  }

  // 대량 청산: 바이낸스·바이비트·OKX 선물 청산을 실시간으로 모아서, 1시간 합계가 기준을 넘으면 알림 (2026-12-03 사용자 요청)
  // 기준: BTC 1억·2억 달러, ETH는 절반(5천만·1억). 앱이 열려 있는 동안만 모임. 분 단위로 24시간 보관
  const LIQ = { BTC: [1e8, 2e8], ETH: [5e7, 1e8] };
  const liq = (() => { try { return JSON.parse(localStorage.getItem("liqM") || "{}") || {}; } catch { return {}; } })();
  const minOf = (t) => Math.floor(t / 60e3);
  const liqB = (mi) => (liq[mi] = liq[mi] || { BTC: [0, 0], ETH: [0, 0] });
  let liqSaveT = 0, liqT = 0;
  function liqSave() {
    if (liqSaveT) return;
    liqSaveT = setTimeout(() => { liqSaveT = 0; const cut = minOf(Date.now()) - 1500; for (const k in liq) if (+k < cut) delete liq[k]; try { localStorage.setItem("liqM", JSON.stringify(liq)); } catch {} }, 10e3);
  }
  const liqSum = (c, i, mins = 60) => { const end = minOf(Date.now()); let s = 0; for (let mi = end - mins + 1; mi <= end; mi++) if (liq[mi]) s += liq[mi][c][i]; return s; };
  const liqCover = () => { const end = minOf(Date.now()); let n = 0; for (let mi = end - 59; mi <= end; mi++) if (liq[mi] && liq[mi].on) n++; return n; };
  function liqAdd(c, long, v, t) {
    if (!LIQ[c] || !(v > 0)) return;
    const b = liqB(minOf(Math.min(Date.now(), t || Date.now()))); b[c][long ? 0 : 1] += v; b.on = 1;
    liqSave(); liqCheck(c, long ? 0 : 1);
    if (!liqT && $("vMarket").classList.contains("on") && !document.hidden) liqT = setTimeout(() => { liqT = 0; renderLiq(); }, 2000);
  }
  // 같은 코인·방향·단계는 1시간에 한 번만 울림
  function liqCheck(c, i) {
    const v = liqSum(c, i), lv = LIQ[c].filter((x) => v >= x).length; if (!lv) return;
    const k = `liqAl_${c}_${i}_${lv}`;
    if (Date.now() - +Store.pref.get(k, 0) < 3600e3) return;
    Store.pref.set(k, Date.now());
    notifyMe(`${c} ${i ? "숏" : "롱"} ${lv > 1 ? "초대량" : "대량"} 청산`, `최근 1시간 ${eok(v)} 달러 청산 (바이낸스·바이비트·OKX 합계)`, `liq_${c}_${i}`);
  }
  const liqOn = {};
  function wsKeep(name, url, onOpen, onMsg, ping) {
    let tries = 0;
    const go = () => {
      let ws, pt;
      try { ws = new WebSocket(url); } catch { setTimeout(go, 30e3); return; }
      ws.onopen = () => { tries = 0; liqOn[name] = true; if (onOpen) onOpen(ws); if (ping) pt = setInterval(() => { try { ws.send(ping); } catch {} }, 20e3); };
      ws.onmessage = (e) => { try { onMsg(e.data); } catch {} };
      ws.onclose = () => { liqOn[name] = false; clearInterval(pt); setTimeout(go, Math.min(60e3, 3e3 * 2 ** tries++)); };
    };
    go();
  }
  function liqStart() {
    // 바이낸스: 코인마다 1초에 1건만 알려줘서 실제보다 적게 잡힘. SELL = 롱이 청산됨
    wsKeep("bn", "wss://fstream.binance.com/stream?streams=btcusdt@forceOrder/ethusdt@forceOrder", null, (d) => {
      const o = JSON.parse(d).data.o; liqAdd(o.s.replace("USDT", ""), o.S === "SELL", +o.z * +o.ap, +o.T);
    });
    // 바이비트: S = Buy 면 롱이 청산됨 (바이비트 설명서)
    wsKeep("by", "wss://stream.bybit.com/v5/public/linear", (ws) => ws.send(JSON.stringify({ op: "subscribe", args: ["allLiquidation.BTCUSDT", "allLiquidation.ETHUSDT"] })), (d) => {
      const j = JSON.parse(d); if (!j.topic || !j.data) return;
      for (const x of j.data) liqAdd(x.s.replace("USDT", ""), x.S === "Buy", +x.v * +x.p, +x.T);
    }, JSON.stringify({ op: "ping" }));
    // OKX: 계약 1개 크기 [크기, 달러 계약 여부]. side = sell 이면 롱이 청산됨
    const CT = { "BTC-USDT-SWAP": [0.01, 0], "ETH-USDT-SWAP": [0.1, 0], "BTC-USD-SWAP": [100, 1], "ETH-USD-SWAP": [10, 1] };
    wsKeep("okx", "wss://ws.okx.com:8443/ws/v5/public", (ws) => ws.send(JSON.stringify({ op: "subscribe", args: [{ channel: "liquidation-orders", instType: "SWAP" }] })), (d) => {
      if (d === "pong") return; const j = JSON.parse(d); if (!j.data) return;
      for (const x of j.data) {
        const ct = CT[x.instId]; if (!ct) continue;
        for (const o of x.details || []) liqAdd(x.instId.split("-")[0], o.side === "sell", ct[1] ? +o.sz * ct[0] : +o.sz * ct[0] * +o.bkPx, +o.ts);
      }
    }, "ping");
    // 연결돼 있던 분 표시 (꺼져 있던 시간은 그래프에서 흐리게)
    setInterval(() => { if (Object.values(liqOn).some(Boolean)) { liqB(minOf(Date.now())).on = 1; liqSave(); } }, 20e3);
  }
  // 지난 시간은 코인마켓캡 전체 거래소 1시간 청산(최근 7일)으로 채움. 브라우저에서 못 받아서 GitHub가 1시간마다 받아 둔 liq.json 을 읽음 (2026-12-03 사용자 요청)
  const LIQH_URL = "https://raw.githubusercontent.com/luckybaby8837-dev/trading-agent/data/liq.json";
  st.liqH = null;
  let liqHAt = 0, lqDays = 1;
  async function loadLiqH() {
    if (Date.now() - liqHAt < 10 * 60e3) return;
    liqHAt = Date.now();
    try { const r = await fetch(LIQH_URL + "?t=" + Math.floor(Date.now() / 300e3)); if (r.ok) { st.liqH = await r.json(); liqHAlarm(); } else liqHAt = 0; } catch { liqHAt = 0; }
  }
  // 시간 → {l, s, src}. 끝난 시간은 코인마켓캡(전체 거래소), 지금 시간·자료가 아직 없는 시간은 앱이 모은 값(3곳)
  function liqHours(c, n) {
    const hr = Math.floor(minOf(Date.now()) / 60), cm = new Map(), arr = (st.liqH && st.liqH[c]) || [];
    for (const x of arr) cm.set(Math.floor(x.t / 3600e3), x);
    const lastCm = arr.length ? Math.floor(arr[arr.length - 1].t / 3600e3) : -1, out = [];
    for (let h = hr - n + 1; h <= hr; h++) {
      let a = 0, b = 0, on = 0;
      for (let mi = h * 60; mi < h * 60 + 60; mi++) { const x = liq[mi]; if (x) { a += x[c][0]; b += x[c][1]; if (x.on) on++; } }
      const x = cm.get(h);
      if (x && h < lastCm) out.push({ h, l: x.l, s: x.s, src: "cmc" });
      else if (x && x.l + x.s >= a + b) out.push({ h, l: x.l, s: x.s, src: "cmc" });
      else out.push({ h, l: a, s: b, src: on >= (h === hr ? 1 : 30) ? "app" : "none" });
    }
    return out;
  }
  // 코인마켓캡 자료로 본 지난 1시간이 기준을 넘었으면 알림 (앱이 꺼져 있었던 동안 놓친 것, 3시간 안 것만)
  function liqHAlarm() {
    const hr = Math.floor(minOf(Date.now()) / 60);
    for (const c of Market.COINS) for (const x of liqHours(c, 4)) {
      if (x.src !== "cmc" || x.h < hr - 3) continue;
      [x.l, x.s].forEach((v, i) => {
        const lv = LIQ[c].filter((y) => v >= y).length; if (!lv) return;
        const k = `liqAlH_${c}_${i}_${lv}`; if (+Store.pref.get(k, 0) >= x.h) return;
        Store.pref.set(k, x.h);
        notifyMe(`${c} ${i ? "숏" : "롱"} ${lv > 1 ? "초대량" : "대량"} 청산`, `${new Date(x.h * 3600e3).getHours()}시대 1시간 ${eok(v)} 달러 (전체 거래소)`, `liqH_${c}_${i}`);
      });
    }
  }
  let lqCoin = Store.pref.get("lqCoin", "BTC"), etCoin = Store.pref.get("etCoin", "BTC");
  function renderLiq() {
    const box = $("lqBody"); if (!box) return;
    if (!Market.COINS.includes(lqCoin)) lqCoin = Market.COINS[0];
    const cov = liqCover();
    box.innerHTML = `<div class="segRow"><div class="seg" id="lqCoin"></div><div class="seg" id="lqRange"></div></div>` + [lqCoin].map((c) => {
      const l = liqSum(c, 0), s = liqSum(c, 1), lv = LIQ[c];
      const row = (name, v, cl) => `<span>${name}</span><div class="lqBar"><i class="${cl}" style="width:${Math.min(100, v / lv[0] * 100).toFixed(1)}%"></i></div><b class="${v >= lv[0] ? "dn" : ""}">${eok(v)} 달러</b>`;
      return `<div class="wh"><div class="whTop"><b>${c}</b><span>최근 1시간 · 알림 ${eok(lv[0])} / ${eok(lv[1])} 달러</span></div>
        <div class="lqR">${row("롱 청산", l, "l")}${row("숏 청산", s, "s")}</div><div class="brC" data-liq="${c}"></div></div>`;
    }).join("");
    seg($("lqCoin"), Market.COINS.map((c) => [c, c]), lqCoin, (v) => { lqCoin = v; Store.pref.set("lqCoin", v); renderLiq(); });
    seg($("lqRange"), [["24시간", 1], ["7일", 7]], lqDays, (v) => { lqDays = v; renderLiq(); });
    box.querySelectorAll("[data-liq]").forEach((el) => {
      const c = el.dataset.liq, n = lqDays * 24;
      const items = liqHours(c, n).map((x) => {
        const d = new Date(x.h * 3600e3), when = `${lqDays > 1 ? md(d.getTime()) + " " : ""}${d.getHours()}시대`;
        const src = x.src === "cmc" ? "전체 거래소" : x.src === "app" ? "앱이 모은 값 · 3곳" : "자료 없음";
        return { a: x.l, b: x.s, off: x.src === "none", tip: `<b>${when} · ${src}</b><span><i class="kL"></i>롱 청산 ${eok(x.l)} 달러</span><span><i class="kS"></i>숏 청산 ${eok(x.s)} 달러</span>` };
      });
      drawBars(el, items, { H: 100, sqrt: true, ca: "bL", cb: "bS", yt: ["", ""], line: LIQ[c][0], xl: lqDays > 1 ? ["7일 전", "3일 전", "지금"] : ["24시간 전", "12시간 전", "지금"] });
    });
    $("lqNote").textContent = `위 "최근 1시간"은 앱이 바이낸스·바이비트·OKX에서 실시간으로 모은 값이에요 (바이낸스는 1초에 1건만 알려줘서 조금 적게 잡혀요).`
      + (cov < 55 ? ` 지금은 최근 1시간 중 ${cov}분만 모였어요.` : "")
      + ` 그래프의 지난 시간은 코인마켓캡의 전체 거래소 합계(1시간마다 갱신)로 채워요. 1시간 합계가 BTC 1억 달러(ETH 5천만)를 넘으면 알림, 2억(ETH 1억)을 넘으면 한 번 더 와요. 작은 시간도 보이게 막대 높이를 줄여서 그려요. 정확한 금액은 막대를 누르면 나와요.`;
  }
  const liqText = (c) => { const d = liqHours(c, 24).filter((x) => x.src === "cmc"), l = d.reduce((a, x) => a + x.l, 0), s = d.reduce((a, x) => a + x.s, 0); return `청산: 최근 1시간(바이낸스·바이비트·OKX 실시간) 롱 ${eok(liqSum(c, 0))} 달러 · 숏 ${eok(liqSum(c, 1))} 달러 / 최근 24시간(전체 거래소) 롱 ${eok(l)} 달러 · 숏 ${eok(s)} 달러`; };

  // 미국 현물 ETF 하루 순유입 (코인마켓캡). 브라우저에서 못 받아서 GitHub가 1시간마다 받아 둔 파일(data 브랜치 etf.json)을 읽음. 2026-12-03 사용자 요청
  const ETF_URL = "https://raw.githubusercontent.com/luckybaby8837-dev/trading-agent/data/etf.json";
  st.etf = null;
  let etfAt = 0;
  async function loadEtf() {
    if (Date.now() - etfAt < 30 * 60e3) return;
    etfAt = Date.now();
    try { const r = await fetch(ETF_URL + "?t=" + Math.floor(Date.now() / 300e3)); if (r.ok) st.etf = await r.json(); else etfAt = 0; } catch { etfAt = 0; }
  }
  const etfSum = (d, n) => d.slice(-n).reduce((a, x) => a + x.v, 0);
  function renderEtf() {
    const box = $("etBody"); if (!box) return;
    const e = st.etf;
    if (!e) { box.innerHTML = `<span class="mut sm">불러오는 중…</span>`; return; }
    if (!Market.COINS.includes(etCoin)) etCoin = Market.COINS[0];
    box.innerHTML = `<div class="segRow"><div class="seg" id="etCoin"></div></div>` + [etCoin].map((c) => {
      const d = e[c]; if (!d || !d.length) return `<div class="wh"><b>${c}</b> <span class="mut sm">자료 없음</span></div>`;
      const last = d[d.length - 1], s5 = etfSum(d, 5), sa = etfSum(d, d.length);
      return `<div class="wh"><div class="whTop"><b>${c}</b><span>${md(last.t)} <b class="${sgn(last.v)}">${eokS(last.v)}</b></span><span>최근 5일 <b class="${sgn(s5)}">${eokS(s5)}</b></span><span>${d.length}일 <b class="${sgn(sa)}">${eokS(sa)}</b></span></div>
        <div class="brC" data-etf="${c}"></div></div>`;
    }).join("");
    seg($("etCoin"), Market.COINS.map((c) => [c, c]), etCoin, (v) => { etCoin = v; Store.pref.set("etCoin", v); renderEtf(); });
    box.querySelectorAll("[data-etf]").forEach((el) => {
      const d = e[el.dataset.etf];
      drawBars(el, d.map((x) => ({ a: Math.max(0, x.v), b: Math.max(0, -x.v), tip: `<b>${md(x.t)}</b><span class="${sgn(x.v)}">${x.v >= 0 ? "들어옴" : "나감"} ${eok(x.v)} 달러</span>` })),
        { H: 110, ca: "bS", cb: "bL", yt: ["+", "−"], xl: [md(d[0].t), md(d[Math.floor(d.length / 2)].t), md(d[d.length - 1].t)] });
    });
  }
  const etfText = (c) => { const d = st.etf && st.etf[c]; return d && d.length ? `미국 현물 ETF 순유입(달러): 최근일(${md(d[d.length - 1].t)}) ${eokS(d[d.length - 1].v)} · 5일 ${eokS(etfSum(d, 5))} · ${d.length}일 ${eokS(etfSum(d, d.length))}` : "미국 현물 ETF: 못 불러옴"; };
  let brRz = 0;
  addEventListener("resize", () => { clearTimeout(brRz); brRz = setTimeout(() => { if ($("vMarket").classList.contains("on")) { renderLiq(); renderEtf(); } }, 250); });

  function trendNews() {
    const out = [];
    for (const c of Market.COINS) for (const i of [0, 1]) {
      const v = liqSum(c, i);
      if (v >= LIQ[c][0]) out.push({ lv: "warn", text: `${c} ${i ? "숏" : "롱"} 청산 1시간 ${eok(v)} 달러` });
    }
    for (const c of Market.COINS) {
      const s = frState(c);
      if (s) out.push({ lv: "warn", text: `${c} 펀딩비 3곳 모두 ${s === "hot" ? "롱 과열" : "숏 과열"} (${frList(c)})` });
    }
    return out;
  }
  // 같은 코인·같은 방향은 하루 한 번만 울림
  function frAlarm() {
    for (const c of Market.COINS) {
      const s = frState(c); if (!s) continue;
      const k = `frAlarm_${c}_${s}`, day = today();
      if (Store.pref.get(k, "") === day) continue;
      Store.pref.set(k, day);
      notifyMe(`${c} 펀딩비 ${s === "hot" ? "롱 과열" : "숏 과열"}`, `3곳 모두 같은 방향 · ${frList(c)}`, k);
    }
  }

  const TEAMS = [
    { id: "vTRisk", name: "🛡 리스크 매니저", role: "손절 · 수량 · 레버리지 · 하루 손실 한도 · 거부권", sum: () => { const r = riskChecks(); if (r.length) return r[0].text + (r.length > 1 ? ` 외 ${r.length - 1}건` : ""); const eq = futEq(), c = riskCfg(); return eq ? `이상 없음 · 오늘 손실 여유 ${Math.max(0, c.day + todayFutPnl() / eq * 100).toFixed(1)}%` : "바이비트 자산을 알면 % 기준으로 심사해요"; }, warn: () => riskChecks().length > 0 },
    { id: "vTMind", name: "🧠 심리 코치", role: "복수 매매 · 연속 손절 · 과매매 · 근거 없는 진입", sum: () => { const w = mindChecks().filter((x) => x.lv === "warn"); return w.length ? w[0].text + (w.length > 1 ? ` 외 ${w.length - 1}건` : "") : "지금은 차분해요"; }, warn: () => mindChecks().some((x) => x.lv === "warn") },
    { id: "vTTalk", name: "🛋 상담사", role: "내 이야기를 들어주는 대화 상대", sum: () => { const t = tiltScore(); return t.v >= 30 ? `틸트 ${t.v}점 · 이야기 나눠 볼까요?` : "언제든 털어놓으세요"; } },
    { id: "vTData", name: "📊 데이터 분석가", role: "근거 · 시간봉 · 요일 · 시간대 · 심리별 성과", sum: () => { const es = entries(daysAgo(89)).filter((e) => e.closed && e.pl != null && e.cd >= daysAgo(89)); const w = es.filter((e) => e.win).length, d = es.filter((e) => !e.be).length; return es.length ? `최근 90일 ${es.length}건 · 승률 ${d ? Math.round(w / d * 100) : 0}%` : "종료한 매매가 쌓이면 성과를 나눠 보여줘요"; } },
  ];
  function renderTeamList() {
    $("teamList").innerHTML = TEAMS.map((t, i) => `<div class="item team" data-i="${i}">
      <div class="l1"><b>${t.name}</b>${t.warn && t.warn() ? '<span class="badge warn">확인</span>' : '<span class="mut">›</span>'}</div>
      <div class="l2"><span>${esc(t.role)}</span></div>
      <div class="tsum">${esc(t.sum())}</div></div>`).join("");
    $("teamList").querySelectorAll(".item").forEach((el) => el.onclick = () => showView(TEAMS[el.dataset.i].id));
  }
  document.querySelectorAll("[data-back]").forEach((b) => b.onclick = () => goBack(b.dataset.back));

  // ---------- 데이터 분석가 ----------
  let dsDays = 90;
  seg($("dsRange"), [["30일", 30], ["90일", 90], ["전체", 0]], dsDays, (v) => { dsDays = v; renderData(); });
  const SES = (h) => (h >= 9 && h < 16 ? "아시아 9~16시" : h >= 16 && h < 22 ? "유럽 16~22시" : h >= 22 || h < 6 ? "미국 22~6시" : "새벽 6~9시");
  const HOLD_ORD = ["12시간 미만", "12시간~1일", "1~3일", "3~7일", "7일 이상", "모름"];
  function holdOf(e) {
    const a = entryTs(e.t);
    let h = a && e.cts && e.cts >= a ? (e.cts - a) / 36e5 : null;
    if (h == null) { const d = Math.round((new Date(e.cd + "T00:00:00") - new Date(e.t.date + "T00:00:00")) / 864e5); if (d <= 0) return "모름"; h = d * 24; }
    return h < 12 ? HOLD_ORD[0] : h < 24 ? HOLD_ORD[1] : h < 72 ? HOLD_ORD[2] : h < 168 ? HOLD_ORD[3] : HOLD_ORD[4];
  }
  const DIMS = [
    ["보유 시간별 성적", (e) => [holdOf(e)]],
    ["근거", (e) => ((e.b.basis || []).length ? e.b.basis : ["근거 없음"])],
    ["기준 시간봉", (e) => [Market.TF[e.b.tf] ? Market.TF[e.b.tf].name : "모름"]],
    ["코인 · 방향", (e) => [`${e.t.coin} ${sideName[e.t.side]}`]],
    ["레버리지", (e) => { const l = e.t.lev; return [!l ? "모름" : l <= 5 ? "5배 이하" : l <= 10 ? "6~10배" : l <= 20 ? "11~20배" : "20배 초과"]; }],
    ["요일", (e) => [WD[new Date(e.t.date + "T00:00:00").getDay()] + "요일"]],
    ["진입 시간대", (e) => (e.t.time ? [SES(+e.t.time.slice(0, 2))] : ["모름"])],
    ["진입 심리", (e) => e.b.mood || []],
    ["시장 단계", (e) => [e.b.phase || "모름"]],
    ["확신", (e) => [e.b.conf || "모름"]],
    ["진입 전 체크", (e) => [e.b.chk ? (e.b.chk.skip ? "체크 생략" : "체크 다 함") : "모름"]],
  ];
  const usdS = (v) => (v > 0 ? "+" : "") + usd(v);
  function renderData() {
    const from = dsDays ? daysAgo(dsDays - 1) : "";
    const es = entries(from).filter((e) => e.closed && e.pl != null && e.cd >= from);
    if (!es.length) { $("dsFind").innerHTML = `<div class="empty">이 기간에 종료한 매매가 없어요.</div>`; $("dsBody").innerHTML = ""; return; }
    const wins = es.filter((e) => e.win), losses = es.filter((e) => e.loss);
    const sum = es.reduce((a, e) => a + e.pl, 0);
    const aw = wins.length ? wins.reduce((a, e) => a + e.pl, 0) / wins.length : 0, al = losses.length ? losses.reduce((a, e) => a + e.pl, 0) / losses.length : 0;
    const groups = [];
    const body = DIMS.map(([name, fn]) => {
      const m = new Map();
      for (const e of es) for (const k of fn(e)) { const o = m.get(k) || { n: 0, w: 0, d: 0, pl: 0 }; o.n++; if (e.win) o.w++; if (!e.be) o.d++; o.pl += e.pl; m.set(k, o); }
      const rows = [...m.entries()].sort((a, b) => b[1].n - a[1].n || b[1].pl - a[1].pl);
      if (name === "보유 시간별 성적") rows.sort((a, b) => HOLD_ORD.indexOf(a[0]) - HOLD_ORD.indexOf(b[0]));
      for (const [k, o] of rows) if (o.n >= 5 && k !== "모름") groups.push({ name, k, ...o, rate: o.d ? o.w / o.d : 0 });
      if (!rows.length) return "";
      if (rows.every(([k]) => k === "모름")) return "";
      return `<div class="card"><h3>${name}</h3><table class="dst"><tr><th></th><th>건수</th><th>승률</th><th>손익($)</th><th>1번 평균</th></tr>${rows.map(([k, o]) => `<tr class="${o.n < 5 ? "few" : ""}"><td>${esc(k)}</td><td>${o.n}</td><td>${o.d ? Math.round(o.w / o.d * 100) : 0}%</td><td class="${sgn(o.pl)}">${usdS(o.pl)}</td><td class="${sgn(o.pl)}">${usdS(o.pl / o.n)}</td></tr>`).join("")}</table></div>`;
    }).join("");
    const good = groups.filter((g) => g.pl > 0 && g.rate >= 0.5).sort((a, b) => b.pl - a.pl).slice(0, 3);
    const bad = groups.filter((g) => g.pl < 0).sort((a, b) => a.pl - b.pl).slice(0, 3);
    const line = (g, ok) => `<div class="chk ${ok ? "ok" : "warn"}"><i>${ok ? "✓" : "!"}</i><span>${esc(g.name)} <b>${esc(g.k)}</b> · ${g.n}건 승률 ${Math.round(g.rate * 100)}% · <b class="${sgn(g.pl)}">${usdS(g.pl)}</b></span></div>`;
    // 시간순 누적 손익으로 최대 연속 손실 · 최대 낙폭
    const ex = { run: 0, dd: 0 };
    { let r = 0, cum = 0, peak = 0; for (const e of es.slice().sort((a, b) => (a.cd + (a.cts || 0)).localeCompare(b.cd + (b.cts || 0)))) { r = e.loss ? r + 1 : e.be ? r : 0; ex.run = Math.max(ex.run, r); cum += e.pl; peak = Math.max(peak, cum); ex.dd = Math.max(ex.dd, peak - cum); } }
    const sn = streakNormal();
    const rv = revenge(es);
    let rvLine = "";
    if (rv.length) { const p = rv.reduce((a, x) => a + x.e.pl, 0), w = rv.filter((x) => x.e.win).length, rd = rv.filter((x) => !x.e.be).length; rvLine = `<div class="chk ${p < 0 ? "warn" : "info"}"><i>${p < 0 ? "!" : "i"}</i><span>손절 ${MIND.cool}분 안에 다시 들어간 매매 ${rv.length}건 · 승률 ${rd ? Math.round(w / rd * 100) : 0}% · <b class="${sgn(p)}">${usdS(p)}</b></span></div>`; }
    $("dsFind").innerHTML = `<div class="kv"><span>종료한 매매 <small class="mut">(진입 단위)</small></span><b>${es.length}건${es.some((e) => e.be) ? ` (본절 ${es.filter((e) => e.be).length})` : ""} · 승률 ${wins.length + losses.length ? Math.round(wins.length / (wins.length + losses.length) * 100) : 0}%</b>
        <span>손익 (달러 환산)</span><b class="${sgn(sum)}">${usdS(sum)}</b>
        <span>평균 수익 / 평균 손실</span><b><span class="up">${usdS(aw)}</span> / <span class="dn">${usdS(al)}</span></b>
        <span>손익비</span><b>${al ? (aw / -al).toFixed(2) : "—"}</b>
        <span>기대값 <small class="mut">(1번 매매당)</small></span><b class="${sgn(sum)}">${usdS(sum / es.length)}</b>
        <span>최대 연속 손실</span><b>${ex.run}번</b>
        <span>최대 낙폭 <small class="mut">(누적 손익 기준)</small></span><b class="${ex.dd ? "dn" : ""}">${ex.dd ? "−" + usd(ex.dd) : "—"}</b>
        ${sn ? `<span>보통 나오는 연속 손실 <small class="mut">(승률 ${Math.round(sn.p * 100)}%, ${sn.N}번 중)</small></span><b>${sn.max}번까지</b>` : ""}</div>`
      + (good.length || bad.length || rvLine ? `<div style="margin-top:10px">${good.map((g) => line(g, true)).join("")}${bad.map((g) => line(g, false)).join("")}${rvLine}</div>`
        : `<p class="mut sm" style="margin-bottom:0">같은 조건의 매매가 5건 이상 쌓이면 잘 되는 것 · 안 되는 것을 골라 줘요.</p>`);
    $("dsBody").innerHTML = body;
  }
  $("tcGo").onclick = () => openAna();

  async function renderTTrend() {
    const draw = () => {
      const frC = (v) => (v == null ? "" : v >= FR.hot ? "up" : v <= FR.cold ? "dn" : "");
      $("ttBody").innerHTML = `<table><tr><th>종목</th><th>24시간</th><th>미결제약정</th><th>롱 : 숏</th></tr>${Market.COINS.map((c) => {
        const t = st.tick[c] || {}, l = lsr[c];
        return `<tr><td><b>${c}</b></td><td class="${sgn(t.chg || 0)}">${t.chg != null ? pctS(t.chg) : "—"}</td><td>${t.oi ? bigUsd(t.oi) : "—"}</td><td>${l ? `${(l.buy * 100).toFixed(0)} : ${(l.sell * 100).toFixed(0)}` : "—"}</td></tr>`;
      }).join("")}</table>
      <div class="frGs"><div class="frGh">펀딩비 <small>8시간마다 · 숏 과열 ← → 롱 과열</small></div>${Market.COINS.map(frGauge).join("")}</div>`;
      const n = trendNews(), perm = "Notification" in window && Notification.permission === "default";
      $("ttNote").innerHTML = (n.length ? `<b class="dn">${esc(n.map((x) => x.text).join(" · "))}</b><br>` : "")
        + `3곳이 모두 ${frS(FR.hot)} 이상이면 롱 과열, 모두 ${frS(FR.cold)} 이하면 숏 과열 알람이 와요. (앱이 열려 있을 때, 하루 한 번)`
        + (perm ? ` <button class="sm" id="frPerm">폰 알림 켜기</button>` : "");
      const pb = $("frPerm"); if (pb) pb.onclick = () => Notification.requestPermission().then(draw);
    };
    draw(); await Promise.all([loadLsr(), loadFr3()]); draw();
  }
  async function trendText() {
    await Promise.all([loadLsr(), loadWhale(), loadEtf(), loadLiqH()]);
    const lines = [`트렌드팀 자료 · 기준 ${new Date().toLocaleString("ko-KR")}`,
      "부탁: 매수/매도 지시 말고, 큰 흐름(주봉·일봉)과 시장 분위기(과열/공포 신호)를 정리해 주세요. 제 방식은 4시간봉 이상 스윙, 큰 추세 매매예요.", ""];
    for (const c of Market.COINS) {
      const t = st.tick[c] || {}, l = lsr[c], k = kimp(c);
      lines.push(`[${c}USDT] 현재 ${price(c) ? Chart.fmtP(price(c)) : "—"} · 24시간 ${t.chg != null ? pctS(t.chg) : "—"} · 펀딩비(8시간) ${frList(c)} · 미결제약정 ${t.oi ? bigUsd(t.oi) : "—"} · 롱:숏(계정 비율) ${l ? `${(l.buy * 100).toFixed(1)}:${(l.sell * 100).toFixed(1)}` : "—"} · 김프 ${k == null ? "—" : pctS(k)}`);
      lines.push(whaleText(c));
      lines.push(liqText(c));
      lines.push(etfText(c));
      for (const [tf, n] of [["1w", 12], ["1d", 30]]) {
        try {
          const b = await Market.klines(c, tf, n);
          lines.push(`- ${Market.TF[tf].name} 최근 ${b.length}봉 종가: ` + b.map((x) => Chart.fmtP(x.c)).join(", "));
        } catch {}
      }
      lines.push("");
    }
    return lines.join("\n");
  }
  async function copyText(text, msg) { try { await navigator.clipboard.writeText(text); toast(msg); } catch { sheet(`<div class="sh"><h2>복사할 내용</h2><button class="ghost" id="shX">닫기</button></div><textarea class="anaText" readonly>${esc(text)}</textarea>`); $("shX").onclick = closeSheet; } }
  $("ttCopy").onclick = async () => { $("ttCopy").disabled = true; copyText(await trendText(), "트렌드 자료를 복사했어요"); $("ttCopy").disabled = false; };
  $("ttClaude").onclick = $("taClaude").onclick = () => window.open("https://claude.ai/new", "_blank", "noopener");

  let taDays = 7;
  seg($("taRange"), [["7일", 7], ["30일", 30], ["90일", 90]], taDays, (v) => (taDays = v));
  // 심리 코치 화면
  const chkHtml = (list, okText) => list.length ? list.map((x) => `<div class="chk ${x.lv}"><i>${x.lv === "warn" ? "!" : "i"}</i><span>${esc(x.text)}</span>${x.go ? `<button class="sm ghost" data-go="${x.go}">보기</button>` : ""}</div>`).join("") : `<div class="chk ok"><i>✓</i><span>${okText}</span></div>`;
  function renderMindNow() {
    $("mcNow").innerHTML = chkHtml(mindChecks(), "지금은 차분해요 · 계획대로 가요");
    $("mcNow").querySelectorAll("[data-go]").forEach((b) => b.onclick = () => { lastTab = "vHome"; showView("vHome"); if (b.dataset.go !== "home") openWrite(); });
  }
  function renderTilt() {
    const t = tiltScore(), word = { calm: "차분해요", warm: "조금 흔들려요", hot: "많이 흔들려요 (틸트)" }[t.lv];
    const tips = t.lv === "calm" ? [] : CALM.slice(t.lv === "hot" ? 0 : 1, t.lv === "hot" ? 6 : 4);
    $("mcTilt").innerHTML = `<div class="tilt ${t.lv}"><b>${t.v}</b><span>${word}</span></div>
      <div class="wprog ${t.lv === "hot" ? "bad" : ""}"><div class="wbar"><i style="width:${t.v}%"></i></div></div>
      ${t.parts.length ? `<div class="kv" style="margin-top:10px">${t.parts.map((p) => `<span>${esc(p.why)}</span><b>+${p.v}</b>`).join("")}</div>` : `<p class="mut sm" style="margin-bottom:0">흔들리는 신호가 없어요. 이 마음 그대로 계획대로 가요.</p>`}
      ${tips.length ? `<div class="calm"><b>지금 해 볼 것</b>${tips.map((x) => `<span>· ${esc(x)}</span>`).join("")}</div>` : ""}
      <button class="${t.lv === "calm" ? "" : "primary"}" id="mcTalk" style="width:100%;margin-top:12px">🛋 상담사와 이야기하기</button>
      <p class="mut sm" style="margin-bottom:0">30점 이상이면 주의, 60점 이상이면 틸트예요. 진입 근거를 적을 때 감정 세기·잠·되찾고 싶은 마음을 고르면 더 정확해져요.</p>`;
    $("mcTalk").onclick = () => showView("vTTalk");
  }
  function statRows(es, fn) {
    const m = new Map();
    for (const e of es) for (const k of fn(e)) { const o = m.get(k) || { n: 0, w: 0, d: 0, pl: 0 }; o.n++; if (e.win) o.w++; if (!e.be) o.d++; o.pl += e.pl; m.set(k, o); }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  }
  function renderFeel() {
    const from = daysAgo(89), es = entries(from).filter((e) => e.closed && e.pl != null && e.cd >= from);
    const sets = [
      ["진입 때 심리", (e) => e.b.mood || []],
      ["감정 세기", (e) => (e.b.feel && e.b.feel.lv ? [`세기 ${e.b.feel.lv}`] : [])],
      ["잠", (e) => (e.b.feel && e.b.feel.sleep ? [e.b.feel.sleep === "부족" ? "잠 부족" : "잘 잠"] : [])],
      ["되찾고 싶은 마음", (e) => (e.b.feel && e.b.feel.chase ? [e.b.feel.chase] : [])],
    ];
    const html = sets.map(([name, fn]) => {
      const rows = statRows(es, fn); if (!rows.length) return "";
      return `<div class="fsub">${name}</div><table class="dst"><tr><th></th><th>건수</th><th>승률</th><th>손익($)</th></tr>${rows.map(([k, o]) => `<tr class="${o.n < 5 ? "few" : ""}"><td>${esc(k)}</td><td>${o.n}</td><td>${o.d ? Math.round(o.w / o.d * 100) : 0}%</td><td class="${sgn(o.pl)}">${usdS(o.pl)}</td></tr>`).join("")}</table>`;
    }).join("");
    $("mcFeel").innerHTML = html || `<div class="empty">진입 근거를 적을 때 심리·감정을 골라 두면,<br>어떤 마음일 때 결과가 좋았는지 여기서 보여줘요.</div>`;
  }
  function renderMind() {
    renderTilt(); renderMindNow(); renderFeel();
    $("mcRules").value = rulesText();
    const hc = hoursCfg(); $("mcFrom").value = hc.from; $("mcTo").value = hc.to;
    const from = daysAgo(29), es = entries(from).filter((e) => e.t.date >= from);
    const done = es.filter((e) => e.closed && e.pl != null);
    const st2 = (arr) => { const n = arr.length, w = arr.filter((e) => e.win).length, d = arr.filter((e) => !e.be).length, pl = arr.reduce((a, e) => a + e.pl, 0); return n ? `${n}건 · 승률 ${d ? Math.round(w / d * 100) : 0}% · <b class="${sgn(pl)}">${usdS(pl)}</b>` : "없음"; };
    const rv = revenge(done).map((x) => x.e), rest = done.filter((e) => !rv.includes(e));
    const perDay = {}; for (const e of es) perDay[e.t.date] = (perDay[e.t.date] || 0) + 1;
    const busyDays = Object.keys(perDay).filter((d) => perDay[d] >= MIND.perDay);
    const busy = done.filter((e) => busyDays.includes(e.t.date)), calm = done.filter((e) => !busyDays.includes(e.t.date));
    const noB = done.filter((e) => !(e.b.basis || []).length && !e.b.why), withB = done.filter((e) => (e.b.basis || []).length || e.b.why);
    $("mcPat").innerHTML = `<div class="kv">
      <span>손절 ${MIND.cool}분 안 재진입</span><b style="font-family:var(--font)">${st2(rv)}</b>
      <span class="ind">└ 나머지 진입</span><b style="font-family:var(--font)">${st2(rest)}</b>
      <span>하루 ${MIND.perDay}번 이상 진입한 날</span><b style="font-family:var(--font)">${busyDays.length}일 · ${st2(busy)}</b>
      <span class="ind">└ 그 밖의 날</span><b style="font-family:var(--font)">${st2(calm)}</b>
      <span>근거 없이 진입</span><b style="font-family:var(--font)">${st2(noB)}</b>
      <span class="ind">└ 근거 적은 진입</span><b style="font-family:var(--font)">${st2(withB)}</b></div>
      <p class="mut sm" style="margin-bottom:0">경고 기준: 손절 후 ${MIND.cool}분 · 연속 손절 ${MIND.streak}번 · 하루 진입 ${MIND.perDay}번. 막지는 않고 알려만 줘요.</p>`;
    const w = weekStats(7);
    $("taWeek").innerHTML = `<div class="kv"><span>종료한 매매</span><b>${w.n}건 · 수익 ${w.wins}건${w.be ? ` · 본절 ${w.be}건` : ""}${w.wins + w.loss ? ` (승률 ${Math.round(w.wins / (w.wins + w.loss) * 100)}%)` : ""}</b>
      <span>손익 (달러 환산)</span><b class="${sgn(w.pl || 0)}">${w.pl == null ? "—" : usd(w.pl)}</b>
      <span>근거 기록</span><b>${w.opened ? `${w.withBasis} / ${w.opened}건` : "—"}</b>
      <span>자주 나온 심리</span><b style="font-family:var(--font)">${esc(w.top.join(" · ") || "—")}</b></div>`;
  }

  $("mcRulesSave").onclick = () => { cfgSet("rules", $("mcRules").value.trim()); toast("내 매매 규칙을 저장했어요 · 홈과 새 매매에 보여요"); };
  ["mcFrom", "mcTo"].forEach((id) => $(id).addEventListener("change", () => {
    const f = +$("mcFrom").value, t = +$("mcTo").value;
    if (!(f >= 0 && f <= 24 && t >= 0 && t <= 24) || f === t) { toast("0~24 사이로 넣어 주세요"); return; }
    cfgSet("hours", { from: f, to: t }); renderTilt(); toast(`매매 시간을 ${f}~${t}시로 정했어요`);
  }));
  // 중요 일정 (리스크 매니저)
  function renderEvents() {
    const cut = Date.now() - 864e5, list = evList().filter((e) => evTs(e) >= cut).sort((a, b) => evTs(a) - evTs(b));
    if (list.length !== evList().length) cfgSet("events", list); // 하루 지난 일정은 지움
    $("rkEvList").innerHTML = list.length ? list.map((e, i) => `<div class="kvrow"><span>${Math.abs(evTs(e) - Date.now()) <= 36e5 ? '<span class="badge warn">지금 주의</span> ' : ""}${esc(e.d.slice(5))} ${esc(e.t || "")} · <b>${esc(e.name || "")}</b></span><button class="sm ghost danger" data-evd="${i}">삭제</button></div>`).join("")
      : `<div class="empty">넣어 둔 일정이 없어요.</div>`;
    $("rkEvList").querySelectorAll("[data-evd]").forEach((b) => b.onclick = () => { list.splice(+b.dataset.evd, 1); cfgSet("events", list); renderEvents(); });
  }
  $("rkEvAdd").onclick = () => {
    const d = $("rkEvD").value, t = $("rkEvT").value || "21:30", name = $("rkEvN").value.trim() || "중요 일정";
    if (!d) { toast("날짜를 골라 주세요"); return; }
    cfgSet("events", evList().concat([{ d, t, name }])); $("rkEvN").value = ""; renderEvents(); toast("일정을 넣었어요 · 앞뒤 1시간 진입하면 경고해요");
  };
  // 리스크 매니저 화면
  const rk = { coin: st.coin, side: "long" };
  seg($("rkCoin"), Market.COINS.map((c) => [c, c]), rk.coin, (v) => { rk.coin = v; const p = price(v); if (p) $("rkEn").value = +p.toFixed(v === "BTC" ? 1 : 2); rkCalc(); });
  seg($("rkSide"), [["롱", "long"], ["숏", "short"]], rk.side, (v) => { rk.side = v; rkCalc(); });
  ["rkEn", "rkSl", "rkLev", "rkRisk"].forEach((id) => $(id).addEventListener("input", rkCalc));
  [["rkCPer", "per"], ["rkCDay", "day"], ["rkCLev", "lev"]].forEach(([id, k]) => $(id).addEventListener("change", () => {
    const c = Store.pref.get("risk", {}), v = +$(id).value; if (v > 0) c[k] = v; else delete c[k]; cfgSet("risk", c);
    renderRiskLive(); rkCalc(); toast("거부 기준을 바꿨어요");
  }));
  const pxS = (v) => (v ? Chart.fmtP(v) : "—");
  function rkCalc() {
    const c = riskCfg(), eq = futEq(), en = +$("rkEn").value, sl = +$("rkSl").value, lev = +$("rkLev").value || 1, rp = +$("rkRisk").value || c.per;
    $("rkRisk").placeholder = c.per;
    if (!en || !sl) { $("rkOut").innerHTML = `<p class="mut sm" style="margin:10px 0 0">진입가와 손절가를 넣으면 수량 · 증거금 · 청산가를 계산해요.</p>`; return; }
    const d = Math.abs(en - sl), qty = eq && d ? eq * rp / 100 / d : null, notional = qty ? qty * en : null, margin = notional ? notional / lev : null;
    const j = judge({ side: rk.side, en, sl, qty, lev });
    if (margin && eq && margin > eq) { j.no.push(`필요 증거금 ${usd(margin)} · 계좌보다 커요 (레버리지를 올리거나 위험을 줄이세요)`); j.ok = false; }
    $("rkOut").innerHTML = `<div class="verdict ${j.ok ? "ok" : "no"}"><b>${j.ok ? "✓ 통과" : "✕ 진입 거부"}</b>${j.no.map((x) => `<span>${esc(x)}</span>`).join("")}</div>
      <div class="kv" style="margin-top:10px">
        <span>손절폭</span><b>${(d / en * 100).toFixed(2)}%</b>
        <span>수량 <small class="mut">(계좌 ${rp}% 위험)</small></span><b>${qty ? qty.toFixed(rk.coin === "BTC" ? 3 : 2) + " " + rk.coin : "—"}</b>
        <span>포지션 금액</span><b>${notional ? usd(notional) : "—"}</b>
        <span>필요 증거금 <small class="mut">(${lev}배)</small></span><b>${margin ? usd(margin) : "—"}</b>
        <span>실제 레버리지 <small class="mut">(금액 ÷ 계좌)</small></span><b>${notional && eq ? (notional / eq).toFixed(1) + "배" : "—"}</b>
        <span>손절 시 손실</span><b class="dn">${qty ? "−" + usd(qty * d) : "—"}</b>
        <span>예상 청산가 <small class="mut">(격리, 대략)</small></span><b>${pxS(j.liq)}</b></div>
      ${eq ? "" : `<p class="mut sm" style="margin-bottom:0">바이비트 자산을 몰라서 수량을 못 정해요. 설정에서 바이비트를 연결하거나 자산을 넣어 주세요.</p>`}`;
  }
  function renderRiskLive() {
    const c = riskCfg(), eq = futEq(), tp = todayFutPnl();
    const dl = eq ? Math.max(0, -tp / eq * 100) : null, hit = dl != null && dl >= c.day;
    $("rkToday").innerHTML = eq ? `<div class="wprog${hit ? " bad" : ""}"><div class="wbar"><i style="width:${Math.min(100, dl / c.day * 100)}%"></i></div>
        <span>${hit ? `🚫 오늘 한도 도달 · 오늘은 새 진입 거부` : `오늘 손실 −${dl.toFixed(1)}% / 한도 ${c.day}% · 여유 ${(c.day - dl).toFixed(1)}%`}</span></div>
        <div class="kv" style="margin-top:10px"><span>오늘 실현 손익 (선물)</span><b class="${sgn(tp)}">${usdS(tp)}</b><span>계좌 (바이비트)</span><b>${usd(eq)}</b><span>한 매매 최대 손실</span><b>${usd(eq * c.per / 100)} <small class="mut">(${c.per}%)</small></b></div>`
      : `<div class="empty">바이비트 자산을 몰라서 % 기준을 못 써요.<br>설정에서 바이비트를 연결하거나 자산을 넣어 주세요.</div>`;
    const open = st.trades.filter((t) => t.status === "open" && isFut(t));
    $("rkPos").innerHTML = open.length ? open.map((t) => {
      const j = judge({ side: t.side, en: t.en, sl: t.sl, qty: t.qty, lev: t.lev, liq: t.liq, open: true }), lp = price(t.coin);
      const ld = j.liq && lp ? Math.abs(lp - j.liq) / lp * 100 : null;
      return `<div class="rkrow"><div class="l1"><span><span class="badge ${t.side}">${sideName[t.side]}</span><b>${esc(t.coin)}</b> <small class="mut">${t.lev ? t.lev + "배" : ""}</small></span><span class="badge ${j.ok ? "open" : "warn"}">${j.ok ? "✓ 통과" : "✕ 거부"}</span></div>
        <div class="kv"><span>진입 / 손절</span><b>${pxS(t.en)} / ${t.sl ? pxS(t.sl) : '<span class="dn">없음</span>'}</b>
          <span>손절 시 계좌</span><b class="${j.locked ? "up" : j.riskPct > c.per ? "dn" : ""}">${j.locked ? "본절 이상 · 손실 없음" : j.riskPct == null ? "—" : "−" + j.riskPct.toFixed(1) + "%"}</b>
          <span>청산가${t.liq ? "" : " (대략)"}</span><b>${pxS(j.liq)}${ld != null ? ` <small class="mut">지금가에서 ${ld.toFixed(1)}%</small>` : ""}</b></div>
        ${j.no.map((x) => `<div class="chk warn"><i>!</i><span>${esc(x)}</span></div>`).join("")}</div>`;
    }).join("") : `<div class="empty">진행 중인 선물 포지션이 없어요.</div>`;
  }
  // 시장 탭 카드 접기·펴기: 제목을 누르면 접히고, 이 기기에서 기억함 (2026-12-03 사용자 요청)
  document.querySelectorAll("#vMarket .card[data-fold]").forEach((cd) => {
    const k = "fold_" + cd.dataset.fold, h = cd.querySelector("h3");
    const set = (v) => { cd.classList.toggle("folded", v); h.setAttribute("aria-expanded", String(!v)); };
    h.setAttribute("role", "button"); set(!!Store.pref.get(k, false));
    h.onclick = () => { const v = !cd.classList.contains("folded"); Store.pref.set(k, v); set(v); if (!v) renderMarket(); };
  });
  function renderMarket() { renderFng(); renderKp(); renderTTrend(); renderEvents(); renderWhale(); loadWhale().then(renderWhale); renderLiq(); loadLiqH().then(renderLiq); renderEtf(); loadEtf().then(renderEtf); }
  function renderRisk() {
    const c = riskCfg();
    $("rkCPer").value = c.per; $("rkCDay").value = c.day; $("rkCLev").value = c.lev;
    if (!$("rkEn").value) { const p = price(rk.coin); if (p) $("rkEn").value = +p.toFixed(rk.coin === "BTC" ? 1 : 2); }
    renderRiskLive(); rkCalc(); renderEvents();
  }
  function auditText(n) {
    const from = daysAgo(n - 1);
    const tr = st.trades.filter((t) => (t.closeDate || t.date) >= from || t.date >= from).sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")));
    const jr = st.journal.filter((j) => j.date >= from).sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")));
    const cur = (t) => (curOf(t) === "KRW" ? "원" : "$");
    const lines = [`복기 자료 · 최근 ${n}일 (${from} ~ ${today()})`,
      "부탁: 매수/매도 지시 말고 점검만 해 주세요. ① 진입 근거가 실제로 맞았는지 ② 손절·익절 계획을 지켰는지 ③ 심리 패턴(연속 손실 뒤 무리한 진입, 복수매매, 과매매 등) ④ 다음에 지킬 것 1~3가지.",
      "제 방식: 4시간봉 이상 스윙, 큰 추세 매매. 일목·볼린저·RSI·거래량, 직접 그은 평행채널·피보, 변곡 자리 캔들패턴, 파동을 봅니다.", "", `[매매 ${tr.length}건]`];
    for (const t of tr) {
      const p = t.status === "closed" ? pnlOf(t) : null;
      lines.push(`- ${t.date} ${t.time || ""} ${venueName[t.venue]} ${t.coin} ${sideName[t.side]} · 진입 ${Chart.fmtP(t.en)}${t.qty ? ` × ${t.qty}` : ""}${t.lev ? ` · ${t.lev}배` : ""} · 손절 ${t.sl ? Chart.fmtP(t.sl) : "없음"} · 익절 ${t.tp ? Chart.fmtP(t.tp) : "없음"}`
        + (t.status === "closed" ? ` → 청산 ${t.exit ? Chart.fmtP(t.exit) : "—"} (${t.closeDate || ""}) 손익 ${p == null ? "—" : (p >= 0 ? "+" : "") + p.toFixed(2) + cur(t)}${t.hit ? ` · 결과 ${t.hit}` : ""}` : " → 진행 중")
        + `\n  근거: ${(t.basis || []).join(", ") || "없음"}${t.tf ? ` / 기준 ${Market.TF[t.tf] ? Market.TF[t.tf].name : t.tf}` : ""}${t.why ? ` / 메모: ${t.why}` : ""}`
        + `${(t.mood || []).length || t.moodText ? `\n  진입 때 심리: ${(t.mood || []).join(", ")}${t.moodText ? " — " + t.moodText : ""}` : ""}`
        + `${(t.closeMood || []).length ? `\n  청산 때 심리: ${t.closeMood.join(", ")}` : ""}${t.lesson ? `\n  청산 후 생각: ${t.lesson}` : ""}`
        + (t.notes || []).map((n) => `\n  포지션 중 생각 (${n.d} ${n.tm}): ${n.text}`).join(""));
    }
    lines.push("", `[일지·메모 ${jr.length}개]`);
    for (const j of jr) lines.push(`- ${j.date} ${j.time || ""} ${j.kind === "memo" && j.trade ? "체크" : j.kind === "shot" ? "차트" : j.kind === "talk" ? "상담" : "일지"}${(j.mood || []).length ? ` (심리: ${j.mood.join(", ")})` : ""}: ${(j.text || "").replace(/\n+/g, " ")}`);
    return lines.join("\n");
  }
  $("taCopy").onclick = () => copyText(auditText(taDays), `최근 ${taDays}일 복기 자료를 복사했어요`);

  // ---------- 상담사 ----------
  let talk = null;
  function talkContext() {
    const t = tiltScore(), w = weekStats(7), td = today(), L = [];
    L.push(`오늘 ${td} ${nowHM()} · 틸트 점수 ${t.v}/100${t.parts.length ? ` (${t.parts.map((p) => p.why).join(", ")})` : ""}`);
    L.push(`최근 7일: 종료 ${w.n}건, 수익 ${w.wins}건, 본절 ${w.be}건, 손익 ${w.pl == null ? "모름" : (w.pl >= 0 ? "+" : "") + w.pl.toFixed(0) + "달러"}, 자주 나온 심리 ${w.top.join(", ") || "없음"}`);
    const s = lossStreak(); if (s.n) L.push(`최근 연속 손절 ${s.n}번 (마지막 ${s.last})`);
    const op = st.trades.filter((x) => x.status === "open");
    for (const x of op) L.push(`진행 중: ${x.coin} ${sideName[x.side]} ${x.lev ? x.lev + "배 " : ""}진입 ${x.date}${x.why ? ` · 근거 "${x.why}"` : ""}${(x.mood || []).length ? ` · 심리 ${x.mood.join(", ")}` : ""}${x.feel && x.feel.chase ? ` · 되찾고 싶은 마음 ${x.feel.chase}` : ""}${(x.notes || []).length ? ` · 생각 "${x.notes[x.notes.length - 1].text}"` : ""}`);
    const recent = closedSorted().slice(0, 6);
    for (const x of recent) { const p = realPnl(x); L.push(`최근 청산: ${x.closeDate || x.date} ${x.coin} ${sideName[x.side]} ${p == null ? "" : (p >= 0 ? "+" : "") + p.toFixed(0) + (curOf(x) === "KRW" ? "원" : "달러")}${x.lesson ? ` · 남긴 생각 "${x.lesson}"` : ""}`); }
    const js = st.journal.filter((j) => j.kind !== "shot" && j.kind !== "talk" && j.date >= daysAgo(6)).slice(0, 8);
    for (const j of js) L.push(`일지 ${j.date}${(j.mood || []).length ? ` (${j.mood.join(", ")})` : ""}: ${(j.text || "").replace(/\s+/g, " ").slice(0, 200)}`);
    const past = st.journal.filter((j) => j.kind === "talk" && (!talk || j.id !== talk.id)).slice(0, 2);
    for (const j of past) L.push(`지난 상담 ${j.date} 일부: ${(j.text || "").replace(/\s+/g, " ").slice(-400)}`);
    return L.join("\n");
  }
  function talkHello() {
    const t = tiltScore();
    if (t.lv === "hot") return "오늘 많이 힘드셨던 것 같아요. 지금 마음을 적고 Claude에서 천천히 이야기해요.";
    if (t.lv === "warm") return "조금 마음이 흔들리는 날 같아요. 지금 어떤 기분인지 적어 볼래요?";
    return "안녕하세요. 오늘 하루, 그리고 매매하면서 어떤 마음이었는지 편하게 이야기해 주세요.";
  }
  function renderTalk() { $("tkLog").innerHTML = `<div class="bub as">${esc(talkHello())}</div>`; }
  $("tkGo").onclick = async () => {
    const feel = $("tkIn").value.trim();
    const text = Counsel.PROMPT + "\n\n사용자 상황 (앱 기록):\n" + talkContext() + "\n\n" + (feel ? "지금 내 마음: " + feel : "상담사로서 먼저 말을 걸어 주세요.");
    copyText(text, "상담 자료를 복사했어요. Claude에 붙여 넣으세요");
    window.open("https://claude.ai/new", "_blank", "noopener");
    if (feel) { // 내가 적은 마음은 일지에도 남김
      await Store.put("journal", { id: "talk_" + Date.now().toString(36), kind: "talk", date: today(), time: nowHM(), mood: [], text: "나: " + feel });
      $("tkIn").value = ""; await loadData();
    }
  };

  // 홈: 팀 소식 (확인할 것이 있을 때만)
  function renderNews() {
    const items = [
      ...riskChecks().map((x) => ({ team: "리스크 매니저", v: "vTRisk", ...x })),
      ...trendNews().map((x) => ({ team: "시장", v: "vMarket", ...x })),
      ...mindChecks().filter((x) => x.lv === "warn").map((x) => ({ team: "심리 코치", v: "vTMind", ...x })),
    ];
    for (const c of Market.COINS) { const k = kimp(c); if (k != null && (k >= 3 || k <= -1)) items.push({ team: "시장", v: "vMarket", text: `${c} 김프 ${pctS(k)}` }); }
    if (st.fng && st.fng.v <= 10) items.unshift({ team: "시장", v: "vMarket", text: `공포·탐욕 지수 ${st.fng.v} · ${st.fng.v <= 5 ? "5 이하 아주 드문 극단 공포" : "10 이하 극단 공포"}` });
    const box = $("hNews");
    box.hidden = !items.length;
    const x = items[0]; // 가장 중요한 것 한 줄만
    box.innerHTML = x ? `<button class="nrow" data-v="${x.v}"><b>⚠ ${x.team}</b><span>${esc(x.text)}${items.length > 1 ? ` <small class="mut">외 ${items.length - 1}건</small>` : ""}</span><i>›</i></button>` : "";
    box.querySelectorAll(".nrow").forEach((b) => b.onclick = () => { lastTab = "vHome"; showView(b.dataset.v); });
  }

  // ---------- 노트 가져오기 · 백업 ----------
  async function importNote(json) {
    let data; try { data = typeof json === "string" ? JSON.parse(json) : json; } catch { throw new Error("형식이 맞지 않아요"); }
    if (data && data.app === "trade-agent") return restore(data);
    const entries = (data && data.entries) || (Array.isArray(data) ? data : null);
    if (!entries) throw new Error("노트 백업이 아니에요");
    const trades = [], journal = [], legacy = [], cash = [];
    for (const e of entries) {
      legacy.push({ id: "note_" + e.id, raw: e });
      if (e.del) continue;
      if (e.wd) {
        const amt = parseFloat(e.amt);
        if (amt > 0) cash.push({ id: "note_" + e.id, src: "note", kind: e.type === "in" ? "in" : "out", venue: e.venue === "업비트" ? "upbit" : "bybit", amount: amt, cur: e.cur || "KRW", rate: +e.rate || 0,
          type: e.type === "in" ? "" : e.kind === "p" ? "principal" : e.kind === "a" ? "auto" : "profit", date: String(e.date), memo: "" });
        continue;
      }
      if (e.nd) { journal.push({ id: "note_" + e.id, src: "note", kind: "diary", date: e.date, time: e.time || "", text: e.text || "", mood: [], img: e.imgPred || null }); continue; }
      if (e.wd || e.pat) continue;
      if (!e.en && !e.why) continue;
      const venue = e.venue === "업비트" ? "upbit" : "bybit";
      const tfMap = { "15분봉": "15m", "1시간": "1h", "4시간": "4h", "일봉": "1d", "주봉": "1w" };
      const closed = !!(e.hit || e.ex || (e.pnl !== "" && e.pnl != null && !isNaN(parseFloat(e.pnl))));
      trades.push({
        id: "note_" + e.id, src: "note", venue, coin: e.sym || "BTC", side: venue === "upbit" ? "buy" : e.dir === "하락" ? "short" : "long",
        tf: tfMap[e.tf] || e.tf || "", date: e.date, time: "", en: +e.en || 0, qty: +e.qty || 0, sl: +e.sl || 0, tp: +e.tp || 0,
        basis: e.basis || [], why: e.why || "", mood: [], moodText: "", trend: e.dtr || "", ses: e.ses || "",
        status: closed ? "closed" : "open", exit: +e.ex || 0, pnl: isNaN(parseFloat(e.pnl)) ? null : parseFloat(e.pnl), fee: +e.fee || 0,
        hit: e.hit || "", lesson: e.lesson || "", closeDate: e.cd || e.date, img: e.imgPred || null, imgRes: e.imgRes || null, rate: +e.rate || 0,
      });
    }
    const had = new Map((await Store.all("trades")).map((t) => [t.id, t]));
    const merged = trades.map((t) => (had.has(t.id) ? Object.assign({}, t, had.get(t.id), { rate: t.rate }) : t));
    await Store.putMany("trades", merged); await Store.putMany("journal", journal); await Store.putMany("legacy", legacy); await Store.putMany("cash", cash);
    if (data.seed || data.seedU) Store.pref.set("noteSeed", { bybit: data.seed, upbit: data.seedU });
    await loadData();
    return `노트에서 매매 ${trades.length}건, 일지 ${journal.length}개, 출금·입금 ${cash.length}건을 가져왔어요.`;
  }
  async function backup() {
    return { app: "trade-agent", v: 1, at: new Date().toISOString(), trades: await Store.all("trades"), journal: await Store.all("journal"), drawings: await Store.all("drawings"), legacy: await Store.all("legacy"), cash: await Store.all("cash"), settings: Object.fromEntries(CFG_KEYS.map((k) => [k, Store.pref.get(k, null)])) };
  }
  async function restore(d) {
    for (const k of ["trades", "journal", "drawings", "legacy", "cash"]) if (d[k]) await Store.putMany(k, d[k]);
    for (const [k, v] of Object.entries(d.settings || {})) if (CFG_KEYS.includes(k) && !cfgEmpty(v) && cfgEmpty(Store.pref.get(k, null))) cfgSet(k, v); // 비어 있는 설정만 백업으로 채움
    await loadData(); await loadDrawings();
    return `백업을 불러왔어요 (매매 ${(d.trades || []).length}건, 일지 ${(d.journal || []).length}개).`;
  }
  $("impFileBtn").onclick = () => $("impFile").click();
  $("impFile").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { $("impMsg").textContent = await importNote(await f.text()); renderAcct(); } catch (x) { $("impMsg").textContent = "불러오지 못했어요: " + x.message; }
    e.target.value = "";
  };
  $("impTextBtn").onclick = () => {
    sheet(`<div class="sh"><h2>백업 텍스트 붙여넣기</h2><button class="ghost" id="shX">닫기</button></div>
      <p class="mut sm" style="margin-top:0">노트 설정 → 데이터 → <b>백업 텍스트 보기</b>에서 전체를 복사해 아래에 붙여 넣으세요.</p>
      <textarea id="impTa" class="anaText" placeholder="여기에 붙여넣기"></textarea>
      <button class="primary" id="impGo" style="width:100%;margin-top:10px;min-height:48px">가져오기</button><div class="err" id="impErr"></div>`);
    $("shX").onclick = closeSheet;
    $("impGo").onclick = async () => {
      try { const m = await importNote($("impTa").value); closeSheet(); $("impMsg").textContent = m; toast(m); renderAcct(); } catch (x) { $("impErr").textContent = "불러오지 못했어요: " + x.message; }
    };
  };
  $("expBtn").onclick = async () => {
    const blob = new Blob([JSON.stringify(await backup())], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `trade-agent-backup-${today()}.json`; a.click();
    toast("백업 파일을 저장했어요");
  };

  // ---------- 폰·PC 동기화 ----------
  let cfgSeeded = false;
  Sync.init(async () => {
    await loadData(); await loadDrawings();
    if ($("vHome").classList.contains("on")) renderHome();
    if ($("vTrade").classList.contains("on")) renderTrades();
    if ($("vJournal").classList.contains("on")) renderJournal();
    if ($("vAcct").classList.contains("on")) renderAcct();
  }, (s, u) => {
    if (u && s.synced && !cfgSeeded) { cfgSeeded = true; cfgSeed(); }
    if (!u) cfgSeeded = false;
    $("syncMsg").innerHTML = u ? `<b>${esc(u.email || "로그인됨")}</b> · ${esc(s.msg)}` : esc(s.msg);
    $("syncErr").textContent = s.err || "";
    const b = $("syncBtn");
    b.disabled = !u && /연결 정보|인터넷/.test(s.msg);
    b.textContent = u ? "로그아웃" : "구글로 로그인";
    b.className = u ? "" : "primary";
  });
  $("syncBtn").onclick = () => (Sync.user ? Sync.logout() : Sync.login());

  // ---------- 바이비트 연결 ----------
  const refreshViews = async () => {
    await loadData();
    if ($("vHome").classList.contains("on")) renderHome();
    if ($("vTrade").classList.contains("on")) renderTrades();
    if ($("vJournal").classList.contains("on")) renderJournal();
    if ($("vAcct").classList.contains("on")) renderAcct();
  };
  function bbView(s, on, live) {
    if (!on) {
      if (!$("bbKey")) {
        $("bbBody").innerHTML = `<p class="mut sm" style="margin-top:0">바이비트에서 만든 <b>읽기 전용</b> 열쇠를 넣으면 매매가 자동으로 기록돼요. 열쇠는 이 기기에만 저장되고 동기화로 올라가지 않아요. (기록은 동기화돼요)</p>
          <label for="bbKey">API Key</label><input id="bbKey" autocomplete="off" spellcheck="false">
          <label for="bbSec">API Secret</label><input id="bbSec" type="text" class="secret" autocomplete="off" data-lpignore="true" spellcheck="false">
          <div class="row"><button class="primary" id="bbGo">연결</button></div>`;
        $("bbGo").onclick = async () => {
          $("bbGo").disabled = true; $("bbErr").textContent = "";
          try { const n = await Bybit.connect($("bbKey").value, $("bbSec").value); toast(`바이비트 연결됨 · 최근 30일 기록 ${n}건 반영`); await refreshViews(); }
          catch (e) { $("bbErr").textContent = e.message; }
          finally { if ($("bbGo")) $("bbGo").disabled = false; }
        };
      }
      $("bbMsg").textContent = s.msg || "";
    } else {
      $("bbBody").innerHTML = `<p style="margin-top:0"><b class="${live ? "up" : ""}">● ${live ? "실시간 연결됨" : "연결됨 (실시간 다시 잇는 중)"}</b></p>
        <div class="row wrap"><button id="bbNow">지금 새로 읽기</button><button id="bbHist">지난 1년 기록 가져오기</button><button class="danger" id="bbOff">연결 끊기</button></div>`;
      $("bbMsg").textContent = s.msg || (s.at ? "마지막 확인 " + new Date(s.at).toTimeString().slice(0, 5) : "");
      $("bbNow").onclick = () => Bybit.refresh(Date.now() - 7 * 864e5).then((n) => toast(n ? `${n}건 반영했어요` : "새 기록이 없어요")).catch(() => {});
      $("bbHist").onclick = async (e) => {
        e.target.disabled = true;
        try { const n = await Bybit.refresh(Date.now() - 365 * 864e5, (p, c) => ($("bbMsg").textContent = `가져오는 중… ${Math.round(p * 100)}% (${c}건)`)); toast(`지난 1년 · ${n}건 반영했어요`); }
        catch {} finally { if (e.target) e.target.disabled = false; }
      };
      $("bbOff").onclick = (e) => {
        if (e.target.dataset.s !== "1") { e.target.dataset.s = "1"; e.target.textContent = "한 번 더 누르면 끊기 (기록은 남아요)"; return; }
        Bybit.disconnect();
      };
    }
    $("bbErr").textContent = s.err || "";
  }
  Bybit.init(bbView, refreshViews);

  // ---------- 업비트 연결 (집 PC) ----------
  function ubView(s, x) {
    const box = $("ubBody");
    if (!x.local) {
      const snap = st.upSnap;
      box.innerHTML = `<p class="mut sm" style="margin:0">업비트는 등록한 IP(집 PC)에서만 연결돼요. 집 PC에서 <b>앱실행.bat</b>로 앱을 켜 두면, 매매·입출금·잔고가 자동으로 들어와 여기에도 보여요.</p>
        <p style="margin:10px 0 0"><b class="${snap && Date.now() - snap.at < 3600e3 ? "up" : ""}">● ${snap ? "마지막으로 받은 시각 " + new Date(snap.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "아직 PC에서 받은 기록이 없어요"}</b></p>`;
      $("ubMsg").textContent = ""; $("ubErr").textContent = ""; return;
    }
    if (!x.server) {
      box.innerHTML = `<p class="mut sm" style="margin:0">업비트를 연결하려면 앱을 <b>앱실행.bat</b>로 다시 켜 주세요. (새 PC 서버가 필요해요)</p>`;
    } else if (!x.configured) {
      if (!$("ubKey")) {
        box.innerHTML = `<p class="mut sm" style="margin-top:0">업비트 Open API의 <b>조회 전용</b> 열쇠를 넣어 주세요. 열쇠는 이 PC 파일에만 저장되고 폰·인터넷으로 올라가지 않아요.</p>
          <label for="ubKey">Access Key</label><input id="ubKey" autocomplete="off" spellcheck="false">
          <label for="ubSec">Secret Key</label><input id="ubSec" type="text" class="secret" autocomplete="off" data-lpignore="true" spellcheck="false">
          <div class="row"><button class="primary" id="ubGo">연결</button></div>`;
        $("ubGo").onclick = async () => {
          $("ubGo").disabled = true; $("ubErr").textContent = "";
          try { const n = await Upbit.connect($("ubKey").value, $("ubSec").value); toast(`업비트 연결됨 · ${n}건 반영`); await refreshViews(); }
          catch (e) { $("ubErr").textContent = e.message; }
          finally { if ($("ubGo")) $("ubGo").disabled = false; }
        };
      }
    } else {
      box.innerHTML = `<p style="margin-top:0"><b class="up">● 연결됨</b> <span class="mut sm">5분마다 자동으로 읽어요 (최근 1년)</span></p>
        <div class="row wrap"><button id="ubNow">지금 새로 읽기</button><button class="danger" id="ubOff">연결 끊기</button></div>`;
      $("ubNow").onclick = () => Upbit.sync().then((n) => toast(n ? `${n}건 반영했어요` : "새 기록이 없어요")).catch(() => {});
      $("ubOff").onclick = (e) => {
        if (e.target.dataset.s !== "1") { e.target.dataset.s = "1"; e.target.textContent = "한 번 더 누르면 끊기 (기록은 남아요)"; return; }
        Upbit.disconnect();
      };
    }
    $("ubMsg").textContent = s.msg || (s.at ? "마지막 확인 " + new Date(s.at).toTimeString().slice(0, 5) : "");
    $("ubErr").textContent = s.err || "";
  }
  Upbit.init(ubView, refreshViews);

  // ---------- 시작 ----------
  (async () => {
    document.body.dataset.v = "vHome";
    await loadData();
    moveManual();
    renderHome();
    let keep = ""; try { keep = sessionStorage.getItem("tab") || ""; } catch {}
    if (keep === "vTrade" || keep === "vJournal") openRec(keep);
    else if (keep === "vMarket") { lastTab = keep; showView(keep); }
    loadFx(); setInterval(loadFx, 6 * 3600e3);
    loadFng(); setInterval(loadFng, 15 * 60e3);
    loadFr3(); setInterval(loadFr3, 5 * 60e3);
    liqStart(); loadLiqH(); setInterval(loadLiqH, 15 * 60e3);
    // 시장 탭을 켜 둔 채로 있어도 고래 vs 개미가 새로 바뀌게
    const whTick = () => { if (!document.hidden && $("vMarket").classList.contains("on")) loadWhale().then(renderWhale); };
    setInterval(whTick, 5 * 60e3); document.addEventListener("visibilitychange", whTick);
    pollUpbit(); setInterval(pollUpbit, 4000);
    await loadChart();
    if (keep === "vChart") { lastTab = keep; showView(keep); }
    setInterval(() => { if (document.hidden) return; if ($("vTrade").classList.contains("on")) renderTrades(); if ($("vAcct").classList.contains("on")) renderAcct(); if ($("vMarket").classList.contains("on")) renderKp(); if ($("vHome").classList.contains("on")) { renderOpen(); renderNews(); } if ($("vTeam").classList.contains("on")) renderTeamList(); if ($("vTRisk").classList.contains("on")) renderRiskLive(); if ($("vTMind").classList.contains("on")) { renderMindNow(); renderTilt(); } }, 3000);
  })();
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => Chart.retheme());
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    // 새 버전이 올라오면 자동으로 받아서 한 번 새로 고침
    const had = !!navigator.serviceWorker.controller;
    let reloaded = false;
    const busy = () => (window.Markup && Markup.isOpen()) || !$("sheet").hidden
      || [...document.querySelectorAll("textarea, input:not([type=checkbox]):not([type=file]):not([type=date])")].some((x) => x.value && x.value.trim() && !x.disabled && !x.readOnly && x.offsetParent);
    let pending = false;
    const doReload = () => { if (!reloaded) { reloaded = true; location.reload(); } };
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (!had) return; if (busy()) { pending = true; toast("새 버전이 있어요 · 앱을 다시 열면 적용돼요"); } else doReload(); });
    document.addEventListener("visibilitychange", () => { if (pending && document.hidden) doReload(); });
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {
      document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
      setInterval(() => reg.update().catch(() => {}), 10 * 60e3);
    }).catch(() => {});
  }
})();
