"""Install a previously opened US-33 demo for scenarios tied to its exact catalog and bookings."""
from pathlib import Path
from subprocess import check_output


def seed_legacy_demo(page):
    date = page.evaluate("() => new Date().toLocaleDateString('sv-SE')")
    data = check_output(["node", "--input-type=module", "-e", """
        import { legacyDemo } from './fixtures/legacy-demo.js';
        console.log(JSON.stringify(legacyDemo(new Date(process.argv[1] + 'T12:00'))));
    """, date], cwd=Path(__file__).parent, text=True).strip()
    page.evaluate("s => localStorage['sophia.demo.v1'] = s", data)
    return data
