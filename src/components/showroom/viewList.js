// The three ways to see a work, each a page of its own (/products/<id>/<view>):
// their ids and words, for the pages (on the server) and views.jsx (in the browser)
export const VIEW_LIST = [
  { id: "home", label: "View in a home", short: "In a home", tiny: "Home", note: "Walk a home hung with the collection" },
  { id: "ar", label: "View in your room", short: "In your room", tiny: "AR", note: "On your own wall, through your phone's camera" },
  { id: "wall", label: "Design your wall", short: "Your wall", tiny: "Wall", note: "Your colour, your frame, true size" },
];
export const VIEW_IDS = VIEW_LIST.map((v) => v.id);
