"""Build a compact, Sydney-only catalog from the public NeurIPS program."""
import argparse
import json
import re
from pathlib import Path
from urllib.parse import urljoin, urlparse
from urllib.request import urlopen

FEED = "https://neurips.cc/static/virtual/data/neurips-2026-orals-posters.json"
OUTPUT = Path(__file__).resolve().parents[1] / "docs" / "program.js"
SUPPLEMENT = Path(__file__).with_name("sydney_calendar_posters.json")
SESSION = re.compile(r"Sydney Poster Session ([1-6])")
BOARD = re.compile(r"#S([0-9]{1,2})([0-9]{2})")


def http_url(value):
    if not value:
        return None
    url = value.strip()
    try:
        parsed = urlparse(url)
        if parsed.scheme in {"https", "http"} and parsed.hostname and not parsed.username and not parsed.password:
            return url
    except ValueError:
        return None
    return None


def compile_program(feed, calendar_posters):
    records = [row for row in feed["results"] if row["visible"]]
    feed_ids = {row["id"] for row in records}
    session_rows = {row["session"]: row for row in records if SESSION.fullmatch(row["session"] or "")}
    # These posters are present in the official calendar and have board assignments
    # on their detail pages. Prefer the main feed as soon as it includes their IDs.
    for extra in calendar_posters:
        if extra["id"] in feed_ids:
            continue
        session = f"Sydney Poster Session {extra['session']}"
        slot = session_rows[session]
        records.append(dict(id=extra["id"], name=extra["name"], session=session,
                            starttime=slot["starttime"], endtime=slot["endtime"],
                            parent_id=slot["parent_id"], poster_position=extra["board"],
                            eventtype="Poster", decision=None, topic=extra["topic"],
                            authors=[{"fullname": author} for author in extra["authors"]],
                            virtualsite_url=extra["path"], paper_url=None, url=None))
    posters = sorted(
        (row for row in records if SESSION.fullmatch(row["session"] or "")),
        key=lambda row: (row["session"], row["name"].casefold(), row["id"]),
    )
    unique_posters = {}
    for row in posters:
        previous = unique_posters.setdefault(row["id"], row)
        for field in ("session", "poster_position", "paper_url"):
            if previous[field] != row[field]:
                raise ValueError(f"Conflicting {field} for poster {row['id']}")
    posters = list(unique_posters.values())
    poster_ids = set(unique_posters)
    sessions = {}
    talks = []
    for row in records:
        if row["eventtype"] != "Oral" or not row["starttime"] or not row["endtime"]:
            continue
        poster_id = next((p for p in row["related_events_ids"] if p in poster_ids), None)
        if poster_id:
            talks.append(dict(id=row["id"], paper=poster_id, title=row["name"],
                              room=row["room_name"], start=row["starttime"], end=row["endtime"],
                              url=urljoin(FEED, row["virtualsite_url"])))

    papers = []
    for row in posters:
        number = int(SESSION.fullmatch(row["session"])[1])
        slot = dict(id=number, start=row["starttime"], end=row["endtime"],
                    url=f"https://neurips.cc/virtual/2026/session/{row['parent_id']}")
        if number in sessions and sessions[number] != slot:
            raise ValueError(f"Inconsistent times or parent ID in session {number}")
        sessions[number] = slot
        label = (row["poster_position"] or "").strip()
        match = BOARD.fullmatch(label)
        position = list(map(int, match.groups())) if match else None
        decision = (row["decision"] or "").casefold()
        kind = next((key for key in ("oral", "spotlight") if key in decision), "poster")
        paper = dict(id=row["id"], title=row["name"], session=number,
                     board=label, position=position, kind=kind,
                     topic=(row["topic"] or "").replace("->", " / "),
                     authors=[a["fullname"] for a in row["authors"] if a["fullname"]],
                     official=urljoin(FEED, row["virtualsite_url"]),
                     paper=http_url(row["paper_url"]), project=http_url(row["url"]))
        papers.append({key: value for key, value in paper.items() if value})
    if set(sessions) != set(range(1, 7)):
        raise ValueError("Expected all six Sydney sessions")
    return dict(source=FEED, sessions=list(sessions.values()), papers=papers,
                orals=sorted(talks, key=lambda talk: talk["start"]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--feed", type=Path, help="Use an existing official feed snapshot")
    args = parser.parse_args()
    if args.feed:
        feed = json.loads(args.feed.read_text(encoding="utf-8"))
    else:
        with urlopen(FEED, timeout=60) as response:
            feed = json.load(response)
    program = compile_program(feed, json.loads(SUPPLEMENT.read_text(encoding="utf-8")))
    OUTPUT.write_text("window.SYDNEY_PROGRAM = " + json.dumps(
        program, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    print(f"{len(program['papers'])} posters, {len(program['sessions'])} sessions, "
          f"{len(program['orals'])} linked talks")


if __name__ == "__main__":
    main()
