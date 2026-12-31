/** Manifiesto propio de cada enlace: la app instalada abre directo la pantalla de esa persona. */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[\w-]{32,64}$/.test(token)) return new Response(null, { status: 404 });
  const url = `/puntos/anotar/${token}`;
  return Response.json(
    {
      id: url,
      name: "Puntos Radical 2.0",
      short_name: "Puntos",
      lang: "es",
      start_url: url,
      scope: "/puntos",
      display: "standalone",
      background_color: "#f4f6f2",
      theme_color: "#0b2d36",
      icons: [
        { src: "/assets/brand/app-192.png", sizes: "192x192", type: "image/png" },
        { src: "/assets/brand/app-512.png", sizes: "512x512", type: "image/png" },
        { src: "/assets/brand/app-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "private, max-age=3600" } },
  );
}
