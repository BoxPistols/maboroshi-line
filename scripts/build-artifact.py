#!/usr/bin/env python3
"""アーティファクト版（Claudeの探索・プロフィールに載せる版）を index.html から作る。

使い方: python3 scripts/build-artifact.py [出力先フォルダ] [--full]（既定は dist-artifact/）
--full を付けると、外枠（doctype、html、head、body）も付ける。外枠を付け直さない公開のしかた（コネクタの publish_files）で使う

Vercel版との違い:
- ページの外枠（doctype、head、body）と、アプリ用の設定（manifest、アイコン、OG）を外す。
  アーティファクトは公開時に外枠を付け直すため
- 訪問数の計測（Vercel Web Analytics）の塊を外す
- 探索で見つけてもらうための説明（claude:search）と、表紙画像（thumb.jpg）を付ける
- 駅の部品（.glb）はアーティファクトで配れない種類なので、JSONに包んで添え、ページの中で元に戻す
- 「番号付きリンク」を、枠の内側のアドレスではなく公開ページのアドレスで作る
- 保存（光の輪、旅の履歴など）は各利用者のブラウザ（localStorage）だけにする。Claude側の保存場所（db）には
  問い合わせない。世界中の人が開いたときに、保存の許可を求める表示を出さないため。公開時の capabilities は {}

公開は Claude の Artifact で、出力先の index.html を file_path、models/*.json と thumb.jpg を files にし、capabilities は {} で行う。
"""
import base64, json, os, re, shutil, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FULL = '--full' in sys.argv[1:]
ARGS = [a for a in sys.argv[1:] if a != '--full']
OUT = os.path.abspath(ARGS[0] if ARGS else os.path.join(ROOT, 'dist-artifact'))
MARK = '.artifact-build'
ARTIFACT_URL = 'https://claude.ai/artifact/VQAUq1DxmLsGBY52FkZxhk'
SEARCH = ('A 3D clock and ambient screen you can leave running. Eight imaginary worlds joined by one railway: '
          'a harbor town, a cosmic desert, an undersea city, a snowfield station, floating isles, a glowing forest, '
          'a mirror salt flat and a glasshouse. The sky, the light and the clock follow your own local time wherever you are, '
          'so it works as a desk clock, a screensaver or a standby screen with a large clock. '
          'Or walk around, touch things that answer with sound and light, and ride a steam train between worlds. '
          'Each world has its own music and five sound fragments to gather. In English and Japanese.')


# 公開時に付く外枠と同じもの（--full のとき）
WRAP_HEAD = ('<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover">'
             '<style>:root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}'
             'html{scroll-padding-top:env(safe-area-inset-top,0px)}body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}'
             'img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}</style></head><body>')
WRAP_TAIL = '\n</body></html>'


def must_replace(s, old, new):
    if s.count(old) != 1:
        sys.exit(f'見つからない、または複数あります: {old[:80]}')
    return s.replace(old, new)


def main():
    src = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    head = src[src.index('<head>') + 6:src.index('</head>')]
    body = src[src.index('<body'):src.rindex('</body>')]
    body = body[re.match(r'<body[^>]*>', body).end():]
    head = re.sub(r'<link rel="(manifest|apple-touch-icon|icon)"[^>]*>\n?', '', head)
    head = re.sub(r'<meta (name|property)="(apple-[^"]*|og:[^"]*|twitter:[^"]*|theme-color|mobile-web-app-capable)"[^>]*>\n?', '', head)
    head = re.sub(r'<meta charset[^>]*>\n?|<meta name="viewport"[^>]*>\n?', '', head)
    head = must_replace(head, '<title>Maboroshi Line</title>',
                        '<title>Maboroshi Line</title>\n<link rel="artifact-thumbnail" href="thumb.jpg">\n'
                        f'<meta name="claude:search" content="{SEARCH}">\n<meta name="claude:viewport-fit-sides" content="cover">')
    head, n = re.subn(r'<script>\n/\* 訪問数と流入元（Vercel Web Analytics）.*?</script>\n', '', head, flags=re.S)
    if n != 1 or '_vercel/insights' in head + body:
        sys.exit('訪問数の計測の塊を外せませんでした')
    page = head + '\n' + body
    page = must_replace(page, "new m.GLTFLoader().load('models/'+name+'.glb',gl=>{",
                        "(L=>({load:(u,a,b,c)=>fetch('models/'+name+'.json').then(r=>r.json()).then(j=>{const t=atob(j.glb),u8=new Uint8Array(t.length);"
                        "for(let i=0;i<t.length;i++)u8[i]=t.charCodeAt(i);L.parse(u8.buffer,'',a,c);}).catch(c)}))(new m.GLTFLoader()).load('models/'+name+'.glb',gl=>{")
    page = must_replace(page, "const u=new URL(location.href);u.searchParams.delete('dev');/* 点検の印は渡さない（受け取った人が裏の世界に入れてしまうため） */u.hash=curKey();const url=u.href;", f"const url='{ARTIFACT_URL}#'+curKey();")
    page = must_replace(page, "if(window.claude&&claude.use){const db=await claude.use('db'),user=await claude.use('user');",
                        "if(false){const db=null,user=null;")

    models_dir = os.path.join(ROOT, 'models')
    if not os.path.isdir(models_dir):
        sys.exit(f'駅の部品のフォルダがありません: {models_dir}')
    # 出力先を消して作り直すので、元のファイル（index.html、models/、表紙画像）を含む場所や、その中を指したら止める
    out_real = os.path.realpath(OUT)
    sources = [os.path.join(ROOT, 'index.html'), models_dir, os.path.join(ROOT, 'docs', 'artifact-thumb.jpg')]
    for src_path in sources:
        sr = os.path.realpath(src_path)
        if os.path.commonpath([sr, out_real]) in (out_real, sr):
            sys.exit(f'この出力先は使えません（元のファイルを消してしまうため）: {OUT}')
    # 消すのは、前回このスクリプトが書いたファイル（目印のファイルに一覧を残す）だけが入ったフォルダか、空のフォルダに限る
    if os.path.exists(OUT):
        found = set()
        for d, dirs, files in os.walk(OUT, followlinks=False):
            for x in files + dirs:
                full = os.path.join(d, x)
                rel = os.path.relpath(full, OUT).replace(os.sep, '/')
                # フォルダは models だけ、ファイルは一覧どおりの通常のファイルだけを認める。リンクはどれも認めない
                if os.path.islink(full) or (x in dirs and rel != 'models') or (x in files and not os.path.isfile(full)):
                    rel += ' (種類が違う)'
                found.add(rel)
        listed = set()
        try:
            with open(os.path.join(OUT, MARK), encoding='utf-8') as fh:
                listed = set(json.load(fh)['files']) | {MARK}
        except (OSError, ValueError, KeyError, TypeError):
            pass
        extra = sorted(found - listed - {'models'})
        if extra:
            sys.exit(f'出力先にこのスクリプトが作っていないファイルがあります（{", ".join(extra[:3])}）。'
                     f'空のフォルダか、新しい名前を指定してください: {OUT}')
        shutil.rmtree(OUT)
    os.makedirs(os.path.join(OUT, 'models'))
    with open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8') as fh:
        fh.write(WRAP_HEAD + '\n' + page + WRAP_TAIL if FULL else page)
    for f in sorted(os.listdir(models_dir)):
        if f.endswith('.glb'):
            with open(os.path.join(models_dir, f), 'rb') as fh:
                data = base64.b64encode(fh.read()).decode()
            with open(os.path.join(OUT, 'models', f[:-4] + '.json'), 'w') as fh:
                json.dump({'glb': data}, fh)
    thumb = os.path.join(ROOT, 'docs', 'artifact-thumb.jpg')
    if os.path.exists(thumb):
        shutil.copy(thumb, os.path.join(OUT, 'thumb.jpg'))
    written = sorted(os.path.relpath(os.path.join(d, x), OUT).replace(os.sep, '/') for d, _, fs in os.walk(OUT) for x in fs)
    with open(os.path.join(OUT, MARK), 'w', encoding='utf-8') as fh:
        json.dump({'note': 'scripts/build-artifact.py の出力先。作り直すときは、ここに並ぶファイルだけがある場合に限って消す', 'files': written}, fh, ensure_ascii=False)
    print(json.dumps({'out': OUT, 'files': sorted(os.listdir(OUT)) + sorted('models/' + x for x in os.listdir(os.path.join(OUT, 'models')))}, ensure_ascii=False))


main()
