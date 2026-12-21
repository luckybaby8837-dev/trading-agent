# 앱이 브라우저에서 바로 못 받는 시장 자료를 받아 out/ 에 JSON 으로 저장 (GitHub Actions 가 10분마다 실행)
# - fng.json: 코인마켓캡 공포·탐욕 지수 (hist: 하루 1개 [시각, 값] — 2020~2023-06은 alternative.me, 그 뒤는 코인마켓캡. 차트 공포 구간 표시용)
# - etf.json: 미국 현물 ETF 하루 순유입 (BTC, ETH)
# - liq.json: 전체 거래소 1시간 청산 (BTC, ETH, 7일)
# - okx.json: OKX 상위 5% 트레이더(포지션 규모 기준) 롱:숏 포지션 비율, 전체 계좌 롱:숏 비율 (4시간 단위 약 30일)
import json, os, time, urllib.request

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)

os.makedirs("out", exist_ok=True)
now = int(time.time())
ok = 0

try:
    d = get(f"https://api.coinmarketcap.com/data-api/v3/fear-greed/chart?start=1672531200&end={now}")["data"]["dataList"]
    d = [{"v": int(x["score"]), "t": int(x["timestamp"])} for x in d]
    assert d
    hist = [[x["t"], x["v"]] for x in d]
    # 코인마켓캡 기록(2023-06~) 이전은 alternative.me 지수로 채움 (2020년부터, 차트 공포 구간 표시용)
    try:
        alt = get("https://api.alternative.me/fng/?limit=0&format=json")["data"]
        first = hist[0][0]
        hist = sorted([int(x["timestamp"]), int(x["value"])] for x in alt if 1577836800 <= int(x["timestamp"]) < first) + hist
    except Exception as e:
        print("alternative.me 실패", e)
    json.dump({"src": "coinmarketcap", "v": d[-1]["v"], "t": d[-1]["t"], "list": d[-8:], "hist": hist, "at": now}, open("out/fng.json", "w"))
    ok += 1
except Exception as e:
    print("fng 실패", e)

def okx(path, inst, pages=2):
    rows, end = {}, ""
    for _ in range(pages):
        j = get(f"https://www.okx.com/api/v5/rubik/stat/contracts/{path}?instId={inst}&period=4H&limit=100{'&end=' + end if end else ''}")
        data = j.get("data") or []
        if not data:
            break
        for ts, r in data:
            r = float(r)
            rows[int(ts)] = round(r / (1 + r) * 100, 2)  # 롱:숏 비율 → 롱 %
        end = str(min(int(x[0]) for x in data))
        time.sleep(0.5)
    # OKX 시각은 4시간 묶음의 시작인데 값은 그 묶음의 마지막 값 → 끝나는 시각으로 바꿈. 진행 중인 마지막 묶음은 지금 시각
    ms = int(time.time()) * 1000
    return [{"t": min(t + 4 * 3600 * 1000, ms), "v": rows[t]} for t in sorted(rows)][-180:]

try:
    out = {"src": "okx", "at": now}
    for c in ["BTC", "ETH"]:
        inst = f"{c}-USDT-SWAP"
        out[c] = {"top": okx("long-short-position-ratio-contract-top-trader", inst), "all": okx("long-short-account-ratio-contract", inst)}
        assert out[c]["top"] and out[c]["all"]
    json.dump(out, open("out/okx.json", "w"))
    ok += 1
except Exception as e:
    print("okx 실패", e)

# etf.json: 미국 현물 ETF 하루 순유입 (코인마켓캡, 최근 30일 = 거래일 약 20개)
try:
    out = {"src": "coinmarketcap", "at": now}
    for c in ["BTC", "ETH"]:
        p = get(f"https://api.coinmarketcap.com/data-api/v3/etf/overview/netflow/chart?category={c.lower()}&range=30d")["data"]["points"]
        out[c] = [{"t": int(x["timestamp"]), "v": round(float(x["value"]))} for x in p]
        assert out[c]
    json.dump(out, open("out/etf.json", "w"))
    ok += 1
except Exception as e:
    print("etf 실패", e)

# liq.json: 코인마켓캡 전체 거래소 1시간 청산 금액 (최근 7일, BTC=1, ETH=1027, 달러=2781)
try:
    out = {"src": "coinmarketcap", "at": now}
    for c, cid in [("BTC", 1), ("ETH", 1027)]:
        b = get(f"https://api.coinmarketcap.com/data-api/v3/liquidations/chart?range=7d&coinIds={cid}&convertId=2781")["data"]["bars"]
        out[c] = [{"t": int(x["timestamp"]) * 1000, "l": round(float(x["totalLongs"])), "s": round(float(x["totalShorts"]))} for x in b]
        assert out[c]
    json.dump(out, open("out/liq.json", "w"))
    ok += 1
except Exception as e:
    print("liq 실패", e)

print("저장", os.listdir("out"))
if not ok:
    raise SystemExit(1)
