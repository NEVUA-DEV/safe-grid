import { SAFE_DATA_IMAGE_RE, MAX_DATA_IMAGE_CHARS, isValidImageUrl } from '../../shared/depokBoundary.js'

export const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp']
export const MAX_RAW_IMAGE_BYTES = 8 * 1024 * 1024

function makeError(code) {
  const err = new Error(code)
  err.code = code
  return err
}

/**
 * Validasi awal file gambar sebelum dibaca ke memori / dikompresi.
 * Menolak SVG dan format non-raster untuk mencegah payload XSS.
 */
export function validateRawImageFile(file) {
  if (!file || typeof file !== 'object') {
    return { ok: false, error: 'invalid-image-file' }
  }
  const mime = String(file.type || '').toLowerCase()
  if (!ALLOWED_IMAGE_MIMES.includes(mime)) {
    return { ok: false, error: 'invalid-image-type' }
  }
  const size = Number(file.size)
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, error: 'invalid-image-file' }
  }
  if (size > MAX_RAW_IMAGE_BYTES) {
    return { ok: false, error: 'image-too-large' }
  }
  return { ok: true }
}

/**
 * Membaca objek File/Blob menjadi Data URL base64 (dengan fallback arrayBuffer untuk lingkungan tes).
 */
export async function readFileAsDataUrl(file) {
  if (typeof FileReader !== 'undefined' && (typeof Blob === 'undefined' || file instanceof Blob)) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result || ''))
      reader.onerror = () => reject(makeError('image-read-failed'))
      reader.readAsDataURL(file)
    })
  }
  if (typeof file?.arrayBuffer === 'function') {
    const buf = await file.arrayBuffer()
    const bytes = new Uint8Array(buf)
    let binary = ''
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
    const b64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64')
    const mime = String(file.type || 'image/jpeg').toLowerCase()
    return `data:${mime};base64,${b64}`
  }
  throw makeError('image-read-failed')
}

/**
 * Mengompresi Data URL raster menggunakan <canvas> 2D.
 * Menggambar ulang ke kanvas otomatis menghapus metadata EXIF (termasuk GPS/kamera) demi privasi warga.
 */
export async function compressImageDataUrl(rawDataUrl, { maxDim = 720, quality = 0.68, mime = 'image/webp' } = {}) {
  const canFallbackRaw = () => SAFE_DATA_IMAGE_RE.test(rawDataUrl) && rawDataUrl.length <= MAX_DATA_IMAGE_CHARS

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    if (canFallbackRaw()) return rawDataUrl
    throw makeError('image-too-large')
  }

  const probeCanvas = document.createElement('canvas')
  const probeCtx = typeof probeCanvas?.getContext === 'function' ? probeCanvas.getContext('2d') : null
  if (!probeCtx) {
    if (canFallbackRaw()) return rawDataUrl
    throw makeError('image-compression-unavailable')
  }

  return new Promise((resolve, reject) => {
    const img = new Image()
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      if (canFallbackRaw()) resolve(rawDataUrl)
      else reject(makeError('image-compression-timeout'))
    }, 250)

    const cleanup = () => {
      clearTimeout(timer)
      img.onload = null
      img.onerror = null
    }

    img.onload = () => {
      if (settled) return
      settled = true
      cleanup()
      try {
        let width = img.naturalWidth || img.width || maxDim
        let height = img.naturalHeight || img.height || maxDim
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height)
          width = Math.max(1, Math.round(width * ratio))
          height = Math.max(1, Math.round(height * ratio))
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          if (canFallbackRaw()) return resolve(rawDataUrl)
          return reject(makeError('image-compression-unavailable'))
        }
        ctx.drawImage(img, 0, 0, width, height)
        let out = canvas.toDataURL(mime, quality)
        if (mime === 'image/webp' && (!out.startsWith('data:image/webp') || out.length > MAX_DATA_IMAGE_CHARS)) {
          const jpg = canvas.toDataURL('image/jpeg', quality)
          if (jpg && jpg.length < out.length) out = jpg
        }
        resolve(out)
      } catch {
        if (canFallbackRaw()) resolve(rawDataUrl)
        else reject(makeError('image-compression-failed'))
      }
    }

    img.onerror = () => {
      if (settled) return
      settled = true
      cleanup()
      reject(makeError('invalid-image-file'))
    }

    img.src = rawDataUrl
  })
}

/**
 * Memvalidasi, menghapus EXIF, mengompresi foto di sisi klien, dan secara opsional
 * mengunggah ke Firebase Storage (dengan fallback aman ke Data URL terkompresi inline).
 */
export async function processAndUploadImage(file, opts = {}) {
  const check = validateRawImageFile(file)
  if (!check.ok) {
    throw makeError(check.error)
  }

  const rawDataUrl = await readFileAsDataUrl(file)
  let dataUrl = await compressImageDataUrl(rawDataUrl, {
    maxDim: opts.maxDim || 720,
    quality: opts.quality || 0.68,
    mime: opts.mime || 'image/webp',
  })

  if (dataUrl.length > MAX_DATA_IMAGE_CHARS) {
    dataUrl = await compressImageDataUrl(rawDataUrl, {
      maxDim: 520,
      quality: 0.52,
      mime: 'image/jpeg',
    })
  }

  if (!dataUrl || !isValidImageUrl(dataUrl)) {
    throw makeError('image-too-large')
  }

  if (
    opts.enableFirebaseStorage !== false &&
    typeof import.meta !== 'undefined' &&
    import.meta.env?.VITE_FIREBASE_STORAGE_BUCKET
  ) {
    let timerId
    try {
      const { app } = await import('@/lib/firebase')
      if (app) {
        const uploadPromise = (async () => {
          const { getStorage, ref, uploadString, getDownloadURL } = await import('firebase/storage')
          const storage = getStorage(app)
          const ext = dataUrl.startsWith('data:image/jpeg')
            ? 'jpg'
            : dataUrl.startsWith('data:image/png')
              ? 'png'
              : 'webp'
          const folder =
            typeof opts.folder === 'string' && /^[a-zA-Z0-9_-]+$/.test(opts.folder) ? opts.folder : 'uploads'
          const key = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`
          const storageRef = ref(storage, `${folder}/${key}`)
          await uploadString(storageRef, dataUrl, 'data_url')
          return getDownloadURL(storageRef)
        })()
        const timeoutPromise = new Promise((_, reject) => {
          timerId = setTimeout(() => reject(makeError('storage-timeout')), 3500)
        })
        const downloadUrl = await Promise.race([uploadPromise, timeoutPromise])
        if (
          typeof downloadUrl === 'string' &&
          downloadUrl.startsWith('https://') &&
          downloadUrl.length <= 500 &&
          isValidImageUrl(downloadUrl)
        ) {
          return { url: downloadUrl, source: 'storage' }
        }
      }
    } catch {
      /* fallback ke data URL terkompresi inline */
    } finally {
      if (timerId) clearTimeout(timerId)
    }
  }

  return { url: dataUrl, source: 'inline' }
}
