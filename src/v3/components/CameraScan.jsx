// Scan a code with the device camera (1 Dec 2026) — for a tablet without a handheld scanner: the operation QR label on a
// machine (OPN-<id>) or a person's ID card (Code 128). html5-qrcode, as 2.0's machine complaint page; the camera is released
// as soon as a code is read or the window closes.
import { useEffect, useRef, useState } from 'react';
import Modal from '../../shared/Modal';
import { SecondaryButton } from './ui';

let seq = 0;
export default function CameraScan({ title = 'Scan with the camera', onCode, onClose }) {
    const id = useRef(`cam-scan-${++seq}`).current;
    const [error, setError] = useState('');
    const done = useRef(false);
    const cb = useRef(onCode);
    cb.current = onCode;   // the latest handler, without restarting the camera on every render
    useEffect(() => {
        let scanner = null; let stopped = false;
        (async () => {
            try {
                const { Html5Qrcode } = await import('html5-qrcode');
                if (stopped) return;
                scanner = new Html5Qrcode(id, { verbose: false });
                await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: (w, h) => { const s = Math.floor(Math.min(w, h) * 0.75); return { width: s, height: s }; } },
                    (text) => {
                        if (done.current) return;
                        done.current = true;
                        scanner.stop().catch(() => {}).finally(() => cb.current(text));
                    }, () => { /* no code in this frame */ });
            } catch (e) {
                setError(/permission|NotAllowed/i.test(String(e?.message || e)) ? 'The camera is blocked — allow it for this site in the browser settings.' : `The camera could not start: ${e?.message || e}`);
            }
        })();
        return () => { stopped = true; if (scanner && !done.current) scanner.stop().catch(() => {}); };
    }, [id]);
    return (
        <Modal title={title} onClose={onClose}>
            <div className="w-[min(420px,86vw)] space-y-3">
                <div id={id} className="w-full overflow-hidden rounded-xl bg-slate-900 min-h-[240px]" />
                {error ? <p className="text-sm text-rose-700">{error}</p> : <p className="text-xs text-slate-500">Hold the QR label or the ID card in the square.</p>}
                <div className="flex justify-end"><SecondaryButton onClick={onClose}>Close</SecondaryButton></div>
            </div>
        </Modal>
    );
}
