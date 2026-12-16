"use client";

import { useEffect, useState } from "react";

function PaymentQr({ uri }: { uri: string }) {
  const [qr, setQr] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    void import("qrcode")
      .then(({ default: QRCode }) => QRCode.toDataURL(uri, { errorCorrectionLevel: "M", margin: 4, width: 256 }))
      .then(image => { if (current) setQr(image); })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [uri]);

  return qr
    ? <img className="mx-auto" src={qr} width={192} height={192} alt="UPI payment QR for the selected amount" />
    : <p className="hint" role="status">{failed ? "Couldn’t create a QR. Try opening your UPI app instead." : "Preparing payment QR…"}</p>;
}

export default function UpiPayment({ uri, hidePayment }: { uri: string | null; hidePayment: boolean }) {
  if (hidePayment) return null;
  if (!uri) return <p className="hint">UPI payment details are no longer available here. If you already paid, you can still try submitting the same reference.</p>;
  return <div className="sheet">
    <p className="hint">This sends real money directly to the couple. Verify the recipient and amount in your UPI app.</p>
    {/* Use a user-initiated custom-scheme navigation rather than an automatic redirect. */}
    <a href={uri} className="primary studio-link w-full">Open UPI app</a>
    <details className="mt-3">
      <summary>Show payment QR</summary>
      <PaymentQr key={uri} uri={uri} />
      <p className="hint">Scan with a UPI app on another device.</p>
    </details>
  </div>;
}
