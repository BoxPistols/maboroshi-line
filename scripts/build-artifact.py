#!/usr/bin/env python3
"""アーティファクト版（Claudeの探索・プロフィールに載せる版）を index.html から作る。

使い方: python3 scripts/build-artifact.py [出力先フォルダ]（既定は dist-artifact/）

Vercel版との違い:
- ページの外枠（doctype、head、body）と、アプリ用の設定（manifest、アイコン、OG）を外す。
  アーティファクトは公開時に外枠を付け直すため
- 探索で見つけてもらうための説明（claude:search）と、表紙画像（thumb.jpg）を付ける
- 駅の部品（.glb）はアーティファクトで配れない種類なので、JSONに包んで添え、ページの中で元に戻す
- 「番号付きリンク」を、枠の内側のアドレスではなく公開ページのアドレスで作る
- 保存（光の輪、旅の履歴など）は各利用者のブラウザ（localStorage）だけにする。Claude側の保存場所（db）には
  問い合わせない。世界中の人が開いたときに、保存の許可を求める表示を出さないため。公開時の capabilities は {}

公開は Claude の Artifact で、出力先の index.html を file_path、models/*.json と thumb.jpg を files にし、capabilities は {} で行う。
"""
import base64, json, os, re, shutil, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'dist-artifact'))
ARTIFACT_URL = 'https://claude.ai/artifact/VQAUq1DxmLsGBY52FkZxhk'
SEARCH = ('A 3D clock and ambient screen you can leave running. Eight imaginary worlds joined by one railway: '
          'a harbor town, a cosmic desert, an undersea city, a snowfield station, floating isles, a glowing forest, '
          'a mirror salt flat and a glasshouse. The sky, the light and the clock follow your own local time wherever you are, '
          'so it works as a desk clock, a screensaver or a standby screen; standby mode hides the controls and shows the time large. '
          'Or walk around, touch things that answer with sound and light, and ride a steam train between worlds. '
          'Each world has its own music. In English and Japanese.')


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
    page = head + '\n' + body
    page = must_replace(page, "new m.GLTFLoader().load('models/'+name+'.glb',gl=>{",
                        "(L=>({load:(u,a,b,c)=>fetch('models/'+name+'.json').then(r=>r.json()).then(j=>{const t=atob(j.glb),u8=new Uint8Array(t.length);"
                        "for(let i=0;i<t.length;i++)u8[i]=t.charCodeAt(i);L.parse(u8.buffer,'',a,c);}).catch(c)}))(new m.GLTFLoader()).load('models/'+name+'.glb',gl=>{")
    page = must_replace(page, "const url=location.href.split('#')[0]+'#'+curKey();", f"const url='{ARTIFACT_URL}#'+curKey();")
    page = must_replace(page, "if(window.claude&&claude.use){const db=await claude.use('db'),user=await claude.use('user');",
                        "if(false){const db=null,user=null;")

    shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(os.path.join(OUT, 'models'))
    open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8').write(page)
    for f in sorted(os.listdir(os.path.join(ROOT, 'models'))):
        if f.endswith('.glb'):
            data = base64.b64encode(open(os.path.join(ROOT, 'models', f), 'rb').read()).decode()
            json.dump({'glb': data}, open(os.path.join(OUT, 'models', f[:-4] + '.json'), 'w'))
    thumb = os.path.join(ROOT, 'docs', 'artifact-thumb.jpg')
    if os.path.exists(thumb):
        shutil.copy(thumb, os.path.join(OUT, 'thumb.jpg'))
    print(json.dumps({'out': OUT, 'files': sorted(os.listdir(OUT)) + sorted('models/' + x for x in os.listdir(os.path.join(OUT, 'models')))}, ensure_ascii=False))


main()
