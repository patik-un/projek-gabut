import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import './BoothStatusToast.css';

export default function BoothStatusToast({message,fullscreen=false,style,closeStyle}) {
  const [visible,setVisible]=useState(false);
  useEffect(()=>{
    setVisible(Boolean(message));
    if (!message) return undefined;
    let active=true;
    const timer=window.setTimeout(()=>{if(active)setVisible(false);},4000);
    return ()=>{active=false;window.clearTimeout(timer);};
  },[message]);
  if (!message || !visible) return null;
  const toast = <aside data-booth-element="notice.toast" className={`booth-status-toast${fullscreen?' is-fullscreen':''}`} style={style} role="status" aria-live="polite" aria-atomic="true">
    <span>{message}</span>
    <button data-booth-element="notice.close" style={closeStyle} type="button" aria-label="Tutup pemberitahuan" onClick={()=>setVisible(false)}>×</button>
  </aside>;
  return fullscreen || style?.['--booth-label-offset'] || closeStyle?.['--booth-label-offset']
    ? toast : createPortal(toast,document.body);
}
