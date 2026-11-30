'use client'

// Chụp ảnh nhanh bằng camera trước khi chấm công. Ảnh thu nhỏ (rộng 480px, JPEG)
// để gửi nhanh và nhẹ; chỉ lưu lại để quản lý đối soát khi cần.

import { useEffect, useRef, useState } from 'react'

const MAX_WIDTH = 480

export default function SelfieCapture({ onCapture }: { onCapture: (dataUrl: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let stream: MediaStream | null = null
    let cancelled = false
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'user' }, audio: false })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop())
          return
        }
        stream = s
        const video = videoRef.current
        if (!video) return
        video.srcObject = s
        void video.play().then(() => setReady(true))
      })
      .catch(() => setError('Không mở được camera trước. Vui lòng cho phép trình duyệt dùng camera rồi thử lại.'))
    return () => {
      cancelled = true
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  const capture = () => {
    const video = videoRef.current
    if (!video || !video.videoWidth) return
    const scale = Math.min(1, MAX_WIDTH / video.videoWidth)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    onCapture(canvas.toDataURL('image/jpeg', 0.7))
  }

  if (error) return <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-2xl bg-black">
        <video ref={videoRef} playsInline muted className="aspect-[3/4] w-full -scale-x-100 object-cover" />
      </div>
      <button
        type="button"
        disabled={!ready}
        onClick={capture}
        className="w-full rounded-xl bg-primary-600 py-3 text-sm font-bold text-white disabled:opacity-50"
      >
        Chụp ảnh
      </button>
    </div>
  )
}
