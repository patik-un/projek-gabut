import { useEffect, useState } from 'react';
import { createLocalPhotoboothQr } from './photoboothQr.js';
import { createBoothScreenCopy } from './boothScreenText.js';

export default function PhotoboothQrCode({ value, copy = createBoothScreenCopy(), elementStyle = () => undefined }) {
  const [image, setImage] = useState({ value: null, url: null, failed: false });
  useEffect(() => {
    let active = true;
    setImage({ value, url: null, failed: false });
    if (value) createLocalPhotoboothQr(value).then(url => {
      if (active) setImage({ value, url, failed: false });
    }).catch(() => {
      if (active) setImage({ value, url: null, failed: true });
    });
    return () => { active = false; };
  }, [value]);
  if (!value) return null;
  const current = image.value === value ? image : { url: null, failed: false };
  const statusCopy = current.failed ? 'result.qr_failed' : 'result.qr_loading';
  return <div data-booth-element="result.qr_card" className="drive-qr-card" style={elementStyle('result.qr_card')}>
    <strong className="drive-qr-title" style={copy.position('result.qr_title')}>{copy.text('result.qr_title')}</strong>
    {current.url ? <img data-booth-element="result.qr_image" style={elementStyle('result.qr_image')} src={current.url} alt="Kode QR untuk membuka folder foto Google Drive" width="640" height="640" />
      : <p className="drive-qr-message" role="status" style={copy.position(statusCopy)}>{copy.text(statusCopy)}</p>}
    <span style={copy.position('result.qr_aim')}>{copy.text('result.qr_aim')}</span>
    <span className="drive-qr-hint" style={copy.position('result.qr_hint')}>{copy.text('result.qr_hint')}</span>
  </div>;
}
