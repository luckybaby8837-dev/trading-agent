// 패턴 도감 (2026-12-11 사용자 요청)
// 차트 패턴 16개 = 트레이딩뷰 "All Chart Patterns" 규칙(모양 · 완성 · 목표 · 실패 · 설정)을 그대로 정리
// 그림은 모두 코드로 그림 (캔들+거래량). 실제 예시·도달률은 js/patdata.json (과거 캔들에서 미리 계산). 참고용 설명일 뿐, 매매 신호가 아님
const Patterns = (() => {
  // ---------- 차트 패턴 그림 ----------
  // 좌표: x 0~100(시간), y = 가격(위가 큼, 화면에 맞게 자동 확대)
  // p: 가격 흐름 [x, y, 번호]  l: 보조선 [x1,y1,x2,y2,이름]  b: 돌파점  h: 높이 재는 화살표 [x, y1, y2, 이름]
  // t: 목표 화살표 [x, 시작, 끝]  t2: 반대쪽 목표(방향 모름 패턴)  f: 실패선 [시작 x, y]
  const G = {
    flag: { p: [[4, 34], [30, 72, 1], [38, 60, 2], [46, 68, 3], [54, 56, 4], [61.5, 64.1], [70, 74], [76, 70], [92, 100]], l: [[30, 72, 70, 62], [38, 60, 70, 52]], b: [61.5, 64.1], h: [24, 34, 72, "깃대"], t: [88, 64.1, 102.1], f: [54, 56] },
    pennant: { p: [[4, 34], [30, 72, 1], [38, 58, 2], [46, 68, 3], [54, 62, 4], [57.2, 65.2], [64, 72], [70, 69], [92, 104]], l: [[30, 72, 62, 64], [38, 58, 62, 64]], b: [57.2, 65.2], h: [24, 34, 72, "깃대"], t: [88, 65.2, 103.2], f: [54, 62] },
    double: { p: [[4, 82, 1], [26, 30, 2], [46, 58, 3], [66, 31, 4], [75.7, 58], [80, 70], [85, 64], [97, 90]], l: [[16, 58, 100, 58, "넥라인"]], b: [75.7, 58], h: [56, 31, 58, "높이"], t: [92, 58, 86], f: [66, 31] },
    triple: { p: [[3, 84, 1], [18, 32, 2], [30, 56, 3], [44, 31, 4], [58, 54, 5], [72, 32, 6], [80.5, 56], [84, 66], [88, 62], [97, 86]], l: [[12, 56, 100, 56, "넥라인"]], b: [80.5, 56], h: [51, 31, 56, "높이"], t: [93, 56, 81], f: [72, 32] },
    hs: { p: [[3, 86, 1], [16, 42, 2], [28, 62, 3], [44, 22, 4], [60, 64, 5], [72, 44, 6], [80.5, 65.3], [84, 74], [88, 70], [97, 100]], l: [[10, 60.9, 100, 66.5, "넥라인"]], b: [80.5, 65.3], h: [44, 22, 63, "머리 높이"], t: [93, 65.3, 106.3], f: [72, 44] },
    wedge: { p: [[6, 85, 1], [20, 55, 2], [36, 68, 3], [50, 46, 4], [57, 56], [64, 66], [69, 62], [92, 86]], l: [[6, 85, 66, 51], [6, 59.2, 66, 41.2]], b: [57, 56], h: [4, 59.2, 85, "시작 폭"], t: [88, 56, 81.8], f: [50, 46] },
    cup: { p: [[0, 44], [12, 80, 1], [18, 62], [24, 50], [30, 43], [36, 40, 2], [42, 43], [48, 50], [54, 62], [60, 79, 3], [68, 70, 4], [72, 74], [76, 69], [77.5, 71.7], [84, 84], [96, 110]], l: [[12, 80, 60, 79], [60, 79, 80, 70.7, "핸들선"]], b: [77.5, 71.7], h: [36, 40, 80, "컵 깊이"], t: [92, 71.7, 111.7], f: [68, 66] },
    tri: { p: [[0, 60], [10, 84, 1], [24, 48, 2], [38, 76, 3], [52, 56, 4], [60, 69.7], [66, 80], [71, 76], [92, 108]], l: [[10, 84, 80, 64], [10, 44, 80, 64]], b: [60, 69.7], h: [6, 44, 84, "시작 폭"], t: [88, 69.7, 109.7], t2: [76, 58.3, 18.3], f: [52, 56] },
    rect: { p: [[0, 62], [10, 78, 1], [22, 50, 2], [36, 78, 3], [50, 50, 4], [64, 78, 5], [70, 70], [74, 78], [80, 90], [86, 86], [96, 108]], l: [[6, 78, 100, 78], [6, 50, 100, 50]], b: [74, 78], h: [43, 50, 78, "박스 높이"], t: [92, 78, 106], t2: [84, 50, 22], f: [50, 50] },
  };
  const flip = (g) => {
    const F = (y) => 100 - y, o = {};
    o.p = g.p.map(([x, y, n]) => [x, F(y), n]);
    o.l = g.l.map(([a, b, c, d, n]) => [a, F(b), c, F(d), n]);
    o.b = [g.b[0], F(g.b[1])];
    o.h = [g.h[0], F(g.h[1]), F(g.h[2]), g.h[3]];
    o.t = [g.t[0], F(g.t[1]), F(g.t[2])];
    if (g.t2) o.t2 = [g.t2[0], F(g.t2[1]), F(g.t2[2])];
    o.f = [g.f[0], F(g.f[1])];
    return o;
  };

  // ---------- 차트 패턴 16개 ----------
  // ty: 반전형/지속형/방향 모름, s: up/down/mid, g: 그림, m: 모양, c: 완성, tg: 목표, x: 실패, set: 트레이딩뷰 설정
  const CHART = [
    { id: "dbot", n: "쌍바닥", en: "Double Bottom", ty: "반전형", s: "up", g: G.double,
      m: "비슷한 깊이의 저점 두 개(②④) 사이에 고점(③)이 있는 W 모양이에요. ③을 지나는 수평선이 넥라인이고, ①은 앞의 하락이 시작된 곳이에요.",
      c: "두 번째 저점(④) 뒤에 종가가 넥라인 위에서 마감하면 완성.",
      tg: "저점에서 넥라인까지 높이만큼, 넥라인 위로.",
      x: "목표에 닿기 전에 두 번째 저점(④) 아래로 내려가면 실패.",
      set: ["추세 높이: 앞의 하락이 패턴 높이의 몇 % 이상이어야 하는지", "두 번째 바닥: 첫 바닥보다 높게 / 낮게 / 둘 다", "허용 편차: 두 저점 깊이 차이를 얼마까지 같다고 볼지"] },
    { id: "dtop", n: "쌍봉", en: "Double Top", ty: "반전형", s: "down", g: flip(G.double),
      m: "비슷한 높이의 고점 두 개(②④) 사이에 저점(③)이 있는 M 모양이에요. ③을 지나는 수평선이 넥라인이고, ①은 앞의 상승이 시작된 곳이에요.",
      c: "두 번째 고점(④) 뒤에 종가가 넥라인 아래에서 마감하면 완성.",
      tg: "고점에서 넥라인까지 높이만큼, 넥라인 아래로.",
      x: "목표에 닿기 전에 두 번째 고점(④) 위로 올라가면 실패.",
      set: ["추세 높이: 앞의 상승이 패턴 높이의 몇 % 이상이어야 하는지", "두 번째 고점: 첫 고점보다 높게 / 낮게 / 둘 다", "허용 편차: 두 고점 높이 차이를 얼마까지 같다고 볼지"] },
    { id: "tbot", n: "삼중 바닥", en: "Triple Bottom", ty: "반전형", s: "up", g: G.triple,
      m: "비슷한 깊이의 저점 세 개(②④⑥)와 그 사이 고점 두 개(③⑤). 넥라인은 ③⑤ 중 더 높은 고점에 그은 수평선이에요.",
      c: "세 번째 저점(⑥) 뒤에 종가가 넥라인 위에서 마감하면 완성.",
      tg: "저점에서 넥라인까지 높이만큼, 넥라인 위로.",
      x: "목표에 닿기 전에 마지막 저점(⑥) 아래로 내려가면 실패.",
      set: ["추세 높이: 앞의 하락이 패턴 높이의 몇 % 이상인지", "바닥 허용치: 세 저점 깊이 차이", "중간 고점 허용치: ③⑤ 높이 차이"] },
    { id: "ttop", n: "삼봉", en: "Triple Top", ty: "반전형", s: "down", g: flip(G.triple),
      m: "비슷한 높이의 고점 세 개(②④⑥)와 그 사이 저점 두 개(③⑤). 넥라인은 ③⑤ 중 더 낮은 저점에 그은 수평선이에요.",
      c: "세 번째 고점(⑥) 뒤에 종가가 넥라인 아래에서 마감하면 완성.",
      tg: "고점에서 넥라인까지 높이만큼, 넥라인 아래로.",
      x: "목표에 닿기 전에 마지막 고점(⑥) 위로 올라가면 실패.",
      set: ["추세 높이: 앞의 상승이 패턴 높이의 몇 % 이상인지", "고점 허용치: 세 고점 높이 차이", "중간 저점 허용치: ③⑤ 깊이 차이"] },
    { id: "ihs", n: "역헤드앤숄더", en: "Inverse Head And Shoulders", ty: "반전형", s: "up", g: G.hs,
      m: "왼쪽 어깨(②) → 더 깊은 머리(④) → 오른쪽 어깨(⑥). 두 어깨는 비슷하고 머리보다 높아요. 사이 고점 ③⑤를 이은 선이 넥라인이고, 기울어도 돼요.",
      c: "오른쪽 어깨(⑥) 뒤에 종가가 넥라인 위에서 마감하면 완성.",
      tg: "머리에서 넥라인까지 높이만큼, 넥라인 위로.",
      x: "목표에 닿기 전에 오른쪽 어깨(⑥) 아래로 내려가면 실패.",
      set: ["추세 높이: 앞의 하락이 머리 높이의 몇 % 이상인지"] },
    { id: "hs", n: "헤드앤숄더", en: "Head And Shoulders", ty: "반전형", s: "down", g: flip(G.hs),
      m: "왼쪽 어깨(②) → 더 높은 머리(④) → 오른쪽 어깨(⑥). 두 어깨는 비슷하고 머리보다 낮아요. 사이 저점 ③⑤를 이은 선이 넥라인이고, 기울어도 돼요.",
      c: "오른쪽 어깨(⑥) 뒤에 종가가 넥라인 아래에서 마감하면 완성.",
      tg: "머리에서 넥라인까지 높이만큼, 넥라인 아래로.",
      x: "목표에 닿기 전에 오른쪽 어깨(⑥) 위로 올라가면 실패.",
      set: ["추세 높이: 앞의 상승이 머리 높이의 몇 % 이상인지"] },
    { id: "fwedge", n: "하락 쐐기", en: "Falling Wedge", ty: "반전형", s: "up", g: G.wedge,
      m: "두 선이 모두 아래로 기울면서 점점 좁아져요. ①③이 윗선, ②④가 아랫선. 내리는 힘이 약해지는 모양이라 위로 뚫리는 걸 기대해요. ①~④ 사이에 종가가 선 밖으로 나가면 안 돼요.",
      c: "종가가 윗선 위에서 마감하면 돌파.",
      tg: "쐐기 시작 부분 폭만큼, 돌파 지점에서 위로.",
      x: "돌파 뒤 목표 전에 아랫선의 가장 낮은 점(④) 아래로 가거나, 아랫선이 깨지면 실패.",
      set: ["시작/끝 폭 비율: 끝 폭이 시작 폭보다 최소 몇 % 좁아야 하는지"] },
    { id: "rwedge", n: "상승 쐐기", en: "Rising Wedge", ty: "반전형", s: "down", g: flip(G.wedge),
      m: "두 선이 모두 위로 기울면서 점점 좁아져요. ①③이 아랫선, ②④가 윗선. 오르는 힘이 약해지는 모양이라 아래로 깨지는 걸 기대해요. ①~④ 사이에 종가가 선 밖으로 나가면 안 돼요.",
      c: "종가가 아랫선 아래에서 마감하면 돌파.",
      tg: "쐐기 시작 부분 폭만큼, 돌파 지점에서 아래로.",
      x: "돌파 뒤 목표 전에 윗선의 가장 높은 점(④) 위로 가거나, 윗선이 뚫리면 실패.",
      set: ["시작/끝 폭 비율: 끝 폭이 시작 폭보다 최소 몇 % 좁아야 하는지"] },
    { id: "bflag", n: "상승 깃발", en: "Bullish Flag", ty: "지속형", s: "up", g: G.flag,
      m: "크게 오른 구간(깃대) 뒤에, 살짝 아래로 기운 평행 채널(깃발)이 생겨요. ①은 깃대 끝, ③은 채널 윗선, ②④는 채널 아랫선에 닿는 점. 채널 안에서는 종가가 선 밖으로 안 나가요.",
      c: "종가가 깃발 윗선 위에서 마감하면 돌파.",
      tg: "깃대 높이만큼, 돌파 지점에서 위로.",
      x: "돌파 뒤 목표 전에 깃발 안 가장 낮은 저점(④) 아래로 가거나, 아랫선이 깨지면 실패. 깃발이 깃대를 너무 많이 되돌려도 실패.",
      set: ["허용 편차: 점들이 평행선에서 벗어나도 되는 정도 (채널 폭 대비 %)", "최대 되돌림: 깃발이 깃대를 얼마까지 되돌려도 되는지 (깃대 대비 %)"] },
    { id: "sflag", n: "하락 깃발", en: "Bearish Flag", ty: "지속형", s: "down", g: flip(G.flag),
      m: "크게 내린 구간(깃대) 뒤에, 살짝 위로 기운 평행 채널(깃발)이 생겨요. ①은 깃대 끝, ③은 채널 아랫선, ②④는 채널 윗선에 닿는 점. 채널 안에서는 종가가 선 밖으로 안 나가요.",
      c: "종가가 깃발 아랫선 아래에서 마감하면 돌파.",
      tg: "깃대 높이만큼, 돌파 지점에서 아래로.",
      x: "돌파 뒤 목표 전에 깃발 안 가장 높은 고점(④) 위로 가거나, 윗선이 뚫리면 실패. 깃발이 깃대를 너무 많이 되돌려도 실패.",
      set: ["허용 편차: 점들이 평행선에서 벗어나도 되는 정도 (채널 폭 대비 %)", "최대 되돌림: 깃발이 깃대를 얼마까지 되돌려도 되는지 (깃대 대비 %)"] },
    { id: "bpen", n: "상승 페넌트", en: "Bullish Pennant", ty: "지속형", s: "up", g: G.pennant,
      m: "크게 오른 구간(깃대) 뒤에 위아래 선이 모이는 작은 삼각형(페넌트)이 생겨요. 깃발과 달리 두 선이 좁아져요. 페넌트 안에서는 종가가 선 밖으로 안 나가요.",
      c: "종가가 페넌트 윗선 위에서 마감하면 돌파.",
      tg: "깃대 높이만큼, 돌파 지점에서 위로.",
      x: "돌파 뒤 목표 전에 마지막 저점(④) 아래로 가거나, 윗선보다 아랫선이 먼저 깨지면 실패.",
      set: ["최대 되돌림: ③이 깃대를 얼마까지 되돌려도 되는지 (깃대 대비 %)"] },
    { id: "spen", n: "하락 페넌트", en: "Bearish Pennant", ty: "지속형", s: "down", g: flip(G.pennant),
      m: "크게 내린 구간(깃대) 뒤에 위아래 선이 모이는 작은 삼각형(페넌트)이 생겨요. 깃발과 달리 두 선이 좁아져요. 페넌트 안에서는 종가가 선 밖으로 안 나가요.",
      c: "종가가 페넌트 아랫선 아래에서 마감하면 돌파.",
      tg: "깃대 높이만큼, 돌파 지점에서 아래로.",
      x: "돌파 뒤 목표 전에 마지막 고점(④) 위로 가거나, 아랫선보다 윗선이 먼저 뚫리면 실패.",
      set: ["최대 되돌림: ③이 깃대를 얼마까지 되돌려도 되는지 (깃대 대비 %)"] },
    { id: "cup", n: "컵앤핸들", en: "Cup and Handle", ty: "지속형", s: "up", g: G.cup,
      m: "오르던 중에 U자로 둥글게 쉬고(컵), 오른쪽 끝에서 한 번 더 작게 쉬는(핸들) 모양이에요. 컵 가장자리 ①③은 높이가 비슷하고 ②가 바닥. 컵은 최소 20개 캔들이고, 핸들은 컵보다 짧아야 해요. 핸들은 아래로 기운 선이나 작은 U자예요.",
      c: "종가가 핸들선 위에서 마감하면 돌파.",
      tg: "컵 깊이(가장자리~바닥)만큼, 돌파 지점에서 위로.",
      x: "목표 전에 핸들이 너무 깊게 내려가거나(핸들 최대 되돌림 넘음), 핸들이 컵보다 길어지면 실패.",
      set: ["허용 편차: 컵 양쪽 가장자리 높이 차이 (컵 깊이 대비 %)", "핸들 최대 되돌림: 핸들이 내려가도 되는 깊이 (컵 깊이 대비 %)", "컵 최대 되돌림: 컵이 앞 상승을 얼마까지 되돌려도 되는지. 체크해야 켜지고, 기본은 꺼짐"] },
    { id: "icup", n: "역컵앤핸들", en: "Inverted Cup and Handle", ty: "지속형", s: "down", g: flip(G.cup),
      m: "내리던 중에 뒤집힌 U자로 둥글게 쉬고(컵), 오른쪽 끝에서 한 번 더 작게 쉬는(핸들) 모양이에요. 컵 가장자리 ①③은 높이가 비슷하고 ②가 꼭대기. 컵은 최소 20개 캔들이고, 핸들은 컵보다 짧아야 해요.",
      c: "종가가 핸들선 아래에서 마감하면 돌파.",
      tg: "컵 높이(가장자리~꼭대기)만큼, 돌파 지점에서 아래로.",
      x: "목표 전에 핸들이 너무 높이 올라가거나(핸들 최대 되돌림 넘음), 핸들이 컵보다 길어지면 실패.",
      set: ["허용 편차: 컵 양쪽 가장자리 높이 차이 (컵 높이 대비 %)", "핸들 최대 되돌림: 핸들이 올라가도 되는 높이 (컵 높이 대비 %)", "컵 최대 되돌림: 체크해야 켜지고, 기본은 꺼짐"] },
    { id: "tri", n: "삼각형", en: "Triangle", ty: "방향 모름", s: "mid", g: G.tri,
      m: "고점은 점점 낮아지고(①③) 저점은 점점 높아지며(②④) 좁아지는 모양이에요. ①~④ 사이에 종가가 선 밖으로 나가면 안 돼요. 방향은 어느 쪽으로 뚫리는지로 정해져요.",
      c: "종가가 윗선이나 아랫선 밖에서 마감하면 그 방향으로 돌파.",
      tg: "삼각형 시작 부분 폭만큼, 돌파 방향으로. 돌파 전에는 위아래 목표가 둘 다 그려져요.",
      x: "돌파 뒤 목표 전에 반대쪽 마지막 점(위로 뚫렸으면 ④)을 넘으면 실패.",
      set: ["허용 편차: ③이 선에서 벗어나도 되는 정도 (그 자리 삼각형 폭 대비 %)"] },
    { id: "rect", n: "박스권", en: "Rectangle", ty: "방향 모름", s: "mid", g: G.rect,
      m: "비슷한 높이의 고점(①③⑤)과 비슷한 깊이의 저점(②④)이 수평선 두 개 사이를 오가요. ①~④ 사이에 종가가 선 밖으로 나가면 안 돼요.",
      c: "종가가 윗선이나 아랫선 밖에서 마감하면 그 방향으로 돌파.",
      tg: "박스 높이만큼, 돌파 방향으로. 돌파 전에는 위아래 목표가 둘 다 그려져요.",
      x: "돌파 뒤 목표 전에 반대쪽 마지막 점을 넘으면 실패.",
      set: ["허용 편차: 점들이 수평선에서 벗어나도 되는 정도 (박스 높이 대비 %)"] },
  ];
  const COMMON = [
    "트레이딩뷰는 최근 600개 캔들에서 패턴을 찾아요.",
    "번호 붙은 점은 좌우 5개 캔들보다 높거나 낮은 고점·저점이에요.",
    "돌파는 꼬리가 아니라 종가로 판단해요.",
    "상태: 대기(돌파 전, 또는 돌파 뒤 목표 전) → 도달(목표 닿음) / 실패(실패선 넘음).",
    "아직 만들어지는 중인 패턴은 마지막 선이 점선으로 나와요.",
  ];
  const SIG = { up: ["상승 쪽", "up"], down: ["하락 쪽", "dn"], mid: ["방향 모름", "mid"] };
  const CIR = ["", "①", "②", "③", "④", "⑤", "⑥"];

  // ---------- 차트 그림 (트레이딩뷰 같은 캔들 + 거래량) ----------
  // sp: { c:[[시,고,저,종,거래량]], p:[[봉,가격,번호]], l:[[봉1,가1,봉2,가2,이름]], b:[봉,가격], T, T2, F, Fx, h:[봉,y1,y2,이름], tx, t2x, res, end, axis, t0, sec, coin, tf }
  const TFN = { "1d": "일봉", "4h": "4시간봉", "1h": "1시간봉" };
  const pad2 = (v) => String(v).padStart(2, "0");
  function dstr(sp, i, withTime) {
    const d = new Date((sp.t0 + i * sp.sec) * 1000);
    const s = `${String(d.getFullYear()).slice(2)}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
    return withTime && sp.sec < 86400 ? `${s} ${pad2(d.getHours())}시` : s;
  }
  const money = (v) => v >= 1000 ? Math.round(v).toLocaleString("en-US") : v.toFixed(v < 10 ? 3 : 1);
  function ticks(lo, hi, n) {
    const raw = (hi - lo) / n, m = Math.pow(10, Math.floor(Math.log10(raw))), st = [1, 2, 2.5, 5, 10].map((k) => k * m).find((k) => k >= raw);
    const out = [];
    for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) out.push(v);
    return out;
  }
  // 교과서 그림 → 캔들로 바꾸기 (항상 같은 모양이 나오게 고정 난수)
  function bookSpec(p) {
    const g = p.g, N = 46, xi = (x) => Math.max(0, Math.min(N - 1, Math.round(x / 100 * (N - 1)))), P = g.p;
    const f = (x) => {
      for (let k = 1; k < P.length; k++) if (x <= P[k][0]) { const [x0, y0] = P[k - 1], [x1, y1] = P[k]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0 || 1); }
      return P[P.length - 1][1];
    };
    let seed = 7 + p.id.split("").reduce((a, ch) => a * 31 + ch.charCodeAt(0), 0) % 9973;
    const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const ys = P.map((q) => q[1]), rng = Math.max(...ys) - Math.min(...ys), nz = rng * 0.022;
    const dir = g.t[2] > g.t[1] ? 1 : -1, bi = xi(g.b[0]);
    const piv = {};
    P.forEach((q, k) => {
      if (!q[2]) return;
      const pr = P[k - 1], nx = P[k + 1];
      piv[xi(q[0])] = { y: q[1], top: (!pr || q[1] >= pr[1]) && (!nx || q[1] >= nx[1]), n: q[2] };
    });
    const c = []; let prev = f(0) - nz;
    for (let i = 0; i < N; i++) {
      const x = i / (N - 1) * 100, o = prev;
      let cl = f(x) + (rnd() - 0.5) * nz * 2.6;
      if (i === bi) cl = g.b[1] + dir * rng * 0.045;
      let h = Math.max(o, cl) + rnd() * nz * 1.5, l = Math.min(o, cl) - rnd() * nz * 1.5;
      const pv = piv[i];
      if (pv && pv.top) { h = pv.y + nz * 0.6; cl = Math.min(cl, pv.y - nz * 0.8); }
      if (pv && !pv.top) { l = pv.y - nz * 0.6; cl = Math.max(cl, pv.y + nz * 0.8); }
      h = Math.max(h, o, cl); l = Math.min(l, o, cl);
      const v = 30 + Math.abs(cl - o) / rng * 520 + rnd() * 18;
      c.push([o, h, l, cl, i === bi ? v * 2.2 : v]);
      prev = cl;
    }
    // 번호 점은 주변 캔들보다 확실히 튀어나오게
    Object.entries(piv).forEach(([i, pv]) => {
      i = +i;
      for (let j = Math.max(0, i - 3); j <= Math.min(N - 1, i + 3); j++) if (j !== i) {
        if (pv.top) c[j][1] = Math.min(c[j][1], c[i][1] - nz * 0.3); else c[j][2] = Math.max(c[j][2], c[i][2] + nz * 0.3);
        c[j][1] = Math.max(c[j][1], c[j][0], c[j][3]); c[j][2] = Math.min(c[j][2], c[j][0], c[j][3]);
      }
    });
    return {
      c, p: Object.entries(piv).map(([i, pv]) => [+i, pv.top ? c[i][1] : c[i][2], pv.n]),
      l: g.l.map(([a, b, cc, d, n]) => [xi(a), b, xi(cc), d, n]), b: [bi, g.b[1]], T: g.t[2], T2: g.t2 ? g.t2[2] : null,
      F: g.f[1], Fx: xi(g.f[0]), h: [xi(g.h[0]), g.h[1], g.h[2], g.h[3]], tx: xi(g.t[0]), t2x: g.t2 ? xi(g.t2[0]) : 0, dir,
    };
  }
  // 실제 예시 데이터 → 그림 정보
  function realSpec(e) {
    const dir = e.dir === "down" ? -1 : 1;
    return { ...e, Fx: e.p[e.p.length - 1][0], tx: Math.min(e.c.length - 1, e.b[0] + 2), dir, axis: true };
  }
  function proSvg(sp, big) {
    const W = big ? 360 : 160, H = big ? 252 : 92, L = big ? 4 : 3, R = big ? 54 : 3, T = big ? 22 : 4;
    const PB = big ? 186 : H - 4, VT = 192, VB = 224, n = sp.c.length, cw = (W - L - R) / n;
    const X = (i) => L + cw * (i + 0.5);
    const vals = sp.c.flatMap((k) => [k[1], k[2]]).concat([sp.T, sp.F, sp.h[1], sp.h[2]], sp.T2 != null ? [sp.T2] : []);
    let lo = Math.min(...vals), hi = Math.max(...vals); const pd = (hi - lo) * 0.06; lo -= pd; hi += pd;
    const Y = (v) => T + (hi - v) / (hi - lo) * (PB - T), f = (v) => v.toFixed(1);
    let s = `<rect class="cBg" width="${W}" height="${H}"/>`;
    // 격자 + 가격 눈금
    if (big) {
      ticks(lo, hi, 5).forEach((v) => {
        s += `<line class="cGr" x1="0" x2="${W - R}" y1="${f(Y(v))}" y2="${f(Y(v))}"/>`;
        if (sp.axis) s += `<text class="cAx" x="${W - R + 5}" y="${f(Y(v) + 3.5)}">${money(v)}</text>`;
      });
      const dl = [0.12, 0.42, 0.72].map((r) => Math.round(r * (n - 1)));
      dl.forEach((i) => {
        s += `<line class="cGr" x1="${f(X(i))}" x2="${f(X(i))}" y1="${T - 4}" y2="${VB}"/>`;
        if (sp.axis) s += `<text class="cAx" text-anchor="middle" x="${f(X(i))}" y="${H - 9}">${dstr(sp, i)}</text>`;
      });
      s += `<line class="cGr2" x1="0" x2="${W - R}" y1="${VB + 0.5}" y2="${VB + 0.5}"/>`;
      if (big) s += `<line class="cGr2" x1="${W - R + 0.5}" x2="${W - R + 0.5}" y1="0" y2="${H}"/>`;
    }
    // 거래량
    if (big) {
      const vm = Math.max(...sp.c.map((k) => k[4])) || 1;
      sp.c.forEach((k, i) => { const hgt = k[4] / vm * (VB - VT); s += `<rect class="${k[3] >= k[0] ? "cVu" : "cVd"}" x="${f(X(i) - cw * 0.36)}" y="${f(VB - hgt)}" width="${f(Math.max(0.8, cw * 0.72))}" height="${f(hgt)}"/>`; });
    }
    // 캔들
    const bw = Math.max(0.9, cw * 0.66);
    sp.c.forEach((k, i) => {
      const up = k[3] >= k[0], cls = up ? "cU" : "cD", x = X(i), top = Y(Math.max(k[0], k[3])), bh = Math.max(0.8, Math.abs(Y(k[0]) - Y(k[3])));
      s += `<line class="${cls}" x1="${f(x)}" x2="${f(x)}" y1="${f(Y(k[1]))}" y2="${f(Y(k[2]))}"/><rect class="${cls}" x="${f(x - bw / 2)}" y="${f(top)}" width="${f(bw)}" height="${f(bh)}"/>`;
    });
    const xe = W - R;
    // 넥라인 · 추세선
    sp.l.forEach(([a, b, c2, d, nm]) => {
      s += `<line class="cLn" x1="${f(X(a))}" y1="${f(Y(b))}" x2="${f(X(c2))}" y2="${f(Y(d))}"/>`;
      if (big && nm) s += `<text class="cLt" text-anchor="end" x="${f(X(c2) - 2)}" y="${f(Y(d) + 13)}">${nm}</text>`;
    });
    // 실패선 · 목표선
    s += `<line class="cF" x1="${f(X(sp.Fx))}" x2="${xe}" y1="${f(Y(sp.F))}" y2="${f(Y(sp.F))}"/>`;
    s += `<line class="cT" x1="${f(X(sp.b[0]))}" x2="${xe}" y1="${f(Y(sp.T))}" y2="${f(Y(sp.T))}"/>`;
    const arrow = (x, y1, y2, cls) => {
      const ah = big ? 5 : 3, up = y2 > y1;
      return `<line class="${cls}" x1="${f(X(x))}" x2="${f(X(x))}" y1="${f(Y(y1))}" y2="${f(Y(y2))}"/><path class="${cls}H" d="M${f(X(x) - ah)},${f(Y(y2) + (up ? ah : -ah))}L${f(X(x))},${f(Y(y2))}L${f(X(x) + ah)},${f(Y(y2) + (up ? ah : -ah))}"/>`;
    };
    s += arrow(sp.tx, sp.b[1], sp.T, "cTa");
    if (sp.T2 != null) { s += `<line class="cT2" x1="${f(X(sp.b[0]))}" x2="${xe}" y1="${f(Y(sp.T2))}" y2="${f(Y(sp.T2))}"/>` + arrow(sp.t2x, sp.F, sp.T2, "cT2a"); }
    // 높이 재는 곳
    const hx = X(sp.h[0]), hy1 = Y(sp.h[1]), hy2 = Y(sp.h[2]);
    s += `<line class="cH" x1="${f(hx)}" x2="${f(hx)}" y1="${f(hy1)}" y2="${f(hy2)}"/>`;
    if (big) {
      s += `<line class="cH" x1="${f(hx - 4)}" x2="${f(hx + 4)}" y1="${f(hy1)}" y2="${f(hy1)}"/><line class="cH" x1="${f(hx - 4)}" x2="${f(hx + 4)}" y1="${f(hy2)}" y2="${f(hy2)}"/>`;
      const lx = hx + 6 + 40 > xe ? hx - 6 : hx + 6;
      s += `<text class="cHt" ${lx < hx ? 'text-anchor="end" ' : ""}x="${f(lx)}" y="${f((hy1 + hy2) / 2 + 4)}">${sp.h[3]}</text>`;
    }
    // 패턴 선 (번호 점 잇기)
    if (big) s += `<path class="cZ" d="${sp.p.map((q, i) => `${i ? "L" : "M"}${f(X(q[0]))},${f(Y(q[1]))}`).join("")}"/>`;
    if (big) sp.p.forEach((q, i) => {
      const pr = sp.p[i - 1], nx = sp.p[i + 1], top = (!pr || q[1] >= pr[1]) && (!nx || q[1] >= nx[1]);
      const cy = Y(q[1]) + (top ? -11 : 11);
      s += `<circle class="cNb" cx="${f(X(q[0]))}" cy="${f(cy)}" r="7"/><text class="cNt" x="${f(X(q[0]))}" y="${f(cy + 3.6)}">${q[2]}</text>`;
    });
    // 돌파
    s += `<circle class="cB" cx="${f(X(sp.b[0]))}" cy="${f(Y(sp.b[1]))}" r="${big ? 5 : 3}"/>`;
    // 결과 표시 (실제 예시)
    if (sp.res && big) {
      const ok = sp.res === "ok", ei = sp.end, ey = ok ? Y(sp.T) : Y(sp.c[ei][3]);
      s += ok ? `<circle class="cOk" cx="${f(X(ei))}" cy="${f(ey)}" r="5"/>` : `<path class="cX" d="M${f(X(ei) - 4)},${f(ey - 4)}L${f(X(ei) + 4)},${f(ey + 4)}M${f(X(ei) + 4)},${f(ey - 4)}L${f(X(ei) - 4)},${f(ey + 4)}"/>`;
    }
    // 오른쪽 가격표
    if (big) {
      const tag = (v, cls, txt) => `<rect class="${cls}" x="${xe + 1}" y="${f(Y(v) - 8)}" width="${R - 2}" height="16" rx="2"/><text class="cTg" x="${xe + 5}" y="${f(Y(v) + 3.8)}">${txt}</text>`;
      s += tag(sp.T, "cTgT", sp.axis ? money(sp.T) : "목표");
      s += tag(sp.F, "cTgF", sp.axis ? money(sp.F) : "실패선");
      if (sp.T2 != null) s += tag(sp.T2, "cTgT2", "반대 목표");
      s += `<text class="cLg" x="8" y="15">${sp.axis ? `${sp.coin}USDT · ${TFN[sp.tf]}` : "교과서 모양"}</text>`;
    }
    return `<svg viewBox="0 0 ${W} ${H}" class="proSvg${big ? " big" : ""}">${s}</svg>`;
  }

  // ---------- 캔들 패턴 (1~3개 캔들) ----------
  // [시가, 고가, 저가, 종가]. ctx = 앞에 깔아 두는 흐름 캔들 (흐리게)
  const DN = [[82, 85, 70, 72], [72, 75, 60, 62], [62, 65, 50, 52]];
  const UP = [[18, 30, 15, 28], [28, 40, 25, 38], [38, 50, 35, 48]];
  const CANDLE = [
    { n: "망치형", s: "up", ctx: DN, c: [[40, 47, 16, 46]], d: "하락 끝에서 아래꼬리가 몸통보다 2배 이상 긴 캔들. 아래로 밀렸다가 다시 끌어올렸다는 뜻.", k: "다음 캔들이 위로 마감하는지 확인" },
    { n: "역망치형", s: "up", ctx: DN, c: [[41, 70, 40, 47]], d: "하락 끝에서 윗꼬리가 긴 작은 캔들. 사려는 힘이 처음 고개를 든 모습.", k: "다음 캔들이 위로 마감해야 의미가 커짐" },
    { n: "교수형", s: "down", ctx: UP, c: [[57, 58, 30, 51]], d: "모양은 망치형과 같지만 상승 끝에서 나와요. 위에서 팔려는 힘이 생겼다는 경고.", k: "다음 캔들이 아래로 마감하는지 확인" },
    { n: "유성형", s: "down", ctx: UP, c: [[57, 84, 50, 51]], d: "상승 끝에서 윗꼬리가 긴 작은 캔들. 위로 올렸다가 다 밀린 모습.", k: "윗꼬리가 길수록, 거래량이 많을수록 강함" },
    { n: "상승 장악형", s: "up", ctx: DN, c: [[50, 52, 42, 44], [42, 60, 40, 58]], d: "하락 중 작은 음봉을 다음 양봉이 몸통째 감싸 안은 모양.", k: "뒤 양봉이 클수록 강함" },
    { n: "하락 장악형", s: "down", ctx: UP, c: [[50, 58, 48, 56], [58, 60, 38, 40]], d: "상승 중 작은 양봉을 다음 음봉이 몸통째 감싸 안은 모양.", k: "뒤 음봉이 클수록 강함" },
    { n: "상승 잉태형", s: "up", ctx: DN, c: [[60, 62, 36, 38], [42, 50, 40, 48]], d: "큰 음봉 다음, 그 몸통 안에 작은 양봉. 하락 힘이 빠지는 중.", k: "장악형보다 약해요. 다음 흐름까지 보기" },
    { n: "하락 잉태형", s: "down", ctx: UP, c: [[40, 66, 38, 64], [58, 60, 50, 52]], d: "큰 양봉 다음, 그 몸통 안에 작은 음봉. 상승 힘이 빠지는 중.", k: "장악형보다 약해요. 다음 흐름까지 보기" },
    { n: "샛별형", s: "up", ctx: DN, c: [[56, 58, 38, 40], [34, 38, 28, 33], [38, 60, 36, 58]], d: "큰 음봉 → 아래에 작은 캔들 → 큰 양봉. 바닥에서 돌아서는 3봉 패턴.", k: "세 번째 양봉이 첫 음봉 절반 위로 올라가면 강함" },
    { n: "석별형", s: "down", ctx: UP, c: [[44, 62, 42, 60], [66, 72, 64, 67], [62, 64, 40, 42]], d: "큰 양봉 → 위에 작은 캔들 → 큰 음봉. 꼭대기에서 꺾이는 3봉 패턴.", k: "세 번째 음봉이 첫 양봉 절반 아래로 내려가면 강함" },
    { n: "적삼병", s: "up", ctx: [[60, 62, 48, 50], [50, 52, 40, 42], [42, 44, 30, 32]], c: [[32, 46, 30, 44], [42, 58, 40, 56], [54, 70, 52, 68]], d: "양봉 3개가 계단처럼 연달아 오름. 바닥 뒤 힘 있는 상승 시작.", k: "꼬리가 짧고 몸통이 클수록 강함" },
    { n: "흑삼병", s: "down", ctx: [[40, 52, 38, 50], [50, 60, 48, 58], [58, 70, 56, 68]], c: [[68, 70, 54, 56], [58, 60, 42, 44], [46, 48, 30, 32]], d: "음봉 3개가 계단처럼 연달아 내림. 꼭대기 뒤 힘 있는 하락 시작.", k: "꼬리가 짧고 몸통이 클수록 강함" },
    { n: "도지", s: "mid", ctx: UP, c: [[55, 70, 40, 55.6]], d: "시가와 종가가 거의 같은 십자 캔들. 사는 힘과 파는 힘이 팽팽함.", k: "추세 끝에서 나오면 방향이 바뀔 수 있다는 신호" },
  ];
  function candleSvg(p) {
    const all = p.ctx.concat(p.c), n = all.length, W = 120, H = 76, cw = Math.min(13, (W - 12) / n * 0.6), gap = (W - 12) / n;
    const lo = Math.min(...all.map((x) => x[2])), hi = Math.max(...all.map((x) => x[1])), Y = (v) => 6 + (hi - v) / (hi - lo || 1) * (H - 12);
    let g = "";
    all.forEach(([o, h, l, c], i) => {
      const x = 6 + gap * i + gap / 2, up = c >= o, cls = (up ? "pu" : "pd") + (i < p.ctx.length ? " fade" : "");
      const top = Y(Math.max(o, c)), bh = Math.max(1.5, Math.abs(Y(o) - Y(c)));
      g += `<g class="${cls}"><line x1="${x}" x2="${x}" y1="${Y(h)}" y2="${Y(l)}"/><rect x="${x - cw / 2}" y="${top}" width="${cw}" height="${bh}" rx="1"/></g>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" class="patSvg">${g}</svg>`;
  }

  // ---------- 화면 ----------
  // 실제 예시 · 통계 (js/patdata.json, 과거 캔들에서 미리 계산해 둔 것)
  let DATA = null;
  const load = () => DATA ? Promise.resolve(DATA) : fetch("js/patdata.json").then((r) => r.json()).then((d) => (DATA = d)).catch(() => null);
  const badge = (p) => `<span class="patS ${SIG[p.s][1]}">${SIG[p.s][0]}</span>`;
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  // 목록: 반전형 → 지속형 → 방향 모름
  function list() {
    return ["반전형", "지속형", "방향 모름"].map((ty) => `<div class="patGh">${ty} <small>${CHART.filter((p) => p.ty === ty).length}</small></div><div class="patGrid">${CHART.filter((p) => p.ty === ty).map((p) => {
      const st = DATA && DATA.p[p.id] && DATA.p[p.id].st;
      return `<button class="patItem" data-pat="${p.id}">${proSvg(bookSpec(p), false)}<span class="patIn"><b>${p.n}</b>${badge(p)}</span>${st ? `<span class="patRt"><b>${pct(st.ok, st.n)}%</b> 목표 도달 · ${st.n}회</span>` : ""}</button>`;
    }).join("")}</div>`).join("")
      + `<details class="patCommon"><summary>트레이딩뷰가 패턴을 찾는 공통 규칙</summary><ul>${COMMON.map((t) => `<li>${t}</li>`).join("")}</ul></details>`
      + (DATA ? `<p class="mut sm patSrc">도달률: ${DATA.src}에서 이 앱이 같은 규칙으로 직접 찾은 결과</p>` : "");
  }
  function statBox(p) {
    const d = DATA && DATA.p[p.id];
    if (!d) return `<div class="patSec mut">통계를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</div>`;
    const st = d.st, r = pct(st.ok, st.n), tfs = [["1d", "일봉"], ["4h", "4시간"], ["1h", "1시간"]];
    return `<div class="patStat">
      <div class="psT">📊 과거 BTC·ETH에서 찾아보니</div>
      <div class="psRow"><div class="psBig ${r >= 50 ? "up" : "dn"}">${r}<small>%</small></div><div class="psLb">목표 도달<br><span class="mut">${st.n}번 중 ${st.ok}번</span></div></div>
      <div class="psBar"><i style="width:${r}%"></i></div>
      <div class="psBarL"><span>목표 도달 ${st.ok}</span><span>실패 ${st.n - st.ok}</span></div>
      <div class="psGrid">
        <div><b>${st.tgt}%</b><span>목표 크기<br>(중앙값)</span></div>
        <div><b>${st.bars ?? "-"}봉</b><span>도달까지 걸린<br>캔들 수 (중앙값)</span></div>
      </div>
      <table class="psTf"><tr><th></th>${tfs.map(([, n]) => `<th>${n}</th>`).join("")}</tr>
        <tr><td>찾은 수</td>${tfs.map(([k]) => `<td>${st.tf[k][0]}</td>`).join("")}</tr>
        <tr><td>도달률</td>${tfs.map(([k]) => `<td>${st.tf[k][0] ? pct(st.tf[k][1], st.tf[k][0]) + "%" : "-"}</td>`).join("")}</tr></table>
      ${st.n < 40 ? `<p class="psWarn">⚠️ 찾은 수가 적어서 숫자가 흔들릴 수 있어요.</p>` : ""}
      <p class="psNote">${DATA.src} 캔들에서 이 앱이 트레이딩뷰 규칙대로 직접 찾았어요. 도달 = 실패선보다 목표에 먼저 닿음. 판정이 안 난 것은 뺐어요. 수수료는 계산하지 않았고, 앞으로도 같다는 보장은 없어요.</p>
    </div>`;
  }
  function exBox(p) {
    const ex = DATA && DATA.p[p.id] && DATA.p[p.id].ex;
    if (!ex || (!ex.ok && !ex.fail)) return "";
    const one = (e, k, on) => {
      if (!e) return "";
      const sp = realSpec(e), bp = e.c[e.b[0]][3], mv = (e.T - bp) / bp * 100, ok = e.res === "ok";
      const dirTxt = e.dir === "down" ? "아래로" : "위로";
      return `<div class="patEx" data-exv="${k}"${on ? "" : " hidden"}>${proSvg(sp, true)}
        <div class="patExC"><b>${e.coin}USDT ${TFN[e.tf]}</b> · ${dstr(sp, e.b[0], true)} ${dirTxt} 돌파 (종가 ${money(bp)})<br>
        ${ok ? `→ ${dstr(sp, e.end, true)} 목표 ${money(e.T)} 도달 <b class="up">(${mv > 0 ? "+" : ""}${mv.toFixed(1)}%)</b>` : `→ ${dstr(sp, e.end, true)} 종가가 실패선 ${money(e.F)}을 넘어서 <b class="dn">실패</b>`}</div></div>`;
    };
    const first = ex.ok ? "ok" : "fail";
    return `<div class="patSt2">🔎 실제 차트 예시</div>
      <div class="patExSeg">${ex.ok ? `<button data-ex="ok" class="${first === "ok" ? "on" : ""}">✓ 성공 예시</button>` : ""}${ex.fail ? `<button data-ex="fail" class="${first === "fail" ? "on" : ""}">✕ 실패 예시</button>` : ""}</div>
      ${one(ex.ok, "ok", first === "ok")}${one(ex.fail, "fail", first === "fail")}`;
  }
  const LEGEND = `<div class="patLg"><span><i class="lgZ"></i>패턴</span><span><i class="lgL"></i>넥라인·추세선</span><span><i class="lgB"></i>돌파</span><span><i class="lgT"></i>목표</span><span><i class="lgH"></i>높이 재는 곳</span><span><i class="lgF"></i>실패선</span></div>`;
  function detail(id) {
    const i = CHART.findIndex((p) => p.id === id), p = CHART[i], pr = CHART[i - 1], nx = CHART[i + 1];
    const sec = (ic, t, body) => `<div class="patSec"><div class="patSt">${ic} ${t}</div><div>${body}</div></div>`;
    return `<button class="ghost sm patBack" data-back="1">‹ 목록</button>
      <div class="patHd"><h3>${p.n}</h3><span class="mut sm">${p.en}</span></div>
      <div class="patTags"><span class="patS mid">${p.ty}</span>${p.s === "mid" ? "" : badge(p)}</div>
      ${proSvg(bookSpec(p), true)}
      ${LEGEND}
      ${sec("📐", "모양", p.m)}${sec("✅", "완성 (돌파)", p.c)}${sec("🎯", "목표가", p.tg)}${sec("❌", "실패", p.x)}
      ${statBox(p)}
      ${exBox(p)}
      ${sec("⚙️", "트레이딩뷰 설정", `<ul>${p.set.map((t) => `<li>${t}</li>`).join("")}</ul>`)}
      <div class="patNav">${pr ? `<button class="ghost" data-pat="${pr.id}">‹ ${pr.n}</button>` : "<span></span>"}${nx ? `<button class="ghost" data-pat="${nx.id}">${nx.n} ›</button>` : "<span></span>"}</div>`;
  }
  // 성공/실패 예시 전환
  function bind(root) {
    root.querySelectorAll("[data-ex]").forEach((b) => b.onclick = () => {
      root.querySelectorAll("[data-ex]").forEach((x) => x.classList.toggle("on", x === b));
      root.querySelectorAll("[data-exv]").forEach((x) => x.hidden = x.dataset.exv !== b.dataset.ex);
    });
  }
  const candles = () => `<div class="patList">${CANDLE.map((p) => `<div class="patCard">${candleSvg(p)}<div class="patTx"><div class="patN"><b>${p.n}</b>${badge(p)}</div><p>${p.d}</p><p class="patK">👀 ${p.k}</p></div></div>`).join("")}</div>`;
  return { list, detail, candles, bind, load };
})();
