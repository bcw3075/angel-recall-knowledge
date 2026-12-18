"""Code review RK-21: every push to `main` is a release (Foundry installs whatever `main` holds), and the
pre-push hook that guards it is off in a fresh clone. This check runs on GitHub for every push: it fails
loudly when the committed zip doesn't hold exactly the source files (a push that skipped the gate) or its
manifest's version differs from module.json's. Run: python3 tools/release-check.py"""
import json, sys, zipfile, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
cfg = json.loads((root / ".modtools.json").read_text())
zpath = root / cfg["zip"]["path"]
bad = []
with zipfile.ZipFile(zpath) as z:
    names = {n for n in z.namelist() if not n.endswith("/")}
    want = set()
    for inc in cfg["zip"]["include"]:
        p = root / inc
        files = [p] if p.is_file() else [f for f in p.rglob("*") if f.is_file()]
        want |= {str(f.relative_to(root)).replace("\\", "/") for f in files}
    for n in sorted(want - names): bad.append(f"missing from the zip: {n}")
    for n in sorted(names - want): bad.append(f"in the zip but not in the source: {n}")
    for n in sorted(want & names):
        if z.read(n) != (root / n).read_bytes(): bad.append(f"differs from the source: {n}")
    if "module.json" in names:
        zv = json.loads(z.read("module.json")).get("version")
        sv = json.loads((root / "module.json").read_text()).get("version")
        if zv != sv: bad.append(f"version: zip {zv}, module.json {sv}")
if bad:
    print("The committed zip is not the gate's build of this tree (run the gate before pushing to main):")
    print("\n".join(f"  - {b}" for b in bad))
    sys.exit(1)
print(f"release check: {zpath.name} matches the source ({len(want)} files)")
