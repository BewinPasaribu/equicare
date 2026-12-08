import { useRef, useState, useEffect } from "react";
import SignatureCanvas from "react-signature-canvas";
import "./SignaturePad.css";

export default function SignaturePad({ label, value, onChange, penColor = "#1B3FA8" }) {
  const sigRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [isEmpty, setIsEmpty] = useState(true);

  useEffect(() => {
    if (open && sigRef.current) {
      sigRef.current.clear();
      setIsEmpty(true);
    }
  }, [open]);

  const handleSave = () => {
    if (!sigRef.current || sigRef.current.isEmpty()) {
      alert("Belum ada tanda tangan yang digambar. Coba gambar dulu di area putih-putih.");
      return;
    }
    // Downscale to keep Firestore storage light — with safe fallbacks
    // in case getTrimmedCanvas() fails in some browsers.
    try {
      let sourceCanvas;
      try {
        sourceCanvas = sigRef.current.getTrimmedCanvas();
      } catch (trimErr) {
        sourceCanvas = sigRef.current.getCanvas();
      }
      const small = document.createElement("canvas");
      small.width = 240;
      small.height = 100;
      const ctx = small.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, small.width, small.height);
      ctx.drawImage(sourceCanvas, 0, 0, small.width, small.height);
      const dataUrl = small.toDataURL("image/png", 0.7);
      onChange(dataUrl);
      setOpen(false);
    } catch (err) {
      // Last-resort fallback: save the raw (un-resized) signature directly.
      try {
        const dataUrl = sigRef.current.toDataURL("image/png");
        onChange(dataUrl);
        setOpen(false);
      } catch (err2) {
        console.error("Gagal menyimpan tanda tangan:", err, err2);
        alert("Gagal menyimpan tanda tangan. Coba Bersihkan lalu gambar ulang.");
      }
    }
  };

  const handleClearSaved = () => {
    onChange("");
  };

  return (
    <div className="sigpad">
      <label className="sigpad__label">{label}</label>
      {value ? (
        <div className="sigpad__preview">
          <img src={value} alt={`Paraf ${label}`} />
          <button type="button" className="sigpad__btn sigpad__btn--ghost" onClick={() => setOpen(true)}>
            Ganti
          </button>
          <button type="button" className="sigpad__btn sigpad__btn--ghost sigpad__btn--danger" onClick={handleClearSaved}>
            Hapus
          </button>
        </div>
      ) : (
        <button type="button" className="sigpad__btn sigpad__btn--primary" onClick={() => setOpen(true)}>
          ✍️ Tanda tangan di sini
        </button>
      )}

      {open && (
        <div className="sigpad__overlay" onClick={() => setOpen(false)}>
          <div className="sigpad__modal" onClick={(e) => e.stopPropagation()}>
            <h3>Paraf — {label}</h3>
            <p className="sigpad__hint">Gunakan jari atau stylus untuk tanda tangan di area bawah ini</p>
            <div className="sigpad__canvasWrap">
              <SignatureCanvas
                ref={sigRef}
                penColor={penColor}
                canvasProps={{ className: "sigpad__canvas" }}
                onEnd={() => setIsEmpty(sigRef.current?.isEmpty() ?? true)}
                onBegin={() => setIsEmpty(false)}
              />
            </div>
            <div className="sigpad__actions">
              <button type="button" className="sigpad__btn sigpad__btn--ghost" onClick={() => { sigRef.current.clear(); setIsEmpty(true); }}>
                Bersihkan
              </button>
              <button type="button" className="sigpad__btn sigpad__btn--ghost" onClick={() => setOpen(false)}>
                Batal
              </button>
              <button type="button" className="sigpad__btn sigpad__btn--primary" onClick={handleSave}>
                Simpan Paraf
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
