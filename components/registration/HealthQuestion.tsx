"use client";

import { useId, useState } from "react";
import { emptyHealth, healthAnswers, healthDetailsLimit, type HealthInfo } from "@/utils/registration-health";

export function HealthQuestion({
  initial = emptyHealth,
  onChange,
  fieldClassName,
}: {
  initial?: HealthInfo;
  onChange?: (info: HealthInfo) => void;
  fieldClassName?: string;
}) {
  const [info, setInfo] = useState(initial);
  const id = useId();

  function update(next: HealthInfo) {
    setInfo(next);
    onChange?.(next);
  }

  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="text-sm font-bold text-[#0b2d36]">Salud y cuidados durante el campamento</legend>
      <label>
        <span>¿Tienes alguna alergia a alimentos o medicamentos, restricción alimentaria o condición médica que debamos tener en cuenta? <span className="font-normal">(Opcional)</span></span>
        <select
          name="health_answer"
          className={fieldClassName}
          value={info.answer}
          onChange={(event) => {
            const answer = event.target.value as HealthInfo["answer"];
            update({ answer, details: answer === "yes" ? info.details : "" });
          }}
        >
          <option value="">Selecciona si deseas responder</option>
          {Object.entries(healthAnswers).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {info.answer === "yes" && (
        <label>
          <span>¿Qué debemos tener en cuenta?</span>
          <textarea
            name="health_details"
            className={fieldClassName}
            aria-describedby={id}
            rows={3}
            maxLength={healthDetailsLimit}
            required
            value={info.details}
            onChange={(event) => update({ ...info, details: event.target.value })}
          />
          <span id={id} className="text-xs font-normal text-[#506667]">
            Si tienes alergia a algún medicamento, indica su nombre si lo sabes. Cuéntanos qué cuidados necesitas.
          </span>
        </label>
      )}
    </fieldset>
  );
}
