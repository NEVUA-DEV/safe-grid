/**
 * Vercel Edge Middleware (EP-08, Rp 0):
 * Mencegat permintaan crawler pratinjau sosial (WhatsApp, Telegram, Facebook, X/Twitter,
 * Discord, Slack) ketika query `/?report=<id>` hadir, lalu meneruskannya ke `/api/og-page`
 * agar grup WhatsApp RT/RW menampilkan judul, kecamatan, dan status spesifik laporan.
 * Pengunjung browser biasa langsung diteruskan tanpa latensi tambahan.
 */

export const SOCIAL_BOT_RE =
  /WhatsApp|TelegramBot|facebookexternalhit|Facebot|Twitterbot|Discordbot|Slackbot|LinkedInBot/i
const VALID_REPORT_ID_RE = /^[A-Za-z0-9_-]{1,128}$/

export const config = {
  matcher: ['/'],
}

/**
 * Helper murni untuk mengevaluasi apakah request harus diarahkan ke /api/og-page.
 * @param {string} urlStr
 * @param {string} userAgent
 */
export function resolveSocialOgRewrite(urlStr, userAgent) {
  if (!SOCIAL_BOT_RE.test(String(userAgent || ''))) return null
  try {
    const parsed = new URL(urlStr, 'https://safe-grid-depok.vercel.app')
    if (parsed.pathname !== '/') return null
    const reportId = String(parsed.searchParams.get('report') || '').trim()
    if (!VALID_REPORT_ID_RE.test(reportId)) return null
    return `${parsed.origin}/api/og-page?report=${encodeURIComponent(reportId)}`
  } catch {
    return null
  }
}

/** @param {Request} request */
export default function middleware(request) {
  const ua = request.headers.get('user-agent') || ''
  const target = resolveSocialOgRewrite(request.url, ua)
  if (!target) return
  return new Response(null, {
    status: 200,
    headers: {
      'x-middleware-rewrite': target,
    },
  })
}
