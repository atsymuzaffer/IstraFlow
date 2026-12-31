import { useState, useRef, useEffect } from 'react'
import { Camera, ImagePlus } from 'lucide-react'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'

async function decode(frame: ImageBitmap | HTMLVideoElement) {
  const { BinaryBitmap, HybridBinarizer, MultiFormatReader, RGBLuminanceSource } = await import(
    '@zxing/library'
  )
  const w = frame instanceof HTMLVideoElement ? frame.videoWidth : frame.width
  const h = frame instanceof HTMLVideoElement ? frame.videoHeight : frame.height
  const ratio = Math.min(1, 1600 / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.round(w * ratio)
  c.height = Math.round(h * ratio)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(frame, 0, 0, c.width, c.height)
  const rgb = ctx.getImageData(0, 0, c.width, c.height).data
  const grey = new Uint8ClampedArray(rgb.length / 4)
  for (let i = 0; i < grey.length; i++) grey[i] = (rgb[4 * i] + 2 * rgb[4 * i + 1] + rgb[4 * i + 2]) >> 2
  return new MultiFormatReader()
    .decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(grey, c.width, c.height))), new Map())
    .getText()
}

export function Scanner({
  value,
  onChange,
  id,
  invalid,
}: {
  value: string
  onChange: (v: string) => void
  id: string
  invalid: boolean
}) {
  const [live, show] = useState(false)
  const [message, notify] = useState('')
  const source = useRef<HTMLVideoElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const session = useRef(0)
  const camera = useRef<MediaStream | null>(null)
  const update = useRef(onChange)
  useEffect(() => {
    update.current = onChange
  }, [onChange])
  useEffect(
    () => () => {
      session.current++
      camera.current?.getTracks().forEach((track) => track.stop())
    },
    [],
  )
  function stop() {
    session.current++
    camera.current?.getTracks().forEach((track) => track.stop())
    camera.current = null
    if (source.current) source.current.srcObject = null
    show(false)
    notify('')
  }
  function accept(text: string, run: number) {
    if (run !== session.current) return
    stop()
    if (!text.trim() || text.length > 1024 || /[\r\n]/.test(text)) {
      notify('Tek satırlık, en fazla 1024 karakterlik bir kod kullanın.')
      return
    }
    update.current(text.trim())
    notify('Kod okundu.')
  }
  async function open() {
    stop()
    const run = session.current
    try {
      show(true)
      notify('Kodu kameraya gösterin.')
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      })
      if (session.current !== run || !source.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      camera.current = stream
      const video = source.current
      video.srcObject = stream
      await video.play()
      const step = async () => {
        if (run !== session.current) return
        try {
          accept(await decode(video), run)
        } catch {
          if (run === session.current) window.setTimeout(step, 350)
        }
      }
      void step()
    } catch {
      if (run === session.current) {
        stop()
        notify('Kamera açılamadı. HTTPS ve kamera iznini kontrol edin veya görsel seçin.')
      }
    }
  }
  async function read(file: File) {
    stop()
    const run = session.current
    notify('Kod aranıyor…')
    try {
      if (file.size > 10485760) throw Error()
      const frame = await createImageBitmap(file)
      try {
        accept(await decode(frame), run)
      } finally {
        frame.close()
      }
    } catch {
      if (run === session.current)
        notify('Kod okunamadı. En fazla 10 MB net bir görsel seçin veya elle girin.')
    }
  }
  return (
    <div className="space-y-2">
      <input
        id={id}
        className={inputClass(invalid)}
        maxLength={1024}
        value={value}
        placeholder="Kod okutun veya yazın"
        onChange={(e) => {
          stop()
          onChange(e.target.value)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.preventDefault()
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={live ? stop : open}>
          <Camera size={14} />
          {live ? 'Kamerayı kapat' : 'Kamerayla tara'}
        </Button>
        <Button size="sm" onClick={() => picker.current?.click()}>
          <ImagePlus size={14} />
          Görselden oku
        </Button>
        <input
          hidden
          aria-label="Kod görseli"
          type="file"
          ref={picker}
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void read(file)
          }}
        />
      </div>
      <video ref={source} hidden={!live} muted playsInline className="max-h-60 w-full rounded-lg" />
      {message && (
        <p role="status" className="text-xs text-(--fg-2)">
          {message}
        </p>
      )}
    </div>
  )
}
