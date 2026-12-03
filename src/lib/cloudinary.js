/**
 * Upload foto opsional ke Cloudinary (paket gratis, unsigned upload preset).
 * Foto dikompres di browser dulu agar hemat kuota & cepat.
 * Hanya `imageUrl` yang disimpan di Firestore.
 */
import { isDemo } from './api'

const CLOUD = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME
const PRESET = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET

export const cloudinaryEnabled = Boolean(CLOUD && PRESET)
/** Di mode demo foto tetap bisa (disimpan sebagai data URL kecil di localStorage) */
export const photoEnabled = cloudinaryEnabled || isDemo

export function compressImage(file, maxSize = 1280, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * scale)
      canvas.height = Math.round(img.height * scale)
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('compress-failed'))), 'image/jpeg', quality)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('invalid-image'))
    }
    img.src = url
  })
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = reject
    r.readAsDataURL(blob)
  })
}

export async function uploadImage(file) {
  if (!file) return ''
  if (file.size > 5 * 1024 * 1024) throw new Error('Foto maksimal 5 MB')
  if (cloudinaryEnabled) {
    const blob = await compressImage(file)
    const form = new FormData()
    form.append('file', blob, 'laporan.jpg')
    form.append('upload_preset', PRESET)
    form.append('folder', 'safegrid')
    const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD}/image/upload`, { method: 'POST', body: form })
    const data = await res.json()
    if (!res.ok) throw new Error(data?.error?.message || 'Upload gagal')
    return data.secure_url
  }
  if (isDemo) {
    const blob = await compressImage(file, 640, 0.6)
    return blobToDataUrl(blob)
  }
  return ''
}
