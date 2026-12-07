---
name: station-glb
description: 駅の待合室・時計・ベンチ・ホームの縁石と骨組み（models/*.glb）を直す・作り足す・書き出し直すときの手順。元はblender-ai-guideのmaboroshi-station/のBlenderスクリプトで、glbはそこで作ってここへ写す。Triggers: glb, 待合室, 駅の時計, ベンチ, 縁石, ホームの骨組み, Blender, 焼き付け, 書き出し直す, models/, 内装, 灯り, 硝子.
---

# 駅のBlenderの部品を直す

部品の一覧、コードとの約束、作業で分かったことは`docs/blender-parts.md`にある。先にそれを読む。

## 前提

- glbはこのリポジトリで直接直さない。元のスクリプト（blender-ai-guideの`maboroshi-station/`）を直し、作り直して写す
- blender-ai-guideが手元に無ければ、`/Users/ai/dev/design/3D/blender-ai-guide`のように取ってきて、`docs/setup.md`の手順でBlender 5.2 LTSと`bl.sh`を用意する
- `bl.sh`とgitは、Claude Codeのsandboxの外で実行する
- Blenderを`bl.sh`（画面なし）で動かしたか、MCP（画面のBlender）で動かしたかを、報告に毎回書く。画面のBlenderのファイルは、利用者に聞いてから保存する

## 手順

1. blender-ai-guideで、部品を作るスクリプト（`build_room.py`など）を直す。1つのスクリプトで変えるのは1か所だけにし、何度流しても同じ結果になるようにする
2. `bl.sh`でスクリプトを流し、続けて`bake_export.py`で焼いて、このリポジトリの`models/`へ書き出す。コマンドは`docs/blender-parts.md`の「作り直しの手順」にある
3. `docs/blender-parts.md`の「コードとの約束」を確かめる。物の名前（`Glass`、`Lamp`）を変えたり、原点や向きを変えたりしたら、`index.html`の`roomGlb()`や`putGlb()`の側も直す
4. ローカルで配信し、`?dev`を付けて開いて撮る。時刻は`__dev.setTod(h)`、視点は`__dev.view(p,l)`（駅の原点からの座標）で決める。昼（12時）と夜（22時）の両方を撮り、画像を見て確かめる。読み込むたびにURLの問い合わせ（`?`の後ろ）を変える
5. 点検画面の「真っ黒・色抜けの素材を探す」で何も見つからないこと、エラーが0であることを確かめる
6. blender-ai-guideでは、`blender-record`スキルの手順で`docs/works.md`に節を足し、スクリプトと`.blend`と一緒にコミットする
7. このリポジトリでは、glbと`index.html`の変更をブランチにコミットしてPRを作る。PRの本文には、変更前後の画像と、blender-ai-guideの記録の節を書く

## コミットの前のフック

`.claude/settings.json`のフックが、`git commit`の前に`.claude/hooks/check-glb.py`を流す。確かめるのは、コミットされるインデックスの中身。同じコマンドで`git add`してからコミットするときと、`commit -a`のときは、作業ツリーの中身も確かめる。次のどれかに当たると、コミットを止めて理由を返す。

- glbとして読めない（先頭が`glTF`のバージョン2でない、見出しの全長と実際の大きさが違う、チャンクが途中で切れている）
- 部品1つが2MBを超える、または合わせて3MBを超える
- `station_room_harbor.glb`に、名前に`Glass`か`Lamp`を含む物が無い

手で確かめるときは`python3 .claude/hooks/check-glb.py --check`を流す。
