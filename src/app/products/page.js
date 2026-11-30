import { SiteHeader } from "@/components/gallery/Overlay";
import Collection from "@/components/showroom/Collection";

export const metadata = {
  title: "Zigguratss — Products: the collection",
  description:
    "Original works from the Zigguratss collection. Choose one to see its details, walk it through a home, or try it on a wall in your own colour and frame.",
};

export default function Products() {
  return (
    <main>
      <SiteHeader />
      <Collection />
    </main>
  );
}
