import { Suspense } from "react";
import { notFound } from "next/navigation";
import ArtworkView from "@/components/showroom/ArtworkView";
import { WORKS } from "@/components/showroom/studio";
import { VIEW_IDS, VIEW_LIST } from "@/components/showroom/viewList";

// Each work's three views, each its own page (built ahead), opening like a
// pop-up over the work: /products/<id>/home, /ar and /wall
export function generateStaticParams() {
  return WORKS.flatMap((w) => VIEW_IDS.map((view) => ({ id: w.id, view })));
}

export async function generateMetadata({ params }) {
  const { id, view } = await params;
  const work = WORKS.find((w) => w.id === id);
  const v = VIEW_LIST.find((x) => x.id === view);
  if (!work || !v) return {};
  return {
    title: `${work.title}: ${v.label} — Zigguratss`,
    description: `${v.label}: ${work.title}, an original work by ${work.artist}, ${work.width} × ${work.height} cm. ${v.note}.`,
  };
}

// (not async: the work is read inside the boundary)
export default function ArtworkViewPage({ params }) {
  return (
    <main>
      <Suspense fallback={null}>
        {params.then(({ id, view }) => {
          if (!WORKS.some((w) => w.id === id) || !VIEW_IDS.includes(view)) notFound();
          return <ArtworkView id={id} view={view} />;
        })}
      </Suspense>
    </main>
  );
}
