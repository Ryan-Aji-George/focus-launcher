"""Print the centre "x y" of a node in a uiautomator dump.

usage: find_node.py dump.xml TEXT [first|last|contains]
Matches text or content-desc exactly (or as a substring with "contains").
Exits 1 when nothing matches.
"""
import re
import sys
import xml.etree.ElementTree as ET


def main():
    path, target = sys.argv[1], sys.argv[2]
    mode = sys.argv[3] if len(sys.argv) > 3 else "first"
    try:
        root = ET.parse(path).getroot()
    except Exception:
        sys.exit(1)
    hits = []
    for n in root.iter("node"):
        t = (n.get("text") or "").strip()
        d = (n.get("content-desc") or "").strip()
        ok = (target in t or target in d) if mode == "contains" else (t == target or d == target)
        if not ok:
            continue
        m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", n.get("bounds") or "")
        if not m:
            continue
        x1, y1, x2, y2 = map(int, m.groups())
        if x2 <= x1 or y2 <= y1:
            continue
        hits.append(((x1 + x2) // 2, (y1 + y2) // 2))
    if not hits:
        sys.exit(1)
    hits.sort(key=lambda p: (p[1], p[0]))
    x, y = hits[-1] if mode == "last" else hits[0]
    print(x, y)


if __name__ == "__main__":
    main()
