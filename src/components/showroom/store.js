import { GalleryStore } from "../gallery/store";

// The showroom's per-hero state: the gallery's (scroll progress, header,
// cursor, Rooms menu, the works' wall labels) plus the bar it sits under and
// the work the visitor came from.
export class ShowroomStore extends GalleryStore {
  inset = 0; // px of bar under the header (an artwork's view bar) the labels keep clear of
  // the work the visitor came from (an artwork's page): the slot it hangs in,
  // the work, and whether it takes the place of the model's own (swap)
  featured = null;
}
