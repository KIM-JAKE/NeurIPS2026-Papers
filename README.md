# NeurIPS 2026 Sydney Poster Guide

**[Open the live guide](https://kim-jake.github.io/NeurIPS2026-Papers/).**

For a local preview, open `docs/index.html` or serve `docs` from a static server. GitHub Pages publishes the `docs` directory. Browser storage keeps the visit list on the device. Opening the HTTPS site online once prepares its app shell and poster data for offline browsing. Shared visit URLs contain paper IDs and priorities.

The catalog covers the six Sydney main-conference poster sessions and links to the official Sydney program for other events. The source feed is supplemented with four posters verified against the official calendar and poster pages. See `scripts/sydney_calendar_posters.json` for the entries.

The Venue plan redraws the exhibition halls and their access points from the [ICC Level 1 plan](https://iccsydney.com.au/ICC-Sydney-Level-One-Floorplan). Poster boards arranges the official board numbers in a schematic grid. The NeurIPS program assigns the room Halls 1–4 and supplies no coordinates tying individual boards to specific halls.

Rebuild the static program bundle with Python 3.10 or later.

```sh
python3 scripts/build_data.py
```
