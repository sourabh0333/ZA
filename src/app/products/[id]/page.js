import { Suspense } from "react";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/gallery/Overlay";
import ArtworkDetail from "@/components/showroom/ArtworkDetail";
import { WORKS } from "@/components/showroom/studio";

// every work in the catalogue has its page, built ahead (any other address is not found)
export function generateStaticParams() {
  return WORKS.map((w) => ({ id: w.id }));
}

export async function generateMetadata({ params }) {
  const { id } = await params;
  const work = WORKS.find((w) => w.id === id);
  if (!work) return {};
  return {
    title: `${work.title} by ${work.artist} — Zigguratss`,
    description: `${work.title}, an original work by ${work.artist}: ${work.medium}, ${work.width} × ${work.height} cm. See it in a home, or try it on your wall.`,
  };
}

// (not async: the work is read inside the boundary, so the header renders at once)
export default function Artwork({ params }) {
  return (
    <main>
      <SiteHeader />
      <Suspense fallback={null}>
        {params.then(({ id }) => {
          if (!WORKS.some((w) => w.id === id)) notFound();
          return <ArtworkDetail id={id} />;
        })}
      </Suspense>
    </main>
  );
}
