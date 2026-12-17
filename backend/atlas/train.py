"""Fit an international football model, evaluate out of time and simulate the sample draw."""

import csv
import json
import math
import random
from collections import defaultdict, Counter
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
groups = json.loads((ROOT / "../../website/lib/groups.json").read_text())
teams = sum(groups, [])
rating = defaultdict(lambda: 1500.0)
form = defaultdict(float)
features, goals, dates = [], [], []


def inputs(a, b, home=0):
    return [1.0, (rating[a] - rating[b]) / 400, form[a] - form[b], home]


with (ROOT / "results.csv").open() as f:
    for row in csv.DictReader(f):
        a, b = row["home"], row["away"]
        hg, ag = int(row["hg"]), int(row["ag"])
        h = 1 - int(row["neutral"])
        features.extend([inputs(a, b, h), inputs(b, a, -h)])
        goals.extend([hg, ag])
        dates.extend([row["date"]] * 2)
        exp = 1 / (1 + 10 ** ((rating[b] - rating[a] - 60 * h) / 400))
        delta = 24 * ((1 if hg > ag else 0.5 if hg == ag else 0) - exp)
        rating[a] += delta
        rating[b] -= delta
        for team, d in [(a, hg - ag), (b, ag - hg)]:
            form[team] = 0.92 * form[team] + 0.08 * max(-4, min(4, d))

assert not set(teams) - rating.keys(), set(teams) - rating.keys()
x, y = np.array(features), np.array(goals)
split = sum(d < "2023" for d in dates)


def fit(x, y):
    # Newton updates for a regularised Poisson log link.
    beta = np.zeros(x.shape[1])
    for _ in range(16):
        mu = np.exp(x @ beta)
        beta += np.linalg.solve(
            x.T @ (mu[:, None] * x) + np.eye(4), x.T @ (y - mu) - beta
        )
    return beta


def distribution(mu):
    p = np.array([math.exp(-mu) * mu**i / math.factorial(i) for i in range(12)])
    return p / p.sum()


def outcomes(a, b):
    table = np.outer(distribution(a), distribution(b))
    return np.array(
        [np.tril(table, -1).sum(), np.trace(table), np.triu(table, 1).sum()]
    )


holdout = np.exp(x[split:] @ fit(x[:split], y[:split])).reshape(-1, 2)
actual = y[split:].reshape(-1, 2)
labels = (1 - np.sign(actual[:, 0] - actual[:, 1])).astype(int)
probs = np.array([outcomes(a, b) for a, b in holdout])
metrics = dict(
    train=split // 2,
    test=len(labels),
    accuracy=float((probs.argmax(1) == labels).mean()),
    baseline=float(np.bincount(labels).max() / len(labels)),
    logLoss=float(-np.log(probs[np.arange(len(labels)), labels]).mean()),
    goalMAE=float(np.abs(holdout - actual).mean()),
)
beta = fit(x, y)
means = {
    (a, b): float(np.exp(inputs(a, b) @ beta)) for a in teams for b in teams if a != b
}
matches = []
for a, b in means:
    ma, mb = means[a, b], means[b, a]
    win, draw, loss = outcomes(ma, mb)
    matches.append(
        dict(
            home=a,
            away=b,
            score=[int(ma), int(mb)],
            expected=[round(ma, 2), round(mb, 2)],
            win=round(win, 5),
            draw=round(draw, 5),
            loss=round(loss, 5),
        )
    )
rng = random.Random(2030)
cdfs = {key: distribution(value).cumsum().tolist() for key, value in means.items()}
from bisect import bisect_left


def goals_for(a, b):
    return bisect_left(cdfs[a, b], rng.random())


def simulate():
    leaders, thirds = [], []
    for group in groups:
        pts, gd, gf = Counter(), Counter(), Counter()
        for i, a in enumerate(group):
            for b in group[i + 1 :]:
                u, v = goals_for(a, b), goals_for(b, a)
                pts[a] += 3 if u > v else int(u == v)
                pts[b] += 3 if v > u else int(v == u)
                gd[a] += u - v
                gd[b] += v - u
                gf[a] += u
                gf[b] += v
        ranking = sorted(
            [(pts[t], gd[t], gf[t], rng.random(), t) for t in group], reverse=True
        )
        leaders.extend(row[-1] for row in ranking[:2])
        thirds.append(ranking[2])
    leaders.extend(row[-1] for row in sorted(thirds, reverse=True)[:8])
    rng.shuffle(leaders)
    for stage in ("qualify", "last16", "quarter", "semi", "final", "winner"):
        counts[stage].update(leaders)
        if len(leaders) == 1:
            return
        survivors = []
        for a, b in zip(leaders[::2], leaders[1::2]):
            u, v = goals_for(a, b), goals_for(b, a)
            survivors.append(a if u > v or (u == v and rng.random() < 0.5) else b)
        leaders = survivors


counts = defaultdict(Counter)
N = 10000
for _ in range(N):
    simulate()
ranking = [
    dict(team=t, group=chr(65 + i), **{k: v[t] / N for k, v in counts.items()})
    for i, g in enumerate(groups)
    for t in g
]
result = dict(
    runs=N,
    metrics=metrics,
    coefficients=beta.tolist(),
    through=dates[-1],
    matches=matches,
    ranking=ranking,
)
(ROOT / "../src/main/resources/atlas/football.json").write_text(
    json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n"
)
print(metrics)
print(counts["winner"].most_common(5))
