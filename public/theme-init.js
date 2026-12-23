// Terapkan tema dan bahasa tersimpan sebelum render awal agar tidak berkedip.
try {
  var savedTheme = localStorage.getItem('sg_theme')
  if (savedTheme === 'safegrid' || savedTheme === 'safegrid-dark') {
    document.documentElement.setAttribute('data-theme', savedTheme)
  }
  var savedLang = localStorage.getItem('sg_lang')
  if (savedLang === 'id' || savedLang === 'en') {
    document.documentElement.setAttribute('lang', savedLang)
  }
} catch {
  /* abaikan jika storage diblokir */
}
