import { useEffect, useState } from "react";
import { createBoothScreenCopy } from "./boothScreenText.js";

export default function PhotoboothGifResults({ printUrl, assets, busy, errors, onRetry, canRetry = true,
  copy = createBoothScreenCopy(), elementStyle = () => undefined }) {
  const [selected, setSelected] = useState("print");
  useEffect(() => { if (selected !== "print" && !assets.some((item) => item.kind === selected)) setSelected("print"); }, [assets, selected]);
  const asset = assets.find((item) => item.kind === selected);
  const assetCopyId = (item) => item.kind === "photos" ? "result.gif_photos" : "result.gif_strip";
  const downloadCopyId = (item) => item.kind === "photos" ? "result.download_photos" : "result.download_strip_gif";
  return <div data-booth-element="result.gallery" className="photobooth-gif-results" style={elementStyle("result.gallery")}>
    <div data-booth-element="result.tabs" className="final-result-tabs" role="tablist" aria-label="Jenis hasil photobooth" style={elementStyle("result.tabs")}>
      <button type="button" role="tab" aria-selected={selected === "print"} style={copy.position("result.print_tab")} onClick={() => setSelected("print")}>{copy.text("result.print_tab")}</button>
      {assets.map((item) => <button type="button" key={item.kind} role="tab" style={copy.position(assetCopyId(item))} aria-selected={selected === item.kind} onClick={() => setSelected(item.kind)}>{copy.text(assetCopyId(item))}</button>)}
    </div>
    <div data-booth-element="result.image_frame" className="final-strip-render" style={elementStyle("result.image_frame")}>
      {asset || printUrl ? <img data-booth-element="result.image" style={elementStyle("result.image")} src={asset?.dataUrl || printUrl} alt={asset ? copy.text(assetCopyId(asset)) : "Preview hasil photobooth"} />
        : <span style={copy.position("result.gif_loading")}>{copy.text("result.gif_loading")}</span>}
    </div>
    <div data-booth-element="result.downloads" className="final-result-downloads" style={elementStyle("result.downloads")}>
      {printUrl && <a href={printUrl} style={copy.position("result.download_strip")} download="photobooth-strip.jpg">{copy.text("result.download_strip")}</a>}
      {assets.map((item) => <a key={item.kind} href={item.dataUrl} style={copy.position(downloadCopyId(item))} download={item.filename}>{copy.text(downloadCopyId(item), { name: copy.text(assetCopyId(item)) })}</a>)}
    </div>
    {busy && <p role="status" style={copy.position("result.gif_pending")}>{copy.text("result.gif_pending")}</p>}
    {assets.length > 0 && <small style={copy.position("result.gif_tip")}>{copy.text("result.gif_tip")}</small>}
    {errors.length > 0 && <div data-booth-element="result.gif_error" className="final-gif-error" style={elementStyle("result.gif_error")}><div role="alert">
      {errors.map((error, index) => {
        const copyId = error.kind ? "result.gif_failed" : "result.gif_failed_generic";
        const fallback = copy.text("result.gif_failed_generic");
        const message = error.kind ? copy.text(copyId, { name: copy.text(assetCopyId(error)), message: error.message || fallback })
          : [fallback, error.message].filter(Boolean).join(": ");
        return <p key={index} style={copy.position(copyId)}>{message}</p>;
      })}
      </div>
      <button type="button" className="secondary-button compact" style={copy.position("result.retry_gif")} disabled={busy || !canRetry} onClick={onRetry}>{copy.text("result.retry_gif")}</button>
      <small style={copy.position("result.retry_gif_tip")}>{copy.text("result.retry_gif_tip")}</small>
    </div>}
  </div>;
}
