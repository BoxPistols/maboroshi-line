#!/usr/bin/env python3
"""駅の部品のglb（models/*.glb）を、git commitの前に確かめる。

Claude CodeのPreToolUseフックとして、Bashのコマンドを標準入力のJSONで受け取る。
gitのcommitサブコマンドを含まないコマンドでは何もしない。問題があれば理由を標準エラーに出し、終了コード2でコミットを止める。
確かめるのは、コミットされるインデックスの中身。同じコマンドでgit addしてからコミットするときや、commit -aのときは、作業ツリーの中身も確かめる。
手で流すときは`--check`を付ける（インデックスと作業ツリーの両方を確かめる）。
"""
import json
import os
import re
import shlex
import struct
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MAX_ONE = 2 * 1024 * 1024
MAX_ALL = 3 * 1024 * 1024
# index.htmlのroomGlb()が名前で素材を差し替える物。名前が変わると窓と灯りが夜に光らなくなる
ROOM_NAMES = {"station_room_harbor.glb": ("Glass", "Lamp")}
# gitの前に付けられる、値を1つ取る全体のオプション
GIT_OPTS_WITH_VALUE = {"-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path"}


def names_in_glb(data):
    """glbの形を確かめ、ノードとメッシュの名前を返す。three.jsのGLTFLoaderは物にノードの名前を付ける"""
    if len(data) < 20:
        raise ValueError("短すぎる")
    magic, ver, length = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or ver != 2:
        raise ValueError("glTFのバージョン2ではない")
    if length != len(data):
        raise ValueError(f"ヘッダーの全長{length}バイトと、実際の{len(data)}バイトが違う")
    doc = None
    pos = 12
    while pos < length:
        if pos + 8 > length:
            raise ValueError("チャンクの見出しが途中で切れている")
        size, kind = struct.unpack_from("<I4s", data, pos)
        end = pos + 8 + size
        if end > length:
            raise ValueError(f"{kind.decode(errors='replace').strip()}チャンクが途中で切れている")
        if doc is None:
            if kind != b"JSON":
                raise ValueError("最初のチャンクがJSONではない")
            doc = json.loads(data[pos + 8:end])
        pos = end
    if doc is None:
        raise ValueError("JSONチャンクが無い")
    return [n.get("name", "") for n in doc.get("nodes", [])] + [m.get("name", "") for m in doc.get("meshes", [])]


def git(*args):
    return subprocess.run(["git", "-C", ROOT, *args], capture_output=True, check=True).stdout


def index_files():
    """インデックス（コミットされる中身）にあるmodels/*.glbを、名前と中身の組で返す"""
    out = {}
    for line in git("ls-files", "-s", "--", "models/").decode().splitlines():
        meta, path = line.split("\t", 1)
        if path.endswith(".glb"):
            out[os.path.basename(path)] = git("cat-file", "blob", meta.split()[1])
    return out


def worktree_files():
    d = os.path.join(ROOT, "models")
    out = {}
    if os.path.isdir(d):
        for name in sorted(os.listdir(d)):
            if name.endswith(".glb"):
                with open(os.path.join(d, name), "rb") as f:
                    out[name] = f.read()
    return out


def problems(files, where):
    out = []
    total = 0
    for name, data in sorted(files.items()):
        total += len(data)
        if len(data) > MAX_ONE:
            out.append(f"{where}の{name}: {len(data) // 1024}KBで、部品1つの目安の2MBを超えている")
        try:
            names = names_in_glb(data)
        except Exception as e:  # 壊れたglbはコミットさせない
            out.append(f"{where}の{name}: glbとして読めない（{e}）")
            continue
        for want in ROOM_NAMES.get(name, ()):
            if not any(want in n for n in names):
                out.append(f"{where}の{name}: 名前に{want}を含む物が無い。index.htmlのroomGlb()が素材を差し替えられない")
    if total > MAX_ALL:
        out.append(f"{where}のmodels/のglbが合わせて{total // 1024}KBで、目安の3MBを超えている")
    return out


def git_subcommands(cmd):
    """シェルのコマンドを&&・;・|などで区切り、gitのサブコマンドと残りの引数を返す"""
    found = []
    for seg in re.split(r"&&|\|\||[;|&\n]", cmd):
        try:
            words = shlex.split(seg)
        except ValueError:
            words = seg.split()
        if "git" not in words:
            continue
        rest = words[words.index("git") + 1:]
        while rest and rest[0].startswith("-"):
            opt = rest.pop(0)
            if opt in GIT_OPTS_WITH_VALUE and rest:
                rest.pop(0)
        if rest:
            found.append((rest[0], rest[1:]))
    return found


def main():
    if "--check" in sys.argv:
        found = problems(index_files(), "インデックス") + problems(worktree_files(), "作業ツリー")
    else:
        try:
            cmd = json.load(sys.stdin).get("tool_input", {}).get("command", "")
        except Exception:
            return 0
        subs = git_subcommands(cmd)
        commits = [args for sub, args in subs if sub == "commit"]
        if not commits:
            return 0
        found = problems(index_files(), "インデックス")
        # まだインデックスに入っていないが、このコマンドでコミットされる作業ツリーの中身
        adds = any(sub == "add" for sub, _ in subs)
        all_flag = any(a in ("-a", "--all") or re.fullmatch(r"-[A-Za-z]*a[A-Za-z]*", a) for args in commits for a in args)
        if adds or all_flag:
            found += problems(worktree_files(), "作業ツリー")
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
