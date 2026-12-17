# Have Movies Gotten Worse?

Reproduction materials for [Stanichor’s article](https://stanichor.net/have-movies-gotten-worse/). Open **index.html** directly in a browser to explore all four charts offline. Select an age label to display its pointwise 90% interval and add both limits to the table. The checkbox changes the reference to 1970.

## Refit from the original ratings

Run from the repository root. I tested Python 3.10.11 on macOS (Apple silicon). The statistical workflow uses no network after setup.

1. Download the [MovieLens 1M release](https://grouplens.org/datasets/movielens/1m/) (February 2003) and [MovieLens 25M release](https://grouplens.org/datasets/movielens/25m/) (December 2019) from GroupLens. Read each archive's usage conditions. Extract both ZIPs into `data/` without converting line endings.
2. Check that `data/ml-1m/` contains movies.dat, users.dat and ratings.dat, and that `data/ml-25m/` contains movies.csv and ratings.csv. The script checks all five against the SHA-256 values in `inputs.json`. Use `--data PATH` to specify another directory containing the two folders.
3. Run the following commands.

```sh
python3.10 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python reproduce.py
python verify.py
python build_viewer.py --refit
```

Open **refit.html** to inspect the new estimates. The refit writes `work/have-movies-gotten-worse.json` and a local title audit in `work/crosswalk.csv`. Keep the audit private since it contains dataset rows. The saved chart data under `results/` are used for verification only. To rebuild index.html without refitting, run `python build_viewer.py`.

## What each chart measures

All plots cover release years 1930–2000 inclusive. “Recent” refers to the end of that period. Each movie gets one vote, regardless of its number of ratings. All available ratings contribute to its mean.

| Chart | Computation in reproduce.py | Output fields and checks |
| --- | --- | --- |
| Overall | first_three averages 1M ratings within each film, then across films within each year. The smooth uses individual movie means. | annual and fit. 3,680 rated films. Interpolating the 325-point curve gives 3.517 stars in 1970 and 3.136 in 1990. |
| Viewer age | first_three joins users to ratings and computes each film’s mean separately in each of seven supplied age categories. These are the age groups in users.dat. A viewer keeps the same group across all releases. Groups rated different sets of films. | ageGroups. The change curve subtracts the group’s 1970 fitted level. Both interval limits are zero at the reference year. |
| Catalog size | first_three counts all 1M catalog entries with eligible release years, even if unrated. | histogram and presentation. 3,846 entries, 10.15 per year in 1930–49, 63.4% from 1990–2000. |
| Selection | comparison uses 25M release years and ratings for both curves. The 3,830 matched movies are included in the full set of 26,035 rated titles. | catalog. The mean of the 30 annual subset-minus-full differences in 1930–59 is 0.411137 stars. This calculation uses unsmoothed yearly means. Chart annotations subtract fitted values rounded to the precision of each view. |

**Matching.** Start with the entire 1M catalog before filtering years. Matching uses the reviewed decisions in matching.py for these releases. Keep shared IDs including corrected years and reviewed aliases. Remap 23 IDs by title, leave 12 absent IDs and one unresolved conflict unmatched, and count each 25M ID once. ID 3589 maps to 54605. The two ambiguous reference IDs 2588 and 3589 remain eligible for the full curve only. Dates come from terminal four-digit years in titles. Missing years and movies without ratings are excluded from rating curves. The full catalog is still selected, and the exercise cannot establish the historical trend in underlying movie quality.

**Fits.** smooth.py uses local linear tricube regression, 20% span, no robustness iterations. The overall curve uses statsmodels LOWESS directly. The annual grids use equivalent sums by year and check the central fit against LOWESS. Display those estimates when more than 30 movies fall within two years of the target year. Hold that mask fixed. Annual counts remain visible even when a fitted value is missing.

Each fit resamples movies with replacement 2,000 times and takes the pointwise fifth and 95th percentiles. Within each age resample, subtract that draw's own 1970 estimate before taking change percentiles. NumPy default_rng seeds are 20261101 for the overall curve, 20261101 plus the age code for each group, 20261102 for the full catalog and 20261106 for the matched films. Overall and catalog inputs sort by year and mean, age fits by year and ID.

## Verification and figures

`verify.py` checks the complete refit against the published JSON, including array order, missing values and metadata. The absolute tolerance of 1e-10 stars allows floating-point summation differences far below the table's 0.001-star precision. It also verifies the eight files in `results/published.json`. The four original PNGs in `figures/` are archived fallbacks and default downloads in both viewers. The interactive plots regenerate from the selected JSON. Opening from disk uses embedded PNGs with explicit filenames, plus local table styling.

Optional browser check with Node 24 and Google Chrome installed, after the refit:

```sh
npm install --no-save --package-lock=false playwright@1.62.1
node check_viewer.cjs index.html
node check_viewer.cjs refit.html
```

This renders fresh PNG views at desktop and phone widths in `work/`, exercises keyboard and touch controls, checks both age interval scales against the saved series, and verifies default downloads byte for byte. The rendered views include controls and can differ in typography from the archived artwork.

## Attribution

Data from GroupLens, University of Minnesota. F. Maxwell Harper and Joseph A. Konstan (2015), [The MovieLens Datasets: History and Context](https://doi.org/10.1145/2827872). The original files are excluded. Both releases require acknowledgment and separate permission for redistribution or commercial use. See the original READMEs for the full terms. No endorsement is implied.

Analysis, charts and viewer by Stanichor.
