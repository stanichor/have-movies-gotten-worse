"""Local linear fits and movie-level bootstrap intervals."""
import numpy as np
from statsmodels.nonparametric.smoothers_lowess import lowess

SPAN = 0.20
REPETITIONS = 2000


def fit_loess(points, grid=None, seed=20261101):
    """Fit local linear LOESS and a pointwise movie-bootstrap interval."""
    release_years, ratings = np.asarray(points).T
    if grid is None:
        grid = np.linspace(release_years.min(), release_years.max(), 325)
    else:
        grid = np.asarray(grid, dtype=float)
    options = dict(frac=0.20, it=0, is_sorted=True, xvals=grid)
    fitted = lowess(ratings, release_years, **options)
    rng = np.random.default_rng(seed)
    bootstraps = np.empty((2000, len(grid)))
    for i in range(len(bootstraps)):
        indices = np.sort(rng.integers(0, len(points), size=len(points)))
        bootstraps[i] = lowess(ratings[indices], release_years[indices], **options)
    if not np.isfinite(fitted).all() or not np.isfinite(bootstraps).all():
        raise ValueError("Nonfinite LOESS predictions")
    lower, upper = np.quantile(bootstraps, [0.05, 0.95], axis=0)
    return grid, fitted, lower, upper

def curves_from_year_sums(counts, sums, support_years, grid):
    """Exact local linear tricube fits, recalculating nearest-neighbor spans.

    Counts and sums can represent many movie bootstrap samples. Aggregating
    by release year loses no information for a local least-squares mean fit.
    """
    counts, sums = np.atleast_2d(counts), np.atleast_2d(sums)
    distances = np.abs(grid[:, None] - support_years[None, :])
    order = np.argsort(distances, axis=1, kind="stable")
    sorted_distances = np.take_along_axis(distances, order, axis=1)
    offsets = support_years[None, :] - grid[:, None]
    fits = []
    for start in range(0, len(counts), 100):
        c, s = counts[start:start + 100], sums[start:start + 100]
        neighbors = np.maximum(2, (SPAN * c.sum(axis=1)).astype(int))
        sorted_counts = np.take(c, order, axis=1)
        boundary = np.argmax(np.cumsum(sorted_counts, axis=2) >= neighbors[:, None, None], axis=2)
        bandwidth = sorted_distances[np.arange(len(grid))[None, :], boundary]
        if np.any(bandwidth <= 0):
            raise ValueError("LOESS neighborhood contains only one year")
        scaled = np.minimum(distances[None, :, :] / bandwidth[:, :, None], 1)
        kernel = (1 - scaled ** 3) ** 3
        first = kernel * offsets
        second = first * offsets
        s0 = np.einsum("bgy,by->bg", kernel, c)
        s1 = np.einsum("bgy,by->bg", first, c)
        s2 = np.einsum("bgy,by->bg", second, c)
        t0 = np.einsum("bgy,by->bg", kernel, s)
        t1 = np.einsum("bgy,by->bg", first, s)
        denominator = s0 * s2 - s1 ** 2
        if np.any(s0 <= 0):
            raise ValueError("Empty local neighborhood")
        # With many movies sharing a release year, all positive kernel
        # weights can fall on that one year. Match LOWESS's local-mean
        # fallback rather than trying to identify an unsupported slope.
        fits.append(np.divide(
            t0 * s2 - t1 * s1, denominator,
            out=t0 / s0, where=denominator > 1e-12,
        ))
    return np.concatenate(fits)


def grouped(points, grid, seed, relative=False):
    """Input order fixes the correspondence between random indices and movies."""
    x, y = np.array(points).T
    years, index = np.unique(x, return_inverse=True)
    n = len(years)
    counts = np.bincount(index)
    sums = np.bincount(index, weights=y)
    fitted = curves_from_year_sums(counts, sums, years, grid)[0]
    np.testing.assert_allclose(fitted, lowess(y, x, frac=SPAN, it=0, is_sorted=True,
                                             xvals=grid), atol=1e-8, rtol=1e-8)
    rng = np.random.default_rng(seed)
    bc = np.empty((REPETITIONS, n))
    bs = np.empty_like(bc)
    for i in range(REPETITIONS):
        sample = rng.integers(0, len(x), size=len(x))
        bc[i] = np.bincount(index[sample], minlength=n)
        bs[i] = np.bincount(index[sample], weights=y[sample], minlength=n)
    draws = curves_from_year_sums(bc, bs, years, grid)
    if not np.isfinite(draws).all():
        raise ValueError("Nonfinite bootstrap prediction")
    coverage = np.array([np.sum(np.abs(x - year) <= 2) for year in grid])
    lo, hi = np.quantile(draws, [.05, .95], axis=0)
    values = dict(mean=fitted, lower=lo, upper=hi)
    if relative:
        baseline = grid.tolist().index(1970)
        if coverage[baseline] <= 30:
            raise ValueError("Insufficient baseline coverage")
        changes = draws - draws[:, [baseline]]
        values["changeLower"], values["changeUpper"] = np.quantile(changes, [.05, .95], axis=0)
    return {k: [float(z) if c > 30 else None for z, c in zip(v, coverage)]
            for k, v in values.items()}, coverage.tolist()
