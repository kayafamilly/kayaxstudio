"""Build the compact, attributed ROME index used by VibeTest.

Source: France Travail ROME 4.0 open-data JSON export, version 61 (15 June 2026).
License: https://www.francetravail.org/files/live/sites/peorg/files/documents/Statistiques-et-analyses/Open-data/ROME/rome_licence_ouverte.pdf
"""

import json
import urllib.request
import zipfile
from io import BytesIO
from pathlib import Path


SOURCE = "https://api.francetravail.fr/api-nomenclatureemploi/v1/open-data/json"
OUTPUT = Path(__file__).with_name("rome.json")


def items(groups):
    return [item["libelle"] for group in groups for item in group.get("items", [])]


with urllib.request.urlopen(SOURCE, timeout=60) as response:
    archive = zipfile.ZipFile(BytesIO(response.read()))

file_name = next(
    name for name in archive.namelist() if name.startswith("unix_fiche_emploi_metier_")
)
fiches = json.loads(archive.read(file_name).decode("cp1252"))

entries = []
for fiche in fiches:
    competences = fiche.get("competences") or {}
    savoir_faire = items((competences.get("savoir_faire") or {}).get("enjeux") or [])
    savoir_etre = items(
        (competences.get("savoir_etre_professionnel") or {}).get("enjeux") or []
    )
    savoirs = items((competences.get("savoirs") or {}).get("categories") or [])
    entries.append(
        {
            "code": fiche["rome"]["code_rome"],
            "title": fiche["rome"]["intitule"],
            "names": [a["libelle"] for a in fiche.get("appellations", [])],
            "definition": fiche.get("definition") or "",
            "skills": (savoir_faire[:15] + savoir_etre[:5] + savoirs[:8]),
        }
    )

OUTPUT.write_text(
    json.dumps(
        {
            "source": "France Travail — ROME 4.0",
            "sourceUrl": "https://www.francetravail.org/opendata/repertoire-operationnel-des-meti.html?type=article",
            "updated": "2026-06-15",
            "version": 61,
            "entries": entries,
        },
        ensure_ascii=False,
        separators=(",", ":"),
    ),
    encoding="utf-8",
)
print(f"Wrote {len(entries)} ROME entries to {OUTPUT}")
