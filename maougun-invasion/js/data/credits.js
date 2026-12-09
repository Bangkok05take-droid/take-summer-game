/* エンドロール（2026-12-09）。エンディングの「おまけ会話」のあと、「THE END」の前に流れる。
 * スタッフの名前はここで直せる（name を変えるだけ）。キャスト（登場キャラ）はゲームのデータから自動で並べる */
export const STAFF = [
  { role: '企画・原案・ゲームデザイン', names: ['魔王軍の世界侵略 制作チーム'] },
  { role: 'シナリオ', names: ['シナリオ制作室（ChatGPT）'] },
  { role: 'キャラクター・背景・UIデザイン', names: ['ビジュアル制作室（ChatGPT）'] },
  { role: '音楽', names: ['先輩'] },
  { role: '効果音', names: ['効果音ラボ'] },
  { role: 'プログラム', names: ['Claude Code'] },
  { role: 'Special Thanks', names: ['遊んでくれた先輩', 'そして、ここまで遊んでくれたあなた'] },
];
export const CREDITS_TIME = 70; // スクロールにかける秒数（タップで速くなる）
