"use client";

import { useState } from "react";
import { adminInputClass } from "../types";

export function InvitePaymentFields() {
  const [kind, setKind] = useState<"paid" | "registration_only">("paid");
  const [method, setMethod] = useState<"yape" | "efectivo">("yape");

  return (
    <>
      <label className="block text-sm font-semibold text-[#082e39]">
        Caso
        <select name="kind" value={kind} onChange={(event) => setKind(event.target.value as typeof kind)} className={`${adminInputClass} mt-2`}>
          <option value="paid">Ya pagó fuera de la web</option>
          <option value="registration_only">Se inscribió fuera, aún no pagó</option>
        </select>
      </label>
      {kind === "paid" && (
        <>
          <label className="block text-sm font-semibold text-[#082e39]">
            Abono recibido (S/)
            <input name="amount" type="number" required min={50} max={250} step={1} defaultValue={50} className={`${adminInputClass} mt-2`} />
          </label>
          <label className="block text-sm font-semibold text-[#082e39]">
            Medio de pago
            <select name="method" value={method} onChange={(event) => setMethod(event.target.value as typeof method)} className={`${adminInputClass} mt-2`}>
              <option value="yape">Yape o transferencia</option>
              <option value="efectivo">Efectivo</option>
            </select>
          </label>
          <label className="block text-sm font-semibold text-[#082e39]">
            {method === "efectivo" ? "Foto del recibo (opcional)" : "Comprobante del pago"}
            <input key={method} name="receipt" type="file" required={method === "yape"} accept="image/jpeg,image/png,image/webp" className={`${adminInputClass} mt-2 py-2`} />
            <span className="mt-1 block text-xs font-normal text-slate-500">
              {method === "efectivo" ? "Si no hay recibo, anota en la nota interna quién recibió el dinero." : "JPG, PNG o WebP, hasta 3,5 MB."}
            </span>
          </label>
        </>
      )}
      {kind === "registration_only" && (
        <p className="self-center text-sm text-[#36504c]">Se registrará S/ 0 pagado. La persona podrá abonar el saldo desde su espacio.</p>
      )}
    </>
  );
}
