/**
 * Dataset geospasial resmi 63 Kelurahan di 11 Kecamatan Kota Depok
 * beserta 14 Koridor Jalan Utama Kota Depok (100% lokal, 0 ms, Rp 0, offline-ready).
 * Digunakan oleh `guessDistrict()`, `guessKelurahan()`, dan `searchSafeGridItems()`.
 */

export const DEPOK_KELURAHAN = [
  // 1. Pancoran Mas (6 Kelurahan)
  { id: 'kel-pancoran-mas', name: 'Pancoran Mas', district: 'Pancoran Mas', lat: -6.3988, lng: 106.8185, keywords: 'stasiun depok lama pasar depok lama pitara' },
  { id: 'kel-depok', name: 'Depok', district: 'Pancoran Mas', lat: -6.4025, lng: 106.8225, keywords: 'balai kota kartini pemuda margonda selatan' },
  { id: 'kel-depok-jaya', name: 'Depok Jaya', district: 'Pancoran Mas', lat: -6.3925, lng: 106.8142, keywords: 'perumnas depok 1 nusantara arif rahman hakim' },
  { id: 'kel-mampang', name: 'Mampang', district: 'Pancoran Mas', lat: -6.3952, lng: 106.8005, keywords: 'simpang mampang dtc maharaja sawangan' },
  { id: 'kel-rangkapan-jaya', name: 'Rangkapan Jaya', district: 'Pancoran Mas', lat: -6.3985, lng: 106.7935, keywords: 'parung bingung keadilan pitara' },
  { id: 'kel-rangkapan-jaya-baru', name: 'Rangkapan Jaya Baru', district: 'Pancoran Mas', lat: -6.4035, lng: 106.7865, keywords: 'rdjb arco sawangan' },

  // 2. Beji (6 Kelurahan)
  { id: 'kel-beji', name: 'Beji', district: 'Beji', lat: -6.3735, lng: 106.8152, keywords: 'beji keramat Nusantara tanah baru' },
  { id: 'kel-beji-timur', name: 'Beji Timur', district: 'Beji', lat: -6.3772, lng: 106.8245, keywords: 'margonda tengah itc terminal depok baru' },
  { id: 'kel-kemiri-muka', name: 'Kemiri Muka', district: 'Beji', lat: -6.3812, lng: 106.8288, keywords: 'stasiun depok baru pasar kemiri margonda' },
  { id: 'kel-pondok-cina', name: 'Pondok Cina', district: 'Beji', lat: -6.3658, lng: 106.8325, keywords: 'pocin margo city detos kampus ui stasiun pondok cina' },
  { id: 'kel-kukusan', name: 'Kukusan', district: 'Beji', lat: -6.3642, lng: 106.8178, keywords: 'kukusan teknik kutek ui gerbang tol kukusan' },
  { id: 'kel-tanah-baru', name: 'Tanah Baru', district: 'Beji', lat: -6.3715, lng: 106.8035, keywords: 'tanah baru curug agung palakali' },

  // 3. Cipayung (5 Kelurahan)
  { id: 'kel-cipayung', name: 'Cipayung', district: 'Cipayung', lat: -6.4265, lng: 106.8045, keywords: 'jembatan serong pasar cipayung' },
  { id: 'kel-cipayung-jaya', name: 'Cipayung Jaya', district: 'Cipayung', lat: -6.4325, lng: 106.8125, keywords: 'rawa indah citayam' },
  { id: 'kel-ratu-jaya', name: 'Ratu Jaya', district: 'Cipayung', lat: -6.4162, lng: 106.8152, keywords: 'ratujaya grand depok city barat rel citayam' },
  { id: 'kel-bojong-pondok-terong', name: 'Bojong Pondok Terong', district: 'Cipayung', lat: -6.4355, lng: 106.8035, keywords: 'boponter stasiun citayam' },
  { id: 'kel-pondok-jaya', name: 'Pondok Jaya', district: 'Cipayung', lat: -6.4395, lng: 106.8005, keywords: 'pondok jaya perbatasan citayam' },

  // 4. Sukmajaya (6 Kelurahan)
  { id: 'kel-sukmajaya', name: 'Sukmajaya', district: 'Sukmajaya', lat: -6.3995, lng: 106.8415, keywords: 'tole iskandar studio alam' },
  { id: 'kel-mekarjaya', name: 'Mekarjaya', district: 'Sukmajaya', lat: -6.3872, lng: 106.8392, keywords: 'depok 2 tengah kemakmuran sentosa' },
  { id: 'kel-baktijaya', name: 'Baktijaya', district: 'Sukmajaya', lat: -6.3822, lng: 106.8515, keywords: 'depok 2 timur juanda pelni' },
  { id: 'kel-abadijaya', name: 'Abadijaya', district: 'Sukmajaya', lat: -6.3928, lng: 106.8535, keywords: 'pasar musi proklamasi merdeka' },
  { id: 'kel-tirtajaya', name: 'Tirtajaya', district: 'Sukmajaya', lat: -6.4072, lng: 106.8365, keywords: 'grand depok city gdc sektor melati' },
  { id: 'kel-cisalak', name: 'Cisalak', district: 'Sukmajaya', lat: -6.3812, lng: 106.8632, keywords: 'raya bogor simpang cisalak' },

  // 5. Cilodong (5 Kelurahan)
  { id: 'kel-cilodong', name: 'Cilodong', district: 'Cilodong', lat: -6.4255, lng: 106.8565, keywords: 'situ cilodong kostrad m nur' },
  { id: 'kel-sukamaju', name: 'Sukamaju', district: 'Cilodong', lat: -6.4065, lng: 106.8585, keywords: 'villa pertiwi raya bogor simpang depok' },
  { id: 'kel-kalibaru', name: 'Kalibaru', district: 'Cilodong', lat: -6.4235, lng: 106.8435, keywords: 'abdul gani kalibaru permai' },
  { id: 'kel-kalimulya', name: 'Kalimulya', district: 'Cilodong', lat: -6.4285, lng: 106.8285, keywords: 'gdc alun-alun depok gedung dprd kota kembang' },
  { id: 'kel-jatimulya', name: 'Jatimulya', district: 'Cilodong', lat: -6.4365, lng: 106.8365, keywords: 'jatimulya kalimulya selatan' },

  // 6. Limo (4 Kelurahan)
  { id: 'kel-limo', name: 'Limo', district: 'Limo', lat: -6.3645, lng: 106.7765, keywords: 'raya limo gerbang tol limo' },
  { id: 'kel-meruyung', name: 'Meruyung', district: 'Limo', lat: -6.3825, lng: 106.7745, keywords: 'masjid kubah emas raya meruyung' },
  { id: 'kel-grogol', name: 'Grogol', district: 'Limo', lat: -6.3815, lng: 106.7915, keywords: 'grogol limo tol desari' },
  { id: 'kel-krukut', name: 'Krukut', district: 'Limo', lat: -6.3615, lng: 106.7865, keywords: 'simpang krukut tol cijago desari' },

  // 7. Cinere (4 Kelurahan)
  { id: 'kel-cinere', name: 'Cinere', district: 'Cinere', lat: -6.3335, lng: 106.7835, keywords: 'cinere raya mall cinere' },
  { id: 'kel-gandul', name: 'Gandul', district: 'Cinere', lat: -6.3425, lng: 106.7905, keywords: 'pln gandul brigif' },
  { id: 'kel-pangkalan-jati', name: 'Pangkalan Jati', district: 'Cinere', lat: -6.3235, lng: 106.7915, keywords: 'upn veteran pangkalan jati golf' },
  { id: 'kel-pangkalan-jati-baru', name: 'Pangkalan Jati Baru', district: 'Cinere', lat: -6.3315, lng: 106.7918, keywords: 'karang tengah andara' },

  // 8. Cimanggis (6 Kelurahan)
  { id: 'kel-cisalak-pasar', name: 'Cisalak Pasar', district: 'Cimanggis', lat: -6.3705, lng: 106.8675, keywords: 'cipas pasar cisalak raya bogor' },
  { id: 'kel-mekarsari', name: 'Mekarsari', district: 'Cimanggis', lat: -6.3635, lng: 106.8655, keywords: 'radar auri tipar mekarsari' },
  { id: 'kel-tugu', name: 'Tugu', district: 'Cimanggis', lat: -6.3575, lng: 106.8495, keywords: 'kelapa dua brimob akses ui gunadarma' },
  { id: 'kel-pasir-gunung-selatan', name: 'Pasir Gunung Selatan', district: 'Cimanggis', lat: -6.3515, lng: 106.8425, keywords: 'pgs kelapa dua hankam' },
  { id: 'kel-harjamukti', name: 'Harjamukti', district: 'Cimanggis', lat: -6.3725, lng: 106.8985, keywords: 'lrt harjamukti cibubur junction jambore' },
  { id: 'kel-curug-cimanggis', name: 'Curug', district: 'Cimanggis', lat: -6.3825, lng: 106.8785, keywords: 'curug cimanggis pekapuran gas alam' },

  // 9. Tapos (7 Kelurahan)
  { id: 'kel-tapos', name: 'Tapos', district: 'Tapos', lat: -6.4245, lng: 106.8855, keywords: 'raya tapos kebayunan' },
  { id: 'kel-cilangkap', name: 'Cilangkap', district: 'Tapos', lat: -6.4225, lng: 106.8715, keywords: 'banjaran pucung situ cilangkap' },
  { id: 'kel-cimpaeun', name: 'Cimpaeun', district: 'Tapos', lat: -6.4325, lng: 106.8795, keywords: 'cimpaeun kiray' },
  { id: 'kel-jatijajar', name: 'Jatijajar', district: 'Tapos', lat: -6.4125, lng: 106.8695, keywords: 'terminal jatijajar situ jatijajar raya bogor' },
  { id: 'kel-leuwinanggung', name: 'Leuwinanggung', district: 'Tapos', lat: -6.4045, lng: 106.9065, keywords: 'alternatif cibubur tol cimaci' },
  { id: 'kel-sukamaju-baru', name: 'Sukamaju Baru', district: 'Tapos', lat: -6.3955, lng: 106.8785, keywords: 'pekapuran bakti abri' },
  { id: 'kel-sukatani', name: 'Sukatani', district: 'Tapos', lat: -6.3895, lng: 106.8895, keywords: 'kopassus gas alam tol cijago' },

  // 10. Sawangan (7 Kelurahan)
  { id: 'kel-sawangan', name: 'Sawangan', district: 'Sawangan', lat: -6.4045, lng: 106.7625, keywords: 'raya sawangan telaga golf' },
  { id: 'kel-sawangan-baru', name: 'Sawangan Baru', district: 'Sawangan', lat: -6.3985, lng: 106.7685, keywords: 'rsud depok muchtar' },
  { id: 'kel-bedahan', name: 'Bedahan', district: 'Sawangan', lat: -6.4185, lng: 106.7675, keywords: 'bedahan pengasinan' },
  { id: 'kel-cinangka', name: 'Cinangka', district: 'Sawangan', lat: -6.3725, lng: 106.7545, keywords: 'wates cinangka pondok cabe' },
  { id: 'kel-kedaung', name: 'Kedaung', district: 'Sawangan', lat: -6.3835, lng: 106.7565, keywords: 'kedaung cinangka' },
  { id: 'kel-pasir-putih', name: 'Pasir Putih', district: 'Sawangan', lat: -6.4185, lng: 106.7825, keywords: 'tpa cipayung pasir putih taman wisata' },
  { id: 'kel-pengasinan', name: 'Pengasinan', district: 'Sawangan', lat: -6.4275, lng: 106.7625, keywords: 'pengasinan arco' },

  // 11. Bojongsari (7 Kelurahan)
  { id: 'kel-bojongsari', name: 'Bojongsari', district: 'Bojongsari', lat: -6.3985, lng: 106.7435, keywords: 'raya parung ciputat pasar parung' },
  { id: 'kel-bojongsari-baru', name: 'Bojongsari Baru', district: 'Bojongsari', lat: -6.3925, lng: 106.7465, keywords: 'sawangan permai mcd bojongsari' },
  { id: 'kel-curug-bojongsari', name: 'Curug', district: 'Bojongsari', lat: -6.3825, lng: 106.7395, keywords: 'curug bojongsari situ bojongsari' },
  { id: 'kel-duren-mekar', name: 'Duren Mekar', district: 'Bojongsari', lat: -6.4155, lng: 106.7425, keywords: 'dumek arco parung' },
  { id: 'kel-duren-seribu', name: 'Duren Seribu', district: 'Bojongsari', lat: -6.4245, lng: 106.7465, keywords: 'duser taman herbal insani' },
  { id: 'kel-pondok-petir', name: 'Pondok Petir', district: 'Bojongsari', lat: -6.3715, lng: 106.7395, keywords: 'pontir pamulang renijaya' },
  { id: 'kel-serua', name: 'Serua', district: 'Bojongsari', lat: -6.3775, lng: 106.7475, keywords: 'raya serua ciputat' },
]

export const DEPOK_ROAD_CORRIDORS = [
  { id: 'cor-margonda', name: 'Jl. Margonda Raya', district: 'Beji', lat: -6.3795, lng: 106.8315, keywords: 'koridor utama margonda pocin depok baru balai kota' },
  { id: 'cor-juanda', name: 'Jl. Ir. H. Juanda', district: 'Sukmajaya', lat: -6.3802, lng: 106.8445, keywords: 'juanda tol cijago pesona khayangan' },
  { id: 'cor-tole-iskandar', name: 'Jl. Tole Iskandar', district: 'Sukmajaya', lat: -6.4025, lng: 106.8425, keywords: 'tole iskandar simpang depok sukmajaya' },
  { id: 'cor-siliwangi-arhakim', name: 'Jl. Siliwangi & Arif Rahman Hakim', district: 'Pancoran Mas', lat: -6.3945, lng: 106.8215, keywords: 'arhakim flyover arif rahman hakim siliwangi' },
  { id: 'cor-raya-sawangan', name: 'Jl. Raya Sawangan & Muchtar', district: 'Sawangan', lat: -6.3975, lng: 106.7795, keywords: 'raya sawangan simpang mampang rsud muchtar' },
  { id: 'cor-raya-bogor', name: 'Jl. Raya Jakarta-Bogor (Depok)', district: 'Cimanggis', lat: -6.3895, lng: 106.8655, keywords: 'raya bogor cisalak jatijajar cilodong' },
  { id: 'cor-akses-ui', name: 'Jl. Komjen Pol. M. Jasin (Akses UI)', district: 'Cimanggis', lat: -6.3548, lng: 106.8435, keywords: 'akses ui kelapa dua gunadarma brimob' },
  { id: 'cor-gdc', name: 'Boulevard Grand Depok City (GDC)', district: 'Cilodong', lat: -6.4195, lng: 106.8285, keywords: 'gdc boulevard kota kembang alun-alun depok' },
  { id: 'cor-cinere-raya', name: 'Jl. Cinere Raya', district: 'Cinere', lat: -6.3338, lng: 106.7845, keywords: 'cinere raya limo gandul' },
  { id: 'cor-alternatif-cibubur', name: 'Jl. Alternatif Cibubur (Transyogi Depok)', district: 'Cimanggis', lat: -6.3755, lng: 106.8975, keywords: 'transyogi cibubur harjamukti leuwinanggung' },
  { id: 'cor-raya-citayam', name: 'Jl. Raya Citayam & Kartini', district: 'Cipayung', lat: -6.4185, lng: 106.8115, keywords: 'raya citayam kartini depok lama ratu jaya' },
  { id: 'cor-nusantara', name: 'Jl. Nusantara Raya', district: 'Pancoran Mas', lat: -6.3885, lng: 106.8135, keywords: 'nusantara depok 1 beji' },
  { id: 'cor-parung-ciputat', name: 'Jl. Raya Parung-Ciputat (Bojongsari)', district: 'Bojongsari', lat: -6.3895, lng: 106.7435, keywords: 'raya parung ciputat bojongsari pondok petir' },
  { id: 'cor-pekapuran', name: 'Jl. Raya Pekapuran & Gas Alam', district: 'Tapos', lat: -6.3885, lng: 106.8795, keywords: 'pekapuran gas alam sukatani tapos' },
]

export const DEPOK_AREA_INDEX = [
  ...DEPOK_KELURAHAN.map((item) => ({ ...item, areaType: 'kelurahan', zoom: 15 })),
  ...DEPOK_ROAD_CORRIDORS.map((item) => ({ ...item, areaType: 'corridor', zoom: 15 })),
]
