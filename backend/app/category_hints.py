"""Lightweight keyword → category hints (MVP stand-in for ML). Matches app category labels."""

from __future__ import annotations

_CATEGORY_KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    (
        "Outerwear",
        (
            "jacket",
            "coat",
            "blazer",
            "parka",
            "vest",
            "anorak",
            "bomber",
            "windbreaker",
            "overcoat",
        ),
    ),
    (
        "Tops",
        (
            "top",
            "shirt",
            "blouse",
            "tee",
            "t-shirt",
            "tshirt",
            "tank",
            "sweater",
            "hoodie",
            "cardigan",
            "polo",
            "henley",
            "camisole",
            "crop",
        ),
    ),
    ("Jeans", ("jean", "denim")),
    (
        "Trousers",
        (
            "trouser",
            "pant",
            "chino",
            "khaki",
            "slack",
            "cargo",
            "corduroy",
            "legging",
        ),
    ),
    (
        "Dresses",
        (
            "dress",
            "gown",
            "skirt",
            "jumpsuit",
            "romper",
        ),
    ),
    (
        "Shoes",
        (
            "shoe",
            "sneaker",
            "boot",
            "sandal",
            "heel",
            "loafer",
            "oxford",
            "mule",
            "flat",
            "trainer",
        ),
    ),
    (
        "Accessories",
        (
            "belt",
            "hat",
            "cap",
            "scarf",
            "bag",
            "purse",
            "watch",
            "jewelry",
            "sunglass",
            "tie",
            "bowtie",
            "glove",
            "wallet",
        ),
    ),
    (
        "Undergarments",
        (
            "bra",
            "underwear",
            "sock",
            "boxer",
            "brief",
            "lingerie",
        ),
    ),
]


def suggest_category_from_text(*parts: str | None) -> str | None:
    blob = " ".join(p for p in parts if p).strip().lower()
    if not blob:
        return None

    for label, keywords in _CATEGORY_KEYWORDS:
        for keyword in keywords:
            if keyword in blob:
                return label

    return None
