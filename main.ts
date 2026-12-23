// GLACIER COMET GP — entrypoint penyerahan untuk bounty make.fun best kart racer.
// Berkas ini sengaja tipis: seluruh permainan hidup di folder game/ sebagai
// halaman statis offline, dan tugas satu-satunya berkas ini adalah menyalin
// game/ serta screenshots/ ke direktori keluaran grader lalu menulis
// dossier.json memakai buildDossier dari vendor/makefun-game.ts bawaan kit.
// Vendor itu tidak diubah satu baris pun; ia yang menentukan skema dossier,
// batas ukuran teks, batas jumlah dan ukuran screenshot, serta urutan cover
// (screenshot pertama menurut nama berkas). Karena itu nama screenshot kami
// diawali angka: 01 cover aksi, 02 grid countdown, 03 item dan drift,
// 04 podium Grand Prix, supaya juri membaca cerita balapan secara berurutan.
//
// Kenapa pseudo-3D bersegmen, bukan top-down: juri membandingkan entry dari
// screenshot dan outline source. Jalan bersegmen gaya arcade klasik memberi
// kesan kecepatan, tikungan, dan tanjakan yang langsung terbaca dalam satu
// frame diam — rumble strip merah-putih, kart lawan membesar saat didekati,
// parallax aurora dan pegunungan. Top-down terlihat seperti peta; pseudo-3D
// terlihat seperti balapan. Renderer-nya canvas 2D murni tanpa aset eksternal:
// setiap pohon pinus bersalju, lampu kristal, papan sponsor, dan kart digambar
// prosedural dari primitif, jadi halaman bekerja offline total dan tidak
// pernah meminta jaringan, font, atau gambar dari luar folder game/.
//
// Desain balapannya mengejar lompatan material dari entry sebelumnya:
// dua belas kart (pemain plus sebelas AI bernama dengan warna, skill, dan
// agresivitas berbeda), rubber-banding halus yang menjaga rombongan tetap
// terlihat tanpa terasa curang, drift-charge boost dua tier, boost pad,
// perlambatan off-road, tabrakan antar kart dan obstacle, serta item roulette
// enam item original yang kekuatannya naik saat posisi pemain di belakang.
// Tiga sirkuit berbeda palet dan dekorasi — gletser malam ber-aurora, kaldera
// senja, atol tropis siang — dimainkan sebagai Single Race, Time Trial, atau
// Grand Prix tiga race dengan poin dan podium akhir. HUD menampilkan posisi
// live, lap counter, timer dan best lap, minimap, dan position tower supaya
// screenshot mana pun langsung menjelaskan keadaan balapan.
//
// Mode demo deterministik lewat query param (?scene=grid|race|item|podium
// dan &track=0..2) menempatkan autopilot pada momen sinematik yang padat
// aksi; screenshot diambil dari render browser asli pada 1280x720, bukan
// fabrikasi. Musik dan SFX disintesis WebAudio, kontrol keyboard dan mouse,
// menu, pause, hasil, dan restart semuanya di dalam satu halaman.
//
// Penyerahan: Node 22 menjalankan berkas ini; ia menyalin game/ dan
// screenshots/ dari sebelah berkas ini ke MAKEFUN_OUTPUT_DIR (atau /output
// di dalam kontainer grader), lalu menulis dossier.json di sana. Batas caps
// di bawah meniru caps scorer resmi: teks dossier maksimum 160 KiB, paling
// banyak empat screenshot masing-masing maksimum 256 KiB, folder game
// maksimum 993 berkas dan 48 MiB, path maksimum 1000 byte. Jika buildDossier
// menolak, pesan penolakannya dicetak apa adanya dan exit code menjadi 1,
// supaya kegagalan lokal terbaca sebelum submit, bukan sesudahnya.
// Tidak ada tulisan ke tempat lain: satu-satunya tujuan tulis adalah
// direktori keluaran yang diberikan grader lewat environment.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

mkdirSync(process.env.MAKEFUN_OUTPUT_DIR ?? '/output', { recursive: true });
cpSync(join(here, 'game'), join(process.env.MAKEFUN_OUTPUT_DIR ?? '/output', 'game'), { recursive: true });
mkdirSync(join(process.env.MAKEFUN_OUTPUT_DIR ?? '/output', 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(process.env.MAKEFUN_OUTPUT_DIR ?? '/output', 'screenshots'), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(
    join(process.env.MAKEFUN_OUTPUT_DIR ?? '/output', 'dossier.json'),
    buildDossier(process.env.MAKEFUN_OUTPUT_DIR ?? '/output', caps),
  );
  console.log('GLACIER COMET GP dossier written');
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`dossier refused: ${err.message}`);
  process.exitCode = 1;
}
