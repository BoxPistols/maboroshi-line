# 駅のBlenderの部品

駅の待合室・時計・ベンチ・ホームの縁石と骨組みは、Blenderで作って焼き付けたglbを`models/`から読み込みます。ほかの景色・生き物・模様は、今までどおり`index.html`のコードで作ります。

この文書は、部品を直したり作り足したりする人向けに、元のファイルの場所、作り直しの手順、コードとの約束、作業で分かったことをまとめたものです。手順だけを追うときは、スキル`.claude/skills/station-glb/SKILL.md`を使います。

## 部品と元のファイル

元のファイルは、別のリポジトリ[BoxPistols/blender-ai-guide](https://github.com/BoxPistols/blender-ai-guide)（非公開）の`maboroshi-station/`にあります。glbはそこで作って、このリポジトリの`models/`へ写します。glbをこのリポジトリで直接直さないでください。 元のスクリプトから作り直せなくなります。

| glb | 大きさ | 作るスクリプト | 元の`.blend` | `index.html`で読む所 |
|---|---|---|---|---|
| `station_room_harbor.glb` | 約1.1MB | `build_room.py` | `station_room.blend` | `roomGlb()`（港町の待合室、`st.room==='brick'`） |
| `station_clock.glb` | 約260KB | `build_clock.py` | `station_clock.blend` | `putGlb(clk,'station_clock')` |
| `station_bench.glb` | 約480KB | `build_bench.py` | `station_bench.blend` | `putGlb(bench,'station_bench')` |
| `station_plat_edge.glb` | 約190KB | `build_platform.py` | `station_platform.blend` | `putGlb(pg,'station_plat_edge',…)` |
| `station_plat_frame.glb` | 約250KB | `build_platform.py` | `station_platform.blend` | `putGlb(pg,'station_plat_frame')` |

共通の部品（手続き型の素材、押し出し、回転体、メートル単位のUV）は`stn_common.py`、焼き付けと書き出しは`bake_export.py`です。作業の記録は、同じリポジトリの`docs/works.md`の26〜28節にあります。

コードに残している物もあります。

- 時計の文字盤と針。今の時刻で毎フレーム回すため
- ホームの床。世界ごとに木・石畳・珊瑚などに変わるため

## 作り直しの手順

Blender 5.2 LTSと、blender-ai-guideの`bl.sh`（画面なしでBlenderを動かすスクリプト）を使います。用意の仕方はblender-ai-guideの`docs/setup.md`にあります。Claude Codeから動かすときは、`bl.sh`をsandboxの外で実行します（中ではBlenderがGPUの初期化で落ちます）。

blender-ai-guideのフォルダで、次のように流します。`<まぼろし線>`はこのリポジトリの場所です。

```sh
# 待合室
./bl.sh maboroshi-station/station_room.blend maboroshi-station/build_room.py
GLB_OUT=<まぼろし線>/models/station_room_harbor.glb ./bl.sh maboroshi-station/station_room.blend maboroshi-station/bake_export.py

# ベンチ・時計
./bl.sh maboroshi-station/build_bench.py
BAKE_OBJ=GEO_Bench BAKE_KEEP= BAKE_TAG=bench BAKE_SIZE=1024 BAKE_ORM=1 GLB_OUT=<まぼろし線>/models/station_bench.glb ./bl.sh maboroshi-station/station_bench.blend maboroshi-station/bake_export.py
./bl.sh maboroshi-station/build_clock.py
BAKE_OBJ=GEO_Clock BAKE_KEEP= BAKE_TAG=clock BAKE_SIZE=1024 BAKE_ORM=1 GLB_OUT=<まぼろし線>/models/station_clock.glb ./bl.sh maboroshi-station/station_clock.blend maboroshi-station/bake_export.py

# ホームの縁石と骨組み（1つの.blendから2つのglbを書き出す）
./bl.sh maboroshi-station/build_platform.py
BAKE_OBJ=GEO_Plat_Edge BAKE_KEEP= BAKE_TAG=plat_edge BAKE_SIZE=1024 GLB_OUT=<まぼろし線>/models/station_plat_edge.glb ./bl.sh maboroshi-station/station_platform.blend maboroshi-station/bake_export.py
BAKE_OBJ=GEO_Plat_Frame BAKE_KEEP= BAKE_TAG=plat_frame BAKE_SIZE=1024 GLB_OUT=<まぼろし線>/models/station_plat_frame.glb ./bl.sh maboroshi-station/station_platform.blend maboroshi-station/bake_export.py
```

`bake_export.py`の環境変数は次のとおりです。

| 変数 | 意味 | 既定 |
|---|---|---|
| `BAKE_OBJ` | 焼く物 | `GEO_Room_Harbor` |
| `BAKE_KEEP` | 焼かずにそのまま書き出す物（カンマ区切り） | `GEO_Room_Harbor_Glass,GEO_Room_Harbor_Lamp` |
| `BAKE_TAG` | 焼いた画像の名前 | `room` |
| `BAKE_SIZE` | 焼く画像の大きさ（px） | `2048` |
| `BAKE_ORM` | `1`なら粗さ（緑）と金属らしさ（青）も1枚に焼く | なし |
| `GLB_OUT` | 書き出すglbの場所 | なし |

焼くのは、色と陰（AO）を掛けた色、凹凸（法線）、必要なら粗さと金属らしさです。画像はJPEGでglbに入ります。

## コードとの約束

glbを作り直すときは、次を崩さないようにします。崩すと`index.html`の側も直す必要があります。

| 項目 | 約束 |
|---|---|
| 向き | Blenderの(x, y, z)は、three.jsでは(x, z, -y)になる |
| 原点 | 待合室とベンチはホームの床、時計は文字盤の中心（正面はBlenderの-Y）、ホームは駅の原点（線路の中心の地面）。寸法はコードで作っていた頃の形に合わせてある |
| 左右 | ホームのglbは線路の右側の形で、左側の駅ではコードが`scale.x=side`で裏返す。待合室は`rotation.y=side<0?0:PI`で向きを変える |
| 名前`Glass` | 窓の硝子。コードが夜に光る素材に替えて`lamps`に入れ、中からも見えるように両面で描く |
| 名前`Lamp` | 天井の灯りの玉。コードが夜に光る素材に替え、影を落とさない点光源を付ける。光の強さは玉の光り方に合わせる |
| 縁石の色 | 白に近い色で目地と陰だけを焼き、色はコードが世界ごとに掛ける（`st_.edge`） |
| 色の扱い | ページは`THREE.ColorManagement.enabled=false`。焼いた画像は`stnGlb()`が`SRGBColorSpace`に設定する |
| 大きさ | 5つ合わせて約2.3MB。部品1つは2MB以内、合わせて3MB以内を目安にし、コミットの前にフックが確かめる |

## 確かめ方

1. ローカルで配信して、`?dev`を付けて開きます。待合室の確認では`http://127.0.0.1:5181/?dev#harbor-1`のように開きました（ポートは配信のしかたで変わります）。
2. 点検用の関数で、時刻と視点を決めて撮ります。
   - `__dev.setTod(12)`、`__dev.setTod(22)`: 昼と夜にする
   - `__dev.view([x,y,z],[x,y,z])`: 視点と注視点。座標は駅の原点からの値です（世界の座標ではありません）。待合室は駅の原点からx 5.6〜9.9、z 7.1〜12.9の範囲にあります
3. 少なくとも次を撮ります。
   - 待合室なら: 中から12時と22時、外から12時と22時、中から戸口の外を見る
   - そのほかの部品なら: 12時と22時、ほかの世界の駅を1つ
4. Playwrightで撮るときは、読み込むたびにURLの問い合わせ（`?`の後ろ）を変えます。`#`の後ろだけが違うURLでは、ページが読み込み直されません。

## 作業で分かったこと

| 起きたこと | 直し方 |
|---|---|
| 硝子を窓のくぼみの奥の面に重ねたら、ちらついた | 同じ平面に面を重ねない。硝子は奥の面から2.5cm手前に置き、枠をさらに手前に出した。時計の胴の蓋も文字盤の1.2cm奥に置いた |
| Cyclesで金属の素材の色を焼くと地の色が黒くなり、three.jsで真鍮が茶色く沈んだ | 色を焼く間だけ金属らしさを0にする。`bake_export.py`が行う |
| 夜の窓が白く飛んだ | 硝子の光る色を0.55倍にし、窓の前のにじみの光をやめて、町の窓の琥珀色に揃えた |
| 面の向きに合わせたUVで木目を描くと、材の側面で木目が横切った | 年輪を材の長さの軸のまわりに巻く（Wave TextureのRings） |
| `bake_export.py`は焼いた素材を片面だけ描くように書き出すが、今の時計・ベンチ・ホームのglbはその前に書き出した | 両面のまま。書き出し直すと片面になる |
| glbを読み終えるまでと、読み込みに失敗したときは、駅の部品が欠ける | 今はこのままにすると決めている |

残っている確認と判断は[issue #3](https://github.com/BoxPistols/maboroshi-line/issues/3)にあります。
