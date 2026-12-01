import { useEffect } from "react";
import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { PublicSiteData } from "@/lib/sites";
import { SiteRenderer, trackSite } from "@/components/site/SiteRenderer";
import { Logo } from "@/components/Logo";
import { Spinner } from "@/components/ui";

/** Página web pública de un negocio: eventos360oficial.com/<direccion>. */
export default function PublicSite() {
  const { slug = "" } = useParams();
  const { data, isLoading, error } = useQuery({
    queryKey: ["public-site", slug.toLowerCase()],
    queryFn: async () => {
      const { data: d, error: e } = await supabase.rpc("public_site", { p_slug: slug.toLowerCase() });
      if (e) throw new Error(e.message);
      return d as PublicSiteData | null;
    },
    staleTime: 60_000,
  });
  useEffect(() => { if (data) trackSite(slug.toLowerCase(), "view"); }, [data, slug]);
  useEffect(() => {
    if (!data) return;
    const name = data.content?.hero?.title || data.business.name;
    document.title = `${name}${data.content?.hero?.tagline ? ` · ${data.content.hero.tagline}` : ""}`;
    const meta = document.querySelector('meta[name="description"]');
    const prev = meta?.getAttribute("content");
    meta?.setAttribute("content", (data.content?.hero?.text || `${data.business.name}: servicios para eventos.`).slice(0, 160));
    return () => { if (prev != null) meta?.setAttribute("content", prev); };
  }, [data]);

  if (isLoading) return <div className="grid min-h-dvh place-items-center bg-paper"><Spinner /></div>;
  if (error || !data) {
    return (
      <div className="grid min-h-dvh place-items-center bg-paper px-5 text-center">
        <div>
          <h1 className="font-display text-3xl font-semibold">Página no encontrada</h1>
          <p className="mx-auto mt-2 max-w-sm text-muted">{error ? "No pudimos cargar la página. Revisa tu conexión e inténtalo de nuevo." : "Esta dirección no existe o el negocio todavía no publicó su página."}</p>
          <Link to="/" className="mt-8 inline-block"><Logo /></Link>
        </div>
      </div>
    );
  }
  return <SiteRenderer data={data} slug={slug.toLowerCase()} />;
}
