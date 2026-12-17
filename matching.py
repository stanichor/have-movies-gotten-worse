import re
import unicodedata

# Some ML1M rows are duplicates of another ML1M row; the reference ID is
# counted only once. Ambiguous fuzzy matches are deliberately not accepted.
REMAPPED_IDS = {
    545: 6055, 557: 8739, 578: 6531, 669: 6918, 811: 860,
    863: 193303, 978: 4970, 1108: 6677, 1205: 4006, 1294: 5060,
    1362: 4424, 1494: 6425, 1741: 1795, 1758: 2563, 1868: 6474,
    2645: 5649, 3366: 6808, 3416: 6460, 3482: 72267, 3532: 5560,
    3589: 54605, 3842: 5717, 3935: 6910,
}
# Clubland/Cloudland is unresolved. The same-ID entry for Kill Baby Kill is
# a different title; link the actual title to 54605, and exclude the old ID
# as a conservative treatment of the possibility of an original title error.
AMBIGUOUS_REFERENCE_IDS = {2588, 3589}
MATCH_SOURCES = {
    545: "https://apmd.prism.uvsq.fr/Publications/Rapports/Extraction%20and%20Integration%20of%20MovieLens%20and%20IMDb%20Data_Veronika%20Peralta.pdf",
    2684: "https://www.cinemaparadiso.co.uk/rentals/promise-her-anything-230798.html",
}

def release_year(title):
    match = re.search(r"\((\d{4})\)\s*$", title)
    return int(match.group(1)) if match else None


def title_key(title):
    """A conservative title check; differences remain for manual review."""
    title = re.sub(r"\([^)]*\)", "", title).strip()
    title = re.sub(r"(.+), (The|A|An)$", r"\2 \1", title, flags=re.I)
    title = unicodedata.normalize("NFKD", title).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]", "", title.lower())



def link(old, new, output):
    """Replay reviewed exceptions for the pinned datasets. Keep title pairs local."""
    import csv
    included = set()
    with output.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(["id_1m", "title_1m", "id_25m", "title_25m", "status", "source"])
        for mid, title in old.items():
            if mid in REMAPPED_IDS:
                target, status = REMAPPED_IDS[mid], "remapped"
            elif mid in AMBIGUOUS_REFERENCE_IDS or mid not in new:
                target, status = None, "conflict" if mid in new else "missing"
            else:
                target = mid
                if title_key(title) != title_key(new[mid]):
                    status = "reviewed alias or correction"
                elif release_year(title) != release_year(new[mid]):
                    status = "year changed"
                else:
                    status = "consistent"
            if target is not None:
                included.add(target)
            writer.writerow([mid, title, target, new.get(target), status, MATCH_SOURCES.get(mid)])
    return included - AMBIGUOUS_REFERENCE_IDS
