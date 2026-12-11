# 트레이딩뷰 차트 패턴 규칙(피벗 5/5, 종가 돌파, 목표/실패)으로 과거 캔들에서 패턴 찾기
import json, statistics, sys
K = 5

class S:
    def __init__(s, rows, mir):
        m = -1 if mir else 1
        s.mir = mir
        s.t = [r[0] for r in rows]; s.n = len(rows)
        s.o = [m * r[1] for r in rows]; s.c = [m * r[4] for r in rows]; s.v = [r[5] for r in rows]
        s.h = [m * (r[3] if mir else r[2]) for r in rows]; s.l = [m * (r[2] if mir else r[3]) for r in rows]
        tr = [s.h[0] - s.l[0]] + [max(s.h[i], s.c[i-1]) - min(s.l[i], s.c[i-1]) for i in range(1, s.n)]
        s.atr = []; acc = 0
        for i, x in enumerate(tr):
            acc += x
            if i >= 14: acc -= tr[i-14]
            s.atr.append(acc / min(i+1, 14))
        s.z = zig(s)

def zig(s):
    P = []
    for i in range(K, s.n - K):
        hi = s.h[i] >= max(s.h[i-K:i+K+1]) and s.h[i] > max(s.h[i-K:i])
        lo = s.l[i] <= min(s.l[i-K:i+K+1]) and s.l[i] < min(s.l[i-K:i])
        if hi: P.append((i, s.h[i], 1))
        if lo: P.append((i, s.l[i], -1))
    Z = []
    for p in P:
        if Z and Z[-1][2] == p[2]:
            if (p[2] == 1 and p[1] > Z[-1][1]) or (p[2] == -1 and p[1] < Z[-1][1]): Z[-1] = p
        elif Z and Z[-1][0] == p[0]:
            continue
        else: Z.append(p)
    return Z

def line(a, b):
    i1, p1, i2, p2 = a[0], a[1], b[0], b[1]
    k = (p2 - p1) / (i2 - i1)
    return lambda i: p1 + k * (i - i1)

def inside(s, a, b, up, lo, tol):
    for i in range(a, b + 1):
        w = up(i) - lo(i)
        if w <= 0: return False
        if s.c[i] > up(i) + tol * w or s.c[i] < lo(i) - tol * w: return False
    return True

def run(s, d):
    """d: 후보. 위로 돌파만 봄(하락형은 뒤집은 데이터)."""
    lf, i0, wait = d["line"], d["i0"], d["wait"]
    b = None
    for i in range(i0, min(s.n, i0 + wait)):
        if d["pre"](i): return None
        if s.c[i] > lf(i): b = i; break
    if b is None: return None
    lvl = lf(b); T = lvl + d["h"]; F = d["fail"]; hor = d.get("hor", 250)
    res, j2, best = "timeout", None, s.h[b]
    for j in range(b, min(s.n, b + hor)):
        best = max(best, s.h[j])
        if s.h[j] >= T: res, j2 = "ok", j; break
        if s.c[j] < F: res, j2 = "fail", j; break
    else:
        if b + hor > s.n: res = "open"
        j2 = min(s.n, b + hor) - 1
    return dict(b=b, lvl=lvl, T=T, res=res, end=j2, mfe=(best - s.c[b]) / abs(s.c[b]))

def prior(s, k, need):
    """앞 추세: 이 피벗 앞의 반대 피벗까지 움직임 >= need"""
    if k < 1: return False
    return abs(s.z[k-1][1] - s.z[k][1]) >= need

# ---------- 바닥형(상승 쪽) 감지기. 하락형은 뒤집은 데이터로 ----------
def double(s):
    Z = s.z; out = []
    for k in range(len(Z) - 2):
        a, m, b = Z[k], Z[k+1], Z[k+2]
        if a[2] != -1: continue
        h = m[1] - min(a[1], b[1])
        if h < 3 * s.atr[m[0]] or b[0] - a[0] < 10: continue
        if abs(a[1] - b[1]) > 0.15 * h: continue
        if not prior(s, k, h): continue
        out.append(dict(pts=[a, m, b], lines=[(a[0], m[1], None, m[1], "넥라인")], line=lambda i, v=m[1]: v,
            i0=b[0] + 1, wait=max(10, b[0] - a[0]), pre=lambda i, f=b[1]: s.c[i] < f, h=h, fail=b[1],
            hm=(m[0], min(a[1], b[1]), m[1], "높이"), q=1 - abs(a[1] - b[1]) / (0.15 * h), start=Z[k-1][0], p0=Z[k-1]))
    return out

def triple(s):
    Z = s.z; out = []
    for k in range(len(Z) - 4):
        a, m1, b, m2, c = Z[k:k+5]
        if a[2] != -1: continue
        lows = [a[1], b[1], c[1]]; neck = max(m1[1], m2[1]); h = neck - min(lows)
        if h < 3 * s.atr[m2[0]]: continue
        if max(lows) - min(lows) > 0.2 * h or abs(m1[1] - m2[1]) > 0.35 * h: continue
        if not prior(s, k, h): continue
        out.append(dict(pts=[a, m1, b, m2, c], lines=[(a[0], neck, None, neck, "넥라인")], line=lambda i, v=neck: v,
            i0=c[0] + 1, wait=max(10, (c[0] - a[0]) // 2), pre=lambda i, f=c[1]: s.c[i] < f, h=h, fail=c[1],
            hm=((m1[0] + m2[0]) // 2, min(lows), neck, "높이"), q=1 - (max(lows) - min(lows)) / (0.2 * h), start=Z[k-1][0], p0=Z[k-1]))
    return out

def ihs(s):
    Z = s.z; out = []
    for k in range(len(Z) - 4):
        a, m1, hd, m2, c = Z[k:k+5]
        if a[2] != -1: continue
        nl = line((m1[0], m1[1]), (m2[0], m2[1]))
        h = nl(hd[0]) - hd[1]
        if h < 3 * s.atr[hd[0]]: continue
        sh = min(a[1], c[1]) - hd[1]
        if sh < 0.2 * h: continue                       # 머리가 어깨보다 확실히 낮음
        if abs(a[1] - c[1]) > 0.3 * h: continue          # 두 어깨 비슷
        if abs(m1[1] - m2[1]) > 0.5 * h: continue        # 넥라인 기울기 제한
        if nl(a[0]) - a[1] < 0.3 * h or nl(c[0]) - c[1] < 0.3 * h: continue
        if not prior(s, k, 0.8 * h): continue
        out.append(dict(pts=[a, m1, hd, m2, c], lines=[(a[0], nl(a[0]), None, None, "넥라인")], line=nl,
            i0=c[0] + 1, wait=max(10, (c[0] - a[0]) // 2), pre=lambda i, f=c[1]: s.c[i] < f, h=h, fail=c[1],
            hm=(hd[0], hd[1], nl(hd[0]), "머리 높이"), q=1 - abs(a[1] - c[1]) / (0.3 * h), start=Z[k-1][0], p0=Z[k-1]))
    return out

def fwedge(s):
    Z = s.z; out = []
    for k in range(len(Z) - 3):
        h1, l1, h2, l2 = Z[k:k+4]
        if h1[2] != 1: continue
        if not (h2[1] < h1[1] and l2[1] < l1[1]): continue
        up = line(h1, h2); lo = line(l1, l2)
        ku = (h2[1] - h1[1]) / (h2[0] - h1[0]); kl = (l2[1] - l1[1]) / (l2[0] - l1[0])
        if not (ku < kl < 0): continue                   # 둘 다 내려가고 윗선이 더 가파름 (좁아짐)
        w0 = up(h1[0]) - lo(h1[0]); w1 = up(l2[0]) - lo(l2[0])
        if w0 < 3 * s.atr[l2[0]] or w1 > 0.7 * w0 or w1 <= 0: continue
        if not inside(s, h1[0], l2[0], up, lo, 0.1): continue
        apex = h1[0] + w0 / (kl - ku)
        out.append(dict(pts=[h1, l1, h2, l2], lines=[(h1[0], None, None, None, ""), (h1[0], None, None, None, "")], up=up, lo=lo,
            line=up, i0=l2[0] + 1, wait=max(5, int(apex) - l2[0]), pre=lambda i, lo=lo: s.c[i] < lo(i), h=w0, fail=l2[1],
            hm=(h1[0], lo(h1[0]), up(h1[0]), "시작 폭"), q=1 - abs(w0 - (h1[1] - l1[1])) / w0 - 0.3 * w1 / w0, start=h1[0]))
    return out

def poles(s, k):
    """Z[k] = 깃대 끝 고점. 깃대 시작 = Z[k-1]"""
    Z = s.z
    if k < 1 or Z[k][2] != 1: return None
    p0, p1 = Z[k-1], Z[k]
    ph = p1[1] - p0[1]; pb = p1[0] - p0[0]
    if pb > 30 or ph < 5 * s.atr[p0[0]]: return None
    return p0, p1, ph, pb

def flag(s):
    Z = s.z; out = []
    for k in range(1, len(Z) - 3):
        P = poles(s, k)
        if not P: continue
        p0, h1, ph, pb = P
        l1, h2, l2 = Z[k+1:k+4]
        if not (h2[1] < h1[1] and l2[1] < l1[1]): continue
        up = line(h1, h2); lo = line(l1, l2)
        w0 = up(l1[0]) - lo(l1[0]); w1 = up(l2[0]) - lo(l2[0])
        if w0 <= 0 or not (0.7 <= w1 / w0 <= 1.3): continue           # 평행
        if h1[1] - min(l1[1], l2[1]) > 0.5 * ph: continue            # 최대 되돌림 50%
        if l2[0] - h1[0] > 3 * pb + 10: continue
        if not inside(s, h1[0], l2[0], up, lo, 0.15): continue
        out.append(dict(pts=[h1, l1, h2, l2], lines=[], up=up, lo=lo, line=up, i0=l2[0] + 1, wait=max(5, (l2[0] - h1[0]) // 2),
            pre=lambda i, f=l2[1]: s.c[i] < f, h=ph, fail=l2[1], hm=(p0[0], p0[1], h1[1], "깃대"), pole=p0,
            q=1 - abs(1 - w1 / w0) / 0.3, start=p0[0]))
    return out

def pennant(s):
    Z = s.z; out = []
    for k in range(1, len(Z) - 3):
        P = poles(s, k)
        if not P: continue
        p0, h1, ph, pb = P
        l1, h2, l2 = Z[k+1:k+4]
        if not (h2[1] < h1[1] and l2[1] > l1[1]): continue
        up = line(h1, h2); lo = line(l1, l2)
        w0 = up(l1[0]) - lo(l1[0]); w1 = up(l2[0]) - lo(l2[0])
        if w0 <= 0 or w1 <= 0 or w1 > 0.75 * w0: continue
        if h1[1] - l1[1] > 0.5 * ph: continue
        if l2[0] - h1[0] > 3 * pb + 10: continue
        if not inside(s, h1[0], l2[0], up, lo, 0.15): continue
        ku = (h2[1] - h1[1]) / (h2[0] - h1[0]); kl = (l2[1] - l1[1]) / (l2[0] - l1[0])
        apex = l1[0] + w0 / (ku - kl)
        out.append(dict(pts=[h1, l1, h2, l2], lines=[], up=up, lo=lo, line=up, i0=l2[0] + 1, wait=max(3, int(apex) - l2[0]),
            pre=lambda i, lo=lo: s.c[i] < lo(i), h=ph, fail=l2[1], hm=(p0[0], p0[1], h1[1], "깃대"), pole=p0,
            q=1 - w1 / w0, start=p0[0]))
    return out

def cup(s):
    Z = s.z; out = []
    for k in range(1, len(Z) - 1):
        r1 = Z[k]
        if r1[2] != 1: continue
        for k2 in range(k + 2, min(len(Z) - 1, k + 12), 2):
            r2 = Z[k2]
            mids = Z[k+1:k2]
            if any(p[2] == 1 and p[1] > min(r1[1], r2[1]) for p in mids): break
            span = r2[0] - r1[0]
            if span < 20 or span > 160: continue
            bi = min(range(r1[0], r2[0] + 1), key=lambda i: s.l[i]); B = s.l[bi]
            dep = min(r1[1], r2[1]) - B
            if dep < 4 * s.atr[bi] or abs(r1[1] - r2[1]) > 0.1 * dep: continue
            if not (0.3 <= (bi - r1[0]) / span <= 0.7): continue
            # 둥근 바닥: 가운데 1/3 종가 평균이 깊이 아래 40% 안
            a3, b3 = r1[0] + span // 3, r2[0] - span // 3
            if statistics.mean(s.c[a3:b3+1]) > B + 0.4 * dep: continue
            if not prior(s, k, 0.5 * dep): continue
            hl = Z[k2 + 1]
            if hl[2] != -1: continue
            hb = hl[0] - r2[0]
            if r2[1] - hl[1] > 0.5 * dep or hb >= span or hb < 2: continue
            out.append(dict(pts=[r1, (bi, B, -1), r2, hl], lines=[], line=lambda i, v=r2[1]: v, i0=hl[0] + 1,
                wait=max(3, span - hb), pre=lambda i, f=r2[1] - 0.5 * dep: s.c[i] < f, h=dep, fail=hl[1],
                hm=(bi, B, min(r1[1], r2[1]), "컵 깊이"), q=sum(1 for i in range(r1[0], r2[0] + 1) if s.c[i] < B + 0.5 * dep) / span, start=r1[0]))
            break
    return out

def tri(s):
    Z = s.z; out = []
    for k in range(len(Z) - 3):
        a, b, c, d = Z[k:k+4]
        hs_ = [p for p in (a, b, c, d) if p[2] == 1]; ls_ = [p for p in (a, b, c, d) if p[2] == -1]
        if not (hs_[1][1] < hs_[0][1] and ls_[1][1] > ls_[0][1]): continue
        up = line(hs_[0], hs_[1]); lo = line(ls_[0], ls_[1])
        w0 = up(a[0]) - lo(a[0]); w1 = up(d[0]) - lo(d[0])
        if w0 < 3 * s.atr[d[0]] or w1 <= 0 or w1 > 0.7 * w0: continue
        if not inside(s, a[0], d[0], up, lo, 0.1): continue
        ku = (hs_[1][1] - hs_[0][1]) / (hs_[1][0] - hs_[0][0]); kl = (ls_[1][1] - ls_[0][1]) / (ls_[1][0] - ls_[0][0])
        apex = a[0] + w0 / (kl - ku)
        out.append(dict(pts=[a, b, c, d], lines=[], up=up, lo=lo, line=up, i0=d[0] + 1, wait=max(3, int(apex) - d[0]),
            pre=lambda i, lo=lo: s.c[i] < lo(i), h=w0, fail=ls_[1][1], hm=(a[0], lo(a[0]), up(a[0]), "시작 폭"),
            q=1 - abs(w0 - abs(a[1] - b[1])) / w0 - 0.3 * w1 / w0, start=a[0], both=1))
    return out

def rect(s):
    Z = s.z; out = []
    for k in range(len(Z) - 3):
        pts = Z[k:k+4]
        hs_ = [p[1] for p in pts if p[2] == 1]; ls_ = [p[1] for p in pts if p[2] == -1]
        top, bot = max(hs_), min(ls_); h = top - bot
        if h < 3 * s.atr[pts[-1][0]]: continue
        if max(hs_) - min(hs_) > 0.1 * h or max(ls_) - min(ls_) > 0.1 * h: continue
        if pts[-1][0] - pts[0][0] < 15: continue
        up = lambda i, v=top: v; lo = lambda i, v=bot: v
        if not inside(s, pts[0][0], pts[-1][0], up, lo, 0.05): continue
        last_lo = [p for p in pts if p[2] == -1][-1]
        out.append(dict(pts=pts, lines=[], up=up, lo=lo, line=up, i0=pts[-1][0] + 1, wait=max(10, pts[-1][0] - pts[0][0]),
            pre=lambda i, f=bot: s.c[i] < f, h=h, fail=last_lo[1], hm=((pts[1][0] + pts[2][0]) // 2, bot, top, "박스 높이"),
            q=1 - (max(hs_) - min(hs_) + max(ls_) - min(ls_)) / (0.2 * h), start=pts[0][0], both=1))
    return out

# id: (감지기, 뒤집기)
DEF = {"dbot": (double, 0), "dtop": (double, 1), "tbot": (triple, 0), "ttop": (triple, 1), "ihs": (ihs, 0), "hs": (ihs, 1),
       "fwedge": (fwedge, 0), "rwedge": (fwedge, 1), "bflag": (flag, 0), "sflag": (flag, 1), "bpen": (pennant, 0), "spen": (pennant, 1),
       "cup": (cup, 0), "icup": (cup, 1), "tri": (tri, None), "rect": (rect, None)}

def find(rows):
    SS = {0: S(rows, False), 1: S(rows, True)}
    found = {}
    for pid, (fn, mir) in DEF.items():
        res = []; seen = set()
        for m in ([0, 1] if mir is None else [mir]):
            s = SS[m]
            for d in fn(s):
                r = run(s, d)
                if not r or r["b"] in seen: continue
                seen.add(r["b"]); d.update(r); d["mir"] = m; d["s"] = s
                res.append(d)
        found[pid] = res
    return found

if __name__ == "__main__":
    for f in sys.argv[1:]:
        rows = json.load(open(f))
        fd = find(rows)
        print(f)
        for pid, L in fd.items():
            c = {x: sum(1 for d in L if d["res"] == x) for x in ("ok", "fail", "timeout", "open")}
            done = c["ok"] + c["fail"]
            print(f"  {pid:7s} n={len(L):3d} ok={c['ok']:3d} fail={c['fail']:3d} to={c['timeout']:2d} open={c['open']}  rate={100*c['ok']/done if done else 0:.0f}%")
