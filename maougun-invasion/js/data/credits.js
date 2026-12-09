/* エンドロール（2026-12-09）。世界征服達成画面のあと、「おまけ会話」の前に流れる（2026-12-09 変更：一度終わったと思わせて、おまけ → THE END）。
 * スタッフの名前はここで直せる（name を変えるだけ）。キャスト（登場キャラ）はゲームのデータから自動で並べる */
export const STAFF = [
  { role: '企画・原案・ゲームデザイン', names: ['Takenori Aoki'] },
  { role: 'シナリオ', names: ['シナリオ制作室（ChatGPT）'] },
  { role: 'キャラクター・背景・UIデザイン', names: ['ビジュアル制作室（ChatGPT）'] },
  { role: '音楽', names: ['Kotaro Mura', '（Suno で作曲）'] },
  { role: '効果音', names: ['効果音ラボ'] },
  { role: 'プログラム', names: ['Claude Code'] },
  { role: 'Special Thanks', names: ['そして、ここまで遊んでくれたあなた'] },
  { role: 'プロデューサー', names: ['Takenori Aoki'] },
];
export const CREDITS_TIME = 70; // スクロールにかける秒数（タップで速くなる）
