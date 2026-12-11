import json, statistics as st, detect as D
SETS = [("BTC","1d",86400),("BTC","4h",14400),("BTC","1h",3600),("ETH","1d",86400),("ETH","4h",14400),("ETH","1h",3600)]
ALL = {}
for coin, tf, sec in SETS:
    rows = json.load(open(f"{coin}USDT_{tf}.json"))
    for pid, L in D.find(rows).items():
        for d in L: d["coin"], d["tf"], d["sec"] = coin, tf, sec
        ALL.setdefault(pid, []).extend(L)

def ex(d):
    s = d["s"]; m = -1 if d["mir"] else 1
    a = max(0, d["start"] - 8); e = min(s.n - 1, d["end"] + 6)
    if e - a > 170: return None
    dec = 0 if d["coin"] == "BTC" else 1
    R = lambda v: round(m * v, dec)
    cs = [[R(s.o[i]), R(s.h[i] if m > 0 else s.l[i]), R(s.l[i] if m > 0 else s.h[i]), R(s.c[i]), round(s.v[i])] for i in range(a, e + 1)]
    pts = ([d["p0"]] if d.get("p0") else []) + list(d["pts"])
    P = [[p[0] - a, R(p[1]), n + 1] for n, p in enumerate(pts)]
    b = d["b"]; lines = []
    if "up" in d:
        x1 = d["pts"][0][0]
        lines.append([x1 - a, R(d["up"](x1)), b - a, R(d["up"](b)), ""])
        lines.append([x1 - a, R(d["lo"](x1)), b - a, R(d["lo"](b)), ""])
    else:
        x1 = d["pts"][0][0]
        nm = "핸들선" if "컵" in d["hm"][3] else "넥라인"
        lines.append([x1 - a, R(d["line"](x1)), min(e, b + 3) - a, R(d["line"](min(e, b + 3))), nm])
    hm = d["hm"]
    return dict(coin=d["coin"], tf=d["tf"], t0=s.t[a], sec=d["sec"], c=cs, p=P, l=lines, b=[b - a, R(d["lvl"])],
                T=R(d["T"]), F=R(d["fail"]), h=[hm[0] - a, R(hm[1]), R(hm[2]), hm[3]], res=d["res"], end=d["end"] - a,
                dir=("down" if d["mir"] else "up"))

OUT = {"made": "2026-12-11", "src": "Binance BTCUSDT·ETHUSDT 1시간·4시간·일봉 (2017-08~2026-12)", "p": {}}
order = [("BTC","1d"),("BTC","4h"),("ETH","1d"),("ETH","4h"),("BTC","1h"),("ETH","1h")]
for pid, L in ALL.items():
    done = [d for d in L if d["res"] in ("ok","fail")]
    ok = [d for d in L if d["res"] == "ok"]
    tf = {}
    for k in ("1d","4h","1h"):
        X = [d for d in done if d["tf"] == k]
        tf[k] = [len(X), sum(d["res"] == "ok" for d in X)]
    stt = dict(n=len(done), ok=len(ok), tf=tf,
               tgt=round(st.median([d["h"] / abs(d["lvl"]) * 100 for d in done]), 1) if done else None,
               bars=round(st.median([d["end"] - d["b"] for d in ok])) if ok else None)
    exs = {}
    for want in ("ok", "fail"):
        for key in order:
            C = [d for d in L if d["res"] == want and (d["coin"], d["tf"]) == key]
            C.sort(key=lambda d: -d["q"])
            got = next((x for x in map(ex, C) if x), None)
            if got: exs[want] = got; break
    OUT["p"][pid] = dict(st=stt, ex=exs)
    print(pid, stt, {k: (v["coin"], v["tf"]) for k, v in exs.items()})
# 방향 모름 패턴은 방향별로도
json.dump(OUT, open("patdata.json", "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
import os; print(os.path.getsize("patdata.json"))
