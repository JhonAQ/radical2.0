import Link from "next/link";

export default function EnlaceNoSirve() {
  return (
    <main className="grid min-h-svh place-items-center bg-[#f4f6f2] px-4 text-center text-[#10343d]">
      <div className="max-w-sm">
        <h1 className="text-2xl font-extrabold">Este enlace no sirve</h1>
        <p className="mt-2 text-sm text-[#46605f]">Puede que esté incompleto o que lo hayan desactivado. Pide uno nuevo al equipo.</p>
        <Link href="/puntos" className="mt-6 inline-block rounded-xl bg-[#0b2d36] px-5 py-3 text-sm font-bold text-white">
          Ver el puntaje
        </Link>
      </div>
    </main>
  );
}
