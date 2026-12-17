"""Build an offline chart page, optionally using the fresh refit."""
import argparse
import base64
from pathlib import Path

from verify import NAME

charts = [
    ("overall", "overall", "loess_rating_by_release_year_with_90ci_zoomed",
     "The smoothed MovieLens 1M rating stays near 3.6 for early releases, then drops about 0.4 stars between 1970 and 1990."),
    ("ages", "age-groups", "loess_ratings_by_age_group",
     "Most age groups rate older films higher. The 18–24 group’s ratings rise until about 1970, when the curves converge and turn downward."),
    ("histogram", "histogram", "movies_by_release_year",
     "Movies released from 1990 to 2000 make up 63% of MovieLens 1M. The catalog has only about ten films per year from 1930 to 1949."),
    ("catalog", "catalog", "ml25m_selection_and_full_catalog",
     "Using the same ratings, early films in the 1M subset average about 0.4 stars more than in the full 25M catalog. The gap largely disappears for recent releases."),
]


def png(name):
    return base64.b64encode((Path("figures") / (name + ".png")).read_bytes()).decode()


def build(source):
    # A file: URL cannot reliably download a sibling file in Chrome.
    script = Path(f"viewer/{NAME}.js").read_text().replace(
        'link.download = "";', 'link.download = fallback.dataset.filename;')

    data = base64.b64encode((Path(source) / (NAME + ".json")).read_bytes()).decode()
    figures = "\n".join(
        f'<figure id="media-taste-{key}" class="release-plot" data-media-taste="{kind}">'
        f'<img src="data:image/png;base64,{png(image)}" data-filename="{image}.png" alt="{alt}"></figure>'
        for key, kind, image, alt in charts)
    return f"""<!doctype html>
<html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Have Movies Gotten Worse? · Stanichor</title>
<style>
* {{ box-sizing: border-box }}
body {{ max-width: 1120px; margin: auto; background: #edf4fa; padding: 0 10px }}
button, summary {{ cursor: pointer }}
{Path("viewer/table.css").read_text()}
{Path(f"viewer/{NAME}.css").read_text()}
</style>
<main class="site-content">
{figures}
</main>
<script>{Path("viewer/chart-data.js").read_text()}</script>
<script data-src="data:application/json;base64,{data}">{script}</script>
</html>
"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--refit", action="store_true")
    fresh = parser.parse_args().refit
    Path("refit.html" if fresh else "index.html").write_text(build("work" if fresh else "results"), encoding="utf8")
