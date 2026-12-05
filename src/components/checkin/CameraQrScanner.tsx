'use client'

// Quét mã QR Kiosk ngay trong trang chấm công (camera sau). Không mở đường link,
// nên chuyển tiếp mã cho người khác cũng không chấm công được.

import { useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'

export default function CameraQrScanner({ onResult }: { onResult: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [error, setError] = useState('')
  const doneRef = useRef(false)

  useEffect(() => {
    let stream: MediaStream | null = null
    let raf = 0
    let cancelled = false

    const tick = () => {
      const video = videoRef.current
      const canvas = canvasRef.current
      if (!video || !canvas || cancelled || doneRef.current) return
      if (video.readyState === video.HAVE_ENOUGH_DATA) {
        const w = video.videoWidth
        const h = video.videoHeight
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (ctx) {
          ctx.drawImage(video, 0, 0, w, h)
          const found = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })
          if (found?.data) {
            // Mã Kiosk có thể là mã thô hoặc đường link …/checkin?qr=…
            let code = found.data
            try {
              const url = new URL(code)
              code = url.searchParams.get('qr') || code
            } catch {
              // không phải đường link
            }
            doneRef.current = true
            onResult(code)
            return
          }
        }
      }
      raf = requestAnimationFrame(tick)
    }

    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop())
          return
        }
        stream = s
        const video = videoRef.current
        if (!video) return
        video.srcObject = s
        void video.play().then(() => {
          raf = requestAnimationFrame(tick)
        })
      })
      .catch(() => setError('Không mở được camera. Vui lòng cho phép trình duyệt dùng camera rồi thử lại.'))

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [onResult])

  if (error) return <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>

  return (
    <div className="relative overflow-hidden rounded-2xl bg-black">
      <video ref={videoRef} playsInline muted className="aspect-square w-full object-cover" />
      <div className="pointer-events-none absolute inset-8 rounded-2xl border-2 border-white/80" />
      <canvas ref={canvasRef} className="hidden" />
    </div>
  )
}
