import json, urllib.request, sys
def fetch(sym, iv):
    out=[]; t=1500000000000
    while True:
        u=f"https://api.binance.com/api/v3/klines?symbol={sym}&interval={iv}&startTime={t}&limit=1000"
        d=json.load(urllib.request.urlopen(u))
        if not d: break
        out+=d; t=d[-1][0]+1
        if len(d)<1000: break
    out=out[:-1]  # 마감 안 된 마지막 캔들 제외
    return [[r[0]//1000,float(r[1]),float(r[2]),float(r[3]),float(r[4]),float(r[5])] for r in out]
for s in ["BTCUSDT","ETHUSDT"]:
    for iv in ["1h"]:
        d=fetch(s,iv); json.dump(d,open(f"{s}_{iv}.json","w")); print(s,iv,len(d))
