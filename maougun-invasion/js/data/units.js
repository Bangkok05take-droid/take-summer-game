/* 魔王軍のユニット（調整用の数値。すべて仮）
 *
 * - キー（mass・vanguard…）は「役割の枠」。セーブ・ステージ・編成・解放はこのキーで参照する。
 * - 表示名・絵は js/data/skin.js（ここには書かない）。
 * - 単位：射程・移動＝論理ドット（画面幅960）、時間＝秒。
 * - 項目の意味は js/core/battle.js の先頭。
 *
 * 将来の上位互換・進化：tier（段階）・evolvesTo（進化先のキー）・growth（レベル1ごとの上昇率）。
 * 進化形は別のキー（例：mass_2）で同じ表に足し、基本形の evolvesTo に書く。
 */

export const GROWTH = { hp: 0.12, atk: 0.12 }; // 簡易強化：レベル1ごとに +12%

/* 攻撃タイプ（attackType）と標的の選び方（target）は、射程（range）とは別に持つ（2026-11-24）
 *   attackType  melee＝近距離（前線でぶつかる）／mid＝中距離魔法（前衛の後ろから・範囲や特殊効果）／
 *               long＝遠距離（後方から敵の最前線）／sniper＝後衛狙撃（後方から敵の後衛を直接）
 *   target      front＝いちばん近い相手（既定）／backline＝敵の後衛（line: 'back'）と敵拠点だけ。
 *               backline は前衛に標的を切り替えない。射程に後衛も拠点も無ければ空振りする（battle.js resolveAttack）
 *   line        自分が前衛（front・既定）か後衛（back）か。相手の後衛狙撃の対象になる
 *   stopRange   前衛の敵がこの距離に入ったら止まって攻撃を始める（無ければ range）。狙える後衛・拠点は range まで届く */
export const ATTACK_TYPES = {
  melee: { name: '近距離', short: '近' },
  mid: { name: '中距離魔法', short: '中' },
  long: { name: '遠距離', short: '遠' },
  sniper: { name: '後衛狙撃', short: '狙' },
};

export const UNITS = {
  mass: {
    role: '量産型', attackType: 'melee', target: 'front', tier: 1, evolvesTo: 'mass_2', growth: GROWTH,
    cost: 50, cooldown: 2, hp: 120, atk: 11, range: 26, speed: 48,
    interval: 1.1, windup: 0.3, kb: 3, attack: 'single', size: 0.8,
  },
  vanguard: {
    role: '前衛', attackType: 'melee', target: 'front', tier: 1, evolvesTo: 'vanguard_2', growth: GROWTH,
    cost: 150, cooldown: 6, hp: 650, atk: 56, range: 38, speed: 36, // 2026-12-08：戦士はいちばんの攻撃役（42→56・1秒あたり約35）
    interval: 1.6, windup: 0.45, kb: 3, attack: 'single', size: 1.0,
  },
  tank: {
    role: '高HPタンク', attackType: 'melee', target: 'front', tier: 1, evolvesTo: 'tank_2', growth: GROWTH,
    cost: 400, cooldown: 14, hp: 2800, atk: 32, range: 34, speed: 18,
    interval: 2.6, windup: 0.7, kb: 2, attack: 'single', size: 1.3,
  },
  ranged: {
    role: '遠距離', attackType: 'long', target: 'support', line: 'back', tier: 1, evolvesTo: 'ranged_2', growth: GROWTH, // 2026-12-05：回復役 → 中間距離 → 前列の順に狙う
    cost: 200, cooldown: 6, hp: 170, atk: 38, range: 210, speed: 36, // 2026-12-08：弓は単体で安定（34→38）
    interval: 2.3, windup: 0.5, kb: 2, attack: 'single', projectile: 'arrow', size: 0.85,
    flight: [0.22, 0.35], // 2026-11-25：放物線の矢。近いほど早く届き、届いた瞬間にダメージ
  },
  fast: {
    role: '高速型', attackType: 'melee', target: 'front', tier: 1, evolvesTo: 'fast_2', growth: GROWTH, flying: true,
    cost: 100, cooldown: 3, hp: 170, atk: 17, range: 28, speed: 105,
    interval: 0.8, windup: 0.2, kb: 3, attack: 'single', size: 0.8,
  },
  area: {
    role: '範囲攻撃', attackType: 'mid', target: 'front', line: 'back', tier: 1, evolvesTo: 'area_2', growth: GROWTH,
    cost: 300, cooldown: 10, hp: 260, atk: 32, range: 160, speed: 32, // 2026-12-08：魔法は1発を少し上げ、範囲で群れに効かせる（28→32）
    interval: 2.6, windup: 0.7, kb: 2, attack: 'area', projectile: 'magic', size: 0.9,
    flight: [0.16, 0.16], // 2026-11-25：火球が届いた瞬間にダメージ（演出と数字を合わせる）
  },
  healer: {
    role: '回復支援', attackType: 'mid', target: 'front', line: 'back', tier: 1, evolvesTo: 'healer_2', growth: GROWTH,
    cost: 250, cooldown: 14, hp: 320, atk: 8, range: 120, speed: 34,
    interval: 2.0, windup: 0.4, kb: 2, attack: 'single', projectile: 'bubble', size: 0.85,
    heal: { every: 4, ratio: 0.18, radius: 190 },
  },
  special: {
    role: '特殊魔法型', attackType: 'long', target: 'front', line: 'back', tier: 1, evolvesTo: null, growth: GROWTH,
    // 2026-11-24：遠距離型へ変更（射程 170 → 220。弓ゴブリン 210 と同じく後方から最前線を撃つ）。ほかの能力・絵はそのまま
    cost: 350, cooldown: 16, hp: 300, atk: 18, range: 220, speed: 32,
    interval: 2.4, windup: 0.6, kb: 2, attack: 'single', projectile: 'magic', size: 0.85,
    // ふだんは弱い魔法。25%で強い魔法（攻撃力×6・半径110の範囲）、15%で失敗（1.2秒動けない）
    gamble: { strong: 0.25, fail: 0.15, strongMult: 6, strongRadius: 110, failStun: 1.2 },
  },
  // 2026-12-09：ガイコツ剣士（追加モンスター・第1章コンプリートの報酬）。戦士系。特殊能力はないが、少し守りが固い戦士
  //   闇の騎士より攻撃は少し低く（1秒あたり約33）、体力が多く、受けるダメージ −15%
  skeleton: {
    role: '戦士（守りの固い前衛）', attackType: 'melee', target: 'front', tier: 1, evolvesTo: 'skeleton_2', growth: GROWTH,
    cost: 170, cooldown: 6, hp: 760, atk: 50, range: 38, speed: 36,
    interval: 1.5, windup: 0.4, kb: 3, attack: 'single', size: 1.0, guard: 0.15,
  },
  // 2026-12-10：魔馬騎士（追加モンスター・第3章コンプリートの報酬）。魔馬に乗った騎兵。足が速く、すぐ前線に出て斬りこむ
  //   闇の騎士より体力・攻撃とも少し上（1秒あたり約40）で、魔力は高め。evolveAt：魔力結晶を待たずに Lv10 で進化できる
  horseknight: {
    role: '騎兵（足の速い前衛）', attackType: 'melee', target: 'front', tier: 1, evolvesTo: 'horseknight_2', growth: GROWTH, evolveAt: 10,
    cost: 240, cooldown: 8, hp: 820, atk: 60, range: 42, speed: 72,
    interval: 1.5, windup: 0.35, kb: 3, attack: 'single', size: 1.1,
  },
  // 2026-12-10：炎斑獣（追加モンスター・第1章コンプリートの報酬）。素早い獣。こうもりの上位互換（速く・硬く・強いが、魔力は高め）
  flamecat: {
    role: '高速型（素早い獣）', attackType: 'melee', target: 'front', tier: 1, evolvesTo: 'flamecat_2', growth: GROWTH, evolveAt: 10,
    cost: 160, cooldown: 4, hp: 320, atk: 24, range: 30, speed: 125,
    interval: 0.7, windup: 0.18, kb: 3, attack: 'single', size: 0.9,
  },
  // 2026-12-10：魔眼の魔女（追加モンスター・第2章コンプリートの報酬）。後ろから闇の魔弾を撃つ。当たった敵は呪いでしばらく遅くなる（動きも攻撃も）
  witch: {
    role: '呪いの魔弾（敵を遅くする）', attackType: 'long', target: 'front', line: 'back', tier: 1, evolvesTo: 'witch_2', growth: GROWTH, evolveAt: 10,
    cost: 240, cooldown: 7, hp: 200, atk: 44, range: 190, speed: 34,
    interval: 2.4, windup: 0.6, kb: 2, attack: 'single', projectile: 'magic', size: 0.9,
    flight: [0.2, 0.32], slowHit: { duration: 2, factor: 0.7 },
  },
  // 2026-12-11：岩投げ獅子（追加モンスター・第6章コンプリートの報酬）。投てき・進化しない。
  //   体力も攻撃も高く、投げる間隔も短い扱いやすい主力。そのぶん召喚魔力が重く、再召喚も長い
  lion: {
    role: '投てき（岩を投げる）', attackType: 'long', target: 'front', line: 'back', tier: 1, evolvesTo: null, noEvolve: true, growth: { hp: 0.12, atk: 0.152 }, // 2026-12-13：攻撃の伸びを大きく。1秒あたりの攻撃が Lv1＝鉄槌鬼Lv1（62.5）、Lv10＝破城槌鬼Lv5（約148）
    cost: 520, cooldown: 25, hp: 1100, atk: 100, range: 180, speed: 32,
    interval: 1.6, windup: 0.35, kb: 2, attack: 'single', projectile: 'rock', size: 1.05,
    flight: [0.3, 0.42], // 投げた岩が届いた瞬間にダメージ（演出の飛ぶ時間）
  },
  // 2026-12-11：まぐれ悪魔（追加モンスター・第5章コンプリートの報酬）。特殊・遠距離。進化しない。
  //   行動のたびに運だめし（whim）：ふだんは失敗してすっ転ぶ（failStun 秒動けない）。成功すると幹部の技からランダムに1つ：
  //   紅蓮砲（前方の敵全体＋火傷）・氷晶槍（前方の敵全体＋足止め）・大竜巻（前方の敵すべてと敵の拠点を貫く竜巻）・回復（味方全体）
  //   失敗の確率はレベルで下がる（fail − failPerLv ×（Lv−1））。体力の伸びがとても大きく、Lv1はもろいが Lv10 で頼れる強さに
  whim: {
    role: '特殊（予測不能の大技）', attackType: 'long', target: 'front', line: 'back', tier: 1, evolvesTo: null, noEvolve: true, growth: { hp: 0.9, atk: 0.25 },
    cost: 450, cooldown: 30, hp: 160, atk: 40, range: 200, speed: 30,
    interval: 3.5, windup: 0.8, kb: 2, attack: 'single', size: 0.85,
    whim: {
      fail: 0.8, failPerLv: 0.04, failStun: 1.5,
      spells: [
        { id: 'guren', name: '紅蓮砲', type: 'blast', element: 'fire', reach: 900, mult: 1.6, burn: { duration: 4, ratio: 0.3 } },
        { id: 'hyosho', name: '氷晶槍', type: 'blast', element: 'ice', reach: 900, mult: 1.4, root: 2.5 },
        { id: 'tornado', name: '大竜巻', type: 'pierce', tornado: true, speed: 420, mult: 2.5 },
        { id: 'heal', name: '癒しの風', type: 'heal', radius: 9999, ratio: 0.3 },
      ],
    },
  },
  // 2026-12-11：棍棒鬼（追加モンスター・第4章コンプリートの報酬）。トゲの棍棒で殴る壁役。岩男より安く・打撃は強く・体力は少し低い。
  //   3段階に進化（evolveMax: 3）。どちらの進化も Lv5。最終進化（金冠鬼王）は「なぎ払い」：前方の敵まとめて攻撃し、少し後退させる
  ogre: {
    role: 'タンク（棍棒で殴る壁役）', attackType: 'melee', target: 'front', tier: 1, evolvesTo: 'ogre_2', growth: GROWTH, evolveAt: 5, evolveMax: 3,
    cost: 360, cooldown: 12, hp: 2300, atk: 42, range: 38, speed: 22,
    interval: 2.4, windup: 0.6, kb: 2, attack: 'single', size: 1.25,
  },
  // 2026-12-10：子鬼（追加モンスター・第7章コンプリートの報酬）。後ろから魔法攻撃と回復を交互にくり返す回復役（heal.alternate）。
  //   敵が射程にいるあいだは「魔法の弾 → 回復 → 魔法の弾 …」。敵がいないときは every 秒ごとに回復する。
  //   3段階に進化（evolveMax: 3）。どちらの進化も Lv5 で、魔力結晶・究極進化を待たずにできる（進化するとレベルは −4）
  hornimp: {
    role: '回復魔法（攻撃と回復を交互に）', attackType: 'mid', target: 'front', line: 'back', tier: 1, evolvesTo: 'hornimp_2', growth: GROWTH, evolveAt: 5, evolveMax: 3,
    cost: 230, cooldown: 10, hp: 300, atk: 26, range: 150, speed: 34,
    interval: 2.2, windup: 0.5, kb: 2, attack: 'single', projectile: 'magic', size: 0.85,
    flight: [0.18, 0.26], heal: { every: 4.5, ratio: 0.12, radius: 170, alternate: true },
  },
  // 後衛狙撃型（2026-11-24 追加。仮称：木槌小鬼）。木槌を投げて敵の後衛（回復役・弓兵など）と拠点だけを狙う。
  // 高火力・高コスト・低HP・長い構え。3段階に進化し、最終形態は2方向に分かれる（EVOLUTIONS）
  mallet: {
    role: '後衛狙撃', attackType: 'sniper', target: 'backline', line: 'back', tier: 1, evolvesTo: 'mallet_2', growth: GROWTH,
    // 2026-11-25：止まる位置（stopRange）は 200＝魔法使い（射程160）のすぐ後ろ。投げる距離（range）は 330 で、前線の後ろの後衛・拠点まで届く
    cost: 450, cooldown: 18, hp: 160, atk: 90, range: 330, stopRange: 200, speed: 30, // 2026-12-08：投擲は後衛を狙う暗殺役。戦士より下に（190→90・1秒あたり約25）
    interval: 3.6, windup: 1.4, kb: 2, attack: 'single', projectile: 'hammer', size: 0.8,
    flight: [0.42, 0.56], // 2026-11-25：投げた木槌が届いた瞬間にダメージ（演出の飛翔時間に合わせる）
  },
};

/* 幹部（切り札）。同じ幹部は戦場に1体まで。別の幹部なら同時に出せる（2026-12-05・battle.js）。
 *   cost         召喚魔力（基本範囲 1200〜2200）
 *   needFurnace  召喚に必要な魔力炉Lv（戦闘中の魔力炉。最大Lv8）。魔力が足りていても、炉Lvが足りなければ召喚できない
 *   cooldown     撃破されてから再召喚できるまでの秒数（60秒）。ほかの幹部への切り替えは CONFIG.bossSwitch 秒待つ
 *   ready        能力・絵がそろって編成できる幹部。false は数値だけの構想（編成画面には「準備中」で出る）
 * 未完成の幹部も、ここに1行足せば編成・召喚・解放の仕組みにそのまま乗る（skills・絵は後から足す）。 */
export const BOSSES = {
  charger: {
    role: '幹部・突進（前線を押し下げる）', attackType: 'melee', target: 'front', unique: true, ready: true, growth: GROWTH,
    cost: 1500, needFurnace: 3, cooldown: 60, hp: 7000, atk: 160, range: 46, speed: 30,
    interval: 2.8, windup: 0.7, kb: 6, attack: 'area', size: 1.6,
    // 2026-11-25：ワニ将軍。通常攻撃に加えて「突進」：前方220の敵に攻撃力×1.8、前線を90押し下げ、自分は140前へ
    skills: [{ id: 'charge', name: '突進', type: 'charge', every: 12, first: 3, windup: 0.9, recover: 0.6, reach: 220, trigger: 110, move: 140, dashTime: 0.3, mult: 1.8, push: 90 }], // trigger：敵が110まで来てから突進（前線をまとめて巻きこむ）
    anim: { idle: 2, walk: 4, attack: 4, skill: 6 }, // 準備するアニメーションのコマ数（ART_SPEC）
  },
  // 竜人オルド（2026-11-25・特殊イベントで加入）。召喚魔力がとても高い：魔力炉を最大（Lv8）にしても、今の大魔王の力では届かない
  //   届く目安：魔力の器 Lv10（+1000）と大魔王 Lv22 前後（封印のほころび +1260）＋魔力炉 Lv8（+1750）＝約5000。能力は仮（別途調整）
  ord: {
    role: '幹部・竜の戦士', attackType: 'melee', target: 'front', unique: true, ready: true, special: true, growth: GROWTH,
    cost: 5000, needFurnace: 8, cooldown: 90, hp: 16000, atk: 240, range: 60, speed: 28,
    interval: 2.4, windup: 0.6, kb: 8, attack: 'area', size: 1.7, blowAway: true,
    // 2026-11-25：「カミナリスラッシュ」：落雷を浴びて雷をため（1.1秒）、前方の敵すべてと敵の砦を貫く斬撃（各1回・攻撃力×2.5）
    skills: [{ id: 'thunder', name: 'カミナリスラッシュ', type: 'pierce', every: 12, first: 4, windup: 1.1, recover: 0.5, speed: 900, mult: 2.5 }],
  },
  // 2026-11-26：死神（幹部3体目・ユーザーのデザイン）。6-3 の初回クリアで仲間に。ふだんは鎌で前方をまとめて斬る（範囲）。
  //   範囲に回復役がいれば「魂刈り」（ふつうの兵は一撃・強敵には攻撃力×6）。いなければ「時の砂」（前方の敵を6秒間、半分の速さに）
  reaper: {
    attackType: 'melee', target: 'front', role: '幹部・時と魂（回復役を刈る・敵を遅くする）', unique: true, ready: true, growth: GROWTH,
    cost: 2000, needFurnace: 5, cooldown: 60, hp: 6500, atk: 170, range: 60, speed: 32,
    interval: 2.4, windup: 0.6, kb: 6, attack: 'area', size: 1.5,
    skills: [
      { id: 'reap', name: '魂刈り', type: 'reap', every: 10, first: 3, windup: 0.8, recover: 0.4, reach: 260, heroMult: 6 },
      { id: 'sand', name: '時の砂', type: 'slow', every: 14, first: 4, windup: 0.8, recover: 0.4, reach: 280, duration: 6, factor: 0.5 },
    ],
  },
  // ---- 構想（ready: false）。数値は仮。能力（skills）と絵ができたら ready: true にする ----
  // 2026-11-26：霧の幹部＝ヴェイル（大魔王の影の側近。ユーザーのデザイン 11618.png）。いちばん最後に加わる幹部（9-4 のボス戦の前）。
  //   ふだんは影の刃で中距離から1体ずつ攻撃。
  //   「幻惑の霧」：前方300の敵を霧で惑わす（6秒）。はじめの3秒は霧が濃く攻撃が当たる確率 1/3、あとの3秒は晴れてきて 2/3。一度使うと14秒たつまで使えない
  //   「影の帳」：近くの味方が傷ついたら、まわり200の味方を影で包み、4秒間ダメージを受けない。一度使うと20秒たつまで使えない
  //   （ユーザー案は「5秒・16秒ごと」。無敵は強いので、少し短く・間を長くした）
  //   ※ 罠＝死神・落雷＝オルドに置き換わったので、構想の trickster・thunder は削除（2026-11-26）
  mist: {
    attackType: 'mid', target: 'front', role: '幹部・霧と影（敵の攻撃を外させ、味方を守る）', unique: true, ready: true, growth: GROWTH,
    cost: 2200, needFurnace: 6, cooldown: 60, hp: 9000, atk: 180, range: 160, speed: 30, // 召喚費用は承認済みの上限 2200
    interval: 2.2, windup: 0.5, kb: 7, attack: 'single', size: 1.5,
    skills: [
      { id: 'veil', name: '影の帳', type: 'veil', every: 20, first: 6, windup: 0.7, recover: 0.4, radius: 200, reach: 300, duration: 4 },
      { id: 'fog', name: '幻惑の霧', type: 'weaken', every: 14, first: 2, windup: 0.8, recover: 0.4, reach: 300, duration: 6, hitThick: 1 / 3, hitClear: 2 / 3 },
    ],
  },
  // 2026-11-26：熔氷の岩魔（幹部2体目・ユーザーのデザイン 11594.png）。6-3 の初回クリアで仲間に。
  //   ふだんは前方の敵をまとめて炎で焼く（範囲）。特殊技「氷の息」：前方220の敵を2秒凍らせて止める（14秒ごと）
  elemental: {
    attackType: 'mid', target: 'front', role: '幹部・炎と氷（範囲の炎・凍らせて止める）', unique: true, ready: true, growth: GROWTH,
    cost: 1800, needFurnace: 5, cooldown: 60, hp: 8000, atk: 150, range: 120, speed: 28,
    interval: 2.8, windup: 0.7, kb: 6, attack: 'area', size: 1.6,
    skills: [{ id: 'freeze', name: '氷の息', type: 'stun', every: 14, first: 5, windup: 0.9, recover: 0.5, reach: 220, duration: 2.0 }],
  },
  // 2026-12-10：彩冠の呪術師（幹部・ユーザーのデザイン）。第8章（魔法都市）コンプリートで仲間に。ふだんは中距離から呪いの魔法で1体ずつ攻撃。
  //   「紅蓮砲」：前方の敵全体に炎（攻撃力×1.2）。当たった敵は4秒間「火傷」（毎秒 攻撃力の30%）
  //   「氷晶槍」：前方の敵全体に氷の槍（攻撃力×1.0）。当たった敵は2.5秒「足止め」（その場から動けない。攻撃はできる）。強敵は時間が半分
  //   2つの技は交互に（16秒ごと・最初は4秒後と12秒後）
  shaman: {
    attackType: 'mid', target: 'front', role: '幹部・炎と氷の呪術（敵全体を焼く・凍らせて足止め）', unique: true, ready: true, growth: GROWTH,
    cost: 2200, needFurnace: 6, cooldown: 60, hp: 8000, atk: 170, range: 170, speed: 28,
    interval: 2.4, windup: 0.6, kb: 6, attack: 'single', size: 1.5,
    skills: [
      { id: 'guren', name: '紅蓮砲', type: 'blast', element: 'fire', every: 16, first: 4, windup: 1.0, recover: 0.5, reach: 900, trigger: 300, mult: 1.2, burn: { duration: 4, ratio: 0.3 } },
      { id: 'hyosho', name: '氷晶槍', type: 'blast', element: 'ice', every: 16, first: 12, windup: 1.0, recover: 0.5, reach: 900, trigger: 300, mult: 1.0, root: 2.5 },
    ],
  },
  // 2026-12-10：金甲の双刀鬼（幹部・ユーザーのデザイン）。第9章（王都）コンプリートで仲間に。
  //   meleeOnly：直接攻撃（近くからの打撃・斬撃）以外は一切受けつけない。魔法・矢・砲弾・技・状態異常は無効。攻撃力も高い
  goldoni: {
    attackType: 'melee', target: 'front', role: '幹部・金の甲殻（直接攻撃しか効かない）', unique: true, ready: true, growth: GROWTH,
    cost: 2000, needFurnace: 6, cooldown: 60, hp: 9000, atk: 320, range: 50, speed: 30,
    interval: 1.6, windup: 0.4, kb: 6, attack: 'area', size: 1.5, meleeOnly: true,
  },
  // 2026-12-10：翠角の双刃鬼（幹部・ユーザーのデザイン）。第10章（天空の聖域）コンプリートで仲間に。とにかく最強。
  //   技はなし。双刃の斧で前方110をまとめてなぎ払い（範囲・吹き飛ばし）、攻撃がとても速い。呼べたら勝ちが決まるくらいの強さ
  jadeoni: {
    attackType: 'melee', target: 'front', role: '幹部・最強の双刃（広い範囲をすばやくなぎ払う）', unique: true, ready: true, special: true, growth: GROWTH, // special：オルドと同じ別枠（召喚費用 6500）
    cost: 6500, needFurnace: 9, cooldown: 60, hp: 40000, atk: 600, range: 110, speed: 40, // 2026-12-10 ユーザー指定：魔力6500・魔力炉Lv最大（9＝究極進化のあと）・体力40000・攻撃600
    interval: 0.8, windup: 0.2, kb: 8, attack: 'area', size: 1.6, blowAway: true, guard: 0.3,
  },
};
export const BOSS_ORDER = Object.keys(BOSSES);

/* 大魔王（別枠）。ふだんは祠にいて「魔王の呪文」を使う。真の姿は最終章の特別ユニット（構想） */
export const LORD = {
  lord: { role: '大魔王', inShrine: true },
  lordAwakened: { role: '大魔王（真の姿）', unique: true, planned: true },
};

/* 進化形（UNITS の evolvesTo から参照）。evolvesTo が配列なら分岐。ready: false は数値だけの構想（進化はまだできない）。
 * 名前・絵・詳しい能力はビジュアル制作室で確定する */
/* 第2形態（2026-11-25 企画回答 Ver.1）：基本形の役割のまま純粋に強くなる。能力は基本形から自動で作る（EVOLVE_FORM2）。
 * ready: false＝デザイン待ち（森のお化け・木槌小鬼）。第3形態は保留 */
// 2026-11-25 確定：HP・攻撃は基本形の2.5倍（Lv1でも基本形Lv10の2.08倍より強い）。召喚の魔力は役割ごとに上げる
export const EVOLVE_FORM2 = { stat: 2.5, cost: { mass: 1.2, vanguard: 1.4, tank: 1.5, ranged: 1.3, fast: 1.2, area: 1.5, healer: 1.3, mallet: 1.4, skeleton: 1.4, horseknight: 1.4, flamecat: 1.3, witch: 1.4, hornimp: 1.3, ogre: 1.4, whim: 1, lion: 1 } };
const form2 = (key, ready) => { const b = UNITS[key]; return { ...b, tier: 2, evolvesTo: null, ready, baseKey: key, hp: Math.round(b.hp * EVOLVE_FORM2.stat), atk: Math.round(b.atk * EVOLVE_FORM2.stat), cost: Math.round(b.cost * EVOLVE_FORM2.cost[key] / 10) * 10 }; };
export const EVOLUTIONS = {
  mass_2: form2('mass', true), vanguard_2: form2('vanguard', true), tank_2: form2('tank', true), ranged_2: form2('ranged', true),
  fast_2: form2('fast', true), area_2: form2('area', true), healer_2: form2('healer', true), mallet_2: form2('mallet', true),
  skeleton_2: form2('skeleton', true), // スカルファイター（第2形態まで・2026-12-09）
  flamecat_2: form2('flamecat', true), // 紅蓮牙豹（第2形態まで・2026-12-10）
  witch_2: form2('witch', true), // 紅翼の夜魔（第2形態まで・2026-12-10）
  ogre_2: { ...form2('ogre', true), evolvesTo: ['ogre_3a'] }, // 鉄鎖鬼（2026-12-11）
  hornimp_2: { ...form2('hornimp', true), evolvesTo: ['hornimp_3a'], heal: { every: 4, ratio: 0.15, radius: 190, alternate: true } }, // 祈祷鬼（2026-12-10）
  horseknight_2: form2('horseknight', true), // 白髭双剣王（第2形態まで・2026-12-10）。双剣なので攻撃の間が短い
};
EVOLUTIONS.horseknight_2.interval = 1.2; EVOLUTIONS.horseknight_2.atk = 220; EVOLUTIONS.horseknight_2.hp = 2400; // 2026-12-12：最終形態にふさわしく強化（攻撃 138→220・体力 2050→2400。魔力340に見合う近接の最強格）
// 第2形態の次は第3形態A／B（最終進化・分岐）
for (const k of ['mass', 'vanguard', 'tank', 'ranged', 'fast', 'area', 'healer', 'mallet']) EVOLUTIONS[k + '_2'].evolvesTo = [k + '_3a', k + '_3b'];

/* 第3形態（最終進化・2026-11-26 承認。docs/FINAL_EVOLUTION.md）。A＝純粋強化（第2形態の1.6倍）、B＝特殊能力（1.3倍＋能力）。
 * 召喚の魔力は個別。能力の数値は仮（プレイテストで調整） */
const form3 = (base, variant, cost, over = {}) => {
  const f2 = EVOLUTIONS[base + '_2']; const k = variant === 'a' ? 1.6 : 1.3;
  return { ...f2, tier: 3, evolvesTo: null, ready: true, variant, hp: Math.round(f2.hp * k), atk: Math.round(f2.atk * k), cost, ...over };
};
const F2 = (k) => EVOLUTIONS[k + '_2'];
Object.assign(EVOLUTIONS, {
  // グミ：A ギガグミ（大きく硬い・安いまま）／B ポイズングミ（毒）
  mass_3a: form3('mass', 'a', 80, { hp: Math.round(F2('mass').hp * 2.2), atk: Math.round(F2('mass').atk * 1.3), size: 1.2 }),
  mass_3b: form3('mass', 'b', 70, { poison: { duration: 5, ratio: 0.3 } }),
  // 闇の騎士：A 冥獄騎士（攻撃も速い）／B 吸魂騎士（与えたダメージの25%を回復）
  vanguard_3a: form3('vanguard', 'a', 250, { interval: Math.round(F2('vanguard').interval * 0.85 * 100) / 100 }),
  vanguard_3b: form3('vanguard', 'b', 240, { lifesteal: 0.25 }),
  // 岩男：A 黒鋼巨人（ダメージ軽減30%）／B 棘晶巨人（反撃：近接30%・遠距離15%）
  tank_3a: form3('tank', 'a', 720, { guard: 0.3 }),
  tank_3b: form3('tank', 'b', 660, { thorns: { melee: 0.3, ranged: 0.15 } }),
  // 弓ゴブリン：A 剛弩（射程も伸びる）／B 爆弩（当たった敵のまわり半径70に60%）
  ranged_3a: form3('ranged', 'a', 310, { range: Math.round(F2('ranged').range * 1.15) }),
  ranged_3b: form3('ranged', 'b', 330, { splash: { radius: 70, ratio: 0.6 } }),
  // こうもり：A テンペスト（速い）／B サンダー（急降下で1秒気絶・8秒に1回）
  fast_3a: form3('fast', 'a', 150, { speed: Math.round(F2('fast').speed * 1.2), interval: Math.round(F2('fast').interval * 0.85 * 100) / 100 }),
  fast_3b: form3('fast', 'b', 160, { stunHit: { duration: 1, every: 8 } }),
  // 魔法使い：A 獄炎（範囲も広い）／B 氷獄（当たった敵を3秒、7割の速さに）
  area_3a: form3('area', 'a', 540, { range: Math.round(F2('area').range * 1.15) }),
  area_3b: form3('area', 'b', 520, { slowHit: { duration: 3, factor: 0.7 } }),
  // 森のお化け：A 生命樹（回復を強く・広く・速く）／B 守護樹（回復はそのまま＋仲間1体に最大HPの20%の盾・12秒ごと）
  healer_3a: form3('healer', 'a', 400, { heal: { every: 3.5, ratio: 0.24, radius: 220 } }),
  healer_3b: form3('healer', 'b', 380, { skills: [{ id: 'barrier', name: '守護の盾', type: 'barrier', every: 12, first: 4, windup: 0.5, recover: 0.3, radius: 220, ratio: 0.2, duration: 10 }] }),
  // 子鬼の第3形態（分岐なし・2026-12-10）：長老鬼。回復が強く・広く・速くなる
  hornimp_3a: { ...form3('hornimp', 'a', 420, { interval: 2.0, heal: { every: 3.5, ratio: 0.2, radius: 210, alternate: true } }), variant: null },
  // 棍棒鬼の第3形態（分岐なし・2026-12-11）：金冠鬼王。【なぎ払い】10秒ごとに前方の敵まとめて攻撃し、少し後退させる（wave＝吹き飛ばし0.6倍）
  ogre_3a: { ...form3('ogre', 'a', 640, { skills: [{ id: 'wave', name: 'なぎ払い', type: 'wave', every: 10, first: 4, windup: 0.8, recover: 0.4, reach: 120, trigger: 70, mult: 1.5 }] }), variant: null },
  // 木槌小鬼：A 破城槌鬼（一撃が重い）／B 連槌鬼（木槌3本を別々の後衛へ・1本は破城槌鬼の約40%）
  mallet_3a: form3('mallet', 'a', 760),
  mallet_3b: form3('mallet', 'b', 720, { multi: 3, atk: Math.round(F2('mallet').atk * 1.6 * 0.4) }),
});

export const ALL_DEMONS = { ...UNITS, ...BOSSES, ...EVOLUTIONS };
// 2026-11-25：通常モンスターは8体。プチデビル（special）は外した（データは残す）
export const UNIT_ORDER = ['mass', 'vanguard', 'tank', 'ranged', 'fast', 'area', 'healer', 'mallet', 'skeleton', 'horseknight', 'flamecat', 'witch', 'hornimp', 'ogre', 'whim', 'lion']; // 2026-12-10：炎斑獣も追加 // 2026-12-09：ガイコツ剣士／2026-12-10：魔馬騎士を追加（章コンプリートの報酬で解放）
