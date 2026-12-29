# このリポジトリでの作業の決まり

まぼろし線は、`index.html`の1つのファイルで動く3Dの作品です。しくみは`ARCHITECTURE.md`、見た目の決まりは`DESIGN.md`にあります。利用者への説明は日本語で行います。

## 駅のBlenderの部品

- `models/*.glb`（駅の待合室・時計・ベンチ・ホームの縁石と骨組み）は、別のリポジトリBoxPistols/blender-ai-guideの`maboroshi-station/`で作って写したものです。ここで直接直さず、元のスクリプトから作り直します
- 部品を直すときは`station-glb`スキル（`.claude/skills/station-glb/SKILL.md`）の手順に従います。部品の一覧、コードとの約束、作業で分かったことは`docs/blender-parts.md`にあります
- `git commit`の前に、フック（`.claude/hooks/check-glb.py`）がglbの大きさと、コードが頼る物の名前（`Glass`、`Lamp`）を確かめます
- Blenderを動かす`bl.sh`とgitは、Claude Codeのsandboxの外で実行します。Blenderを画面なしで動かしたか、画面のBlenderで動かしたかを、報告に毎回書きます

## 確かめ方

- ローカルで配信し、`?dev`を付けて開くと点検画面が出ます。`__dev.setTod(h)`で時刻、`__dev.view(p,l)`で視点（駅の原点からの座標）を決めて撮ります
- 見た目に関わる変更は、昼（12時）と夜（22時）の両方を撮って確かめます
- Playwrightで撮るときは、読み込むたびにURLの問い合わせ（`?`の後ろ）を変えます。`#`の後ろだけを変えても読み込み直されません
- PRでは、8つのワールドと裏の世界（`?dev#echo-40`）をURLで直接開いてページのエラーが無いかをCI（`.github/workflows/smoke.yml`、`tests/smoke.cjs`）が確かめます。手元でCDNに届かないときは `CDN_DIR` に three を置いて代わりに返せます
- 言葉の切り替え（選んでいなければ、端末の言語が日本語か端末の時刻が日本なら日本語・それ以外は英語で始まる。切り替えは保持、英語の画面に日本語が残らない）は `tests/i18n.cjs` がCIで確かめます。文言を足したら `index.html` の辞書にも英語を足します
- 音のかけら（拾う、鳴る、残る、40個で裏の世界が開く）は `tests/shards.cjs` がCIで確かめます
- 起動画面が終わると `body` に `ready` が付きます。自動で開くときはこれを待ちます。`?dev` なしで開くときは、先に `localStorage` の `town.start` を `0` にすると音の問いを飛ばせます
- 歩いて行ける場所（沖の東屋・大きな木の島・海底の見晴らし台）は `tests/places.cjs` がCIで確かめます
- アーティファクト版は `python3 scripts/build-artifact.py dist-artifact --full` で作り、`main` へのマージに合わせて公開し直します（自動では変わりません）
- `main`にpushするとVercelに配信されます。変更はブランチからPRで入れます
