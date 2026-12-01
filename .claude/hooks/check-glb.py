#!/usr/bin/env python3
"""駅の部品のglb（models/*.glb）を、git commitの前に確かめる。

Claude CodeのPreToolUseフックとして、Bashのコマンドを標準入力のJSONで受け取る。
git commit以外のコマンドでは何もしない。問題があれば理由を標準エラーに出し、終了コード2でコミットを止める。
手で流すときは`--check`を付ける。
"""
import json
import os
import re
import struct
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MODELS = os.path.join(ROOT, "models")
MAX_ONE = 2 * 1024 * 1024
MAX_ALL = 3 * 1024 * 1024
# index.htmlのroomGlb()が名前で素材を差し替える物。名前が変わると窓と灯りが夜に光らなくなる
ROOM_NAMES = {"station_room_harbor.glb": ("Glass", "Lamp")}


def node_names(path):
    with open(path, "rb") as f:
        head = f.read(12)
        if len(head) < 12:
            raise ValueError("短すぎる")
        magic, ver, _ = struct.unpack("<4sII", head)
        if magic != b"glTF" or ver != 2:
            raise ValueError("glTFのバージョン2ではない")
        size, kind = struct.unpack("<I4s", f.read(8))
        if kind != b"JSON":
            raise ValueError("最初のチャンクがJSONではない")
        doc = json.loads(f.read(size))
    return [n.get("name", "") for n in doc.get("nodes", [])] + [m.get("name", "") for m in doc.get("meshes", [])]


def problems():
    out = []
    if not os.path.isdir(MODELS):
        return out
    total = 0
    for name in sorted(os.listdir(MODELS)):
        if not name.endswith(".glb"):
            continue
        path = os.path.join(MODELS, name)
        size = os.path.getsize(path)
        total += size
        if size > MAX_ONE:
            out.append(f"{name}: {size // 1024}KBで、部品1つの目安の2MBを超えている")
        try:
            names = node_names(path)
        except Exception as e:  # 壊れたglbはコミットさせない
            out.append(f"{name}: glbとして読めない（{e}）")
            continue
        for want in ROOM_NAMES.get(name, ()):
            if not any(want in n for n in names):
                out.append(f"{name}: 名前に{want}を含む物が無い。index.htmlのroomGlb()が素材を差し替えられない")
    if total > MAX_ALL:
        out.append(f"models/のglbが合わせて{total // 1024}KBで、目安の3MBを超えている")
    return out


def main():
    if "--check" not in sys.argv:
        try:
            cmd = json.load(sys.stdin).get("tool_input", {}).get("command", "")
        except Exception:
            return 0
        if not re.search(r"\bgit\b.*\bcommit\b", cmd):
            return 0
    found = problems()
    if not found:
        if "--check" in sys.argv:
            print("models/のglbに問題はありません")
        return 0
    print("駅の部品のglbに問題があります（詳しくはdocs/blender-parts.md）:", file=sys.stderr)
    for p in found:
        print("- " + p, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
