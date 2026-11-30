// The people in the home: the gallery's own figures (Rocketbox avatars, MIT,
// baked with their clips by scene/people/bake.mjs into public/gallery/people),
// placed here as for a gathering at home. The fields are the gallery's
// (src/components/gallery/visitors.js): pos under the hips at the soles, in
// scene coordinates (x east, y up, z south), look the point on the floor plan
// they face, at seconds into what they do, acts how a drinker's clips take
// turns, walk a stroller's way. Nobody stands between the walk and a work it
// stops at, or within a metre of the walk.
const SIP = (who) => [
  [`${who}_drink_idle`, 1],
  [`${who}_drink_drinking`, 1],
];

export const RESIDENTS = [
  // the study: someone browsing the shelves
  { id: "elder", pos: [0.95, 0, -3.3], look: [0, -3.3], at: 2 },
  // out on the terrace, strolling along the glass and looking out at the meadow
  {
    id: "stroller",
    pos: [1.8, -0.02, -13.2],
    look: [9.2, -13.2],
    at: 0,
    walk: { to: [9.2, -13.2], looks: [[1.8, -17], [9.2, -17]], pause: 1, start: 0.3 },
  },
  // the dining room: one at the table, on the near side's middle chair
  {
    id: "bench",
    pos: [8.03, 0.02, -8.6],
    look: [9.5, -8.6],
    at: 3,
    shadows: [[8.08, 0.47, -8.6, 0.45, 0.45, 0.4]],
  },
  // the kitchen: two at the counter by the window, talking, she with a glass
  // (clear of the way round the island to the sitting room)
  { id: "room_wine", pos: [14.3, 0, -10.5], look: [15.0, -10.65], at: 4, acts: SIP("f") },
  { id: "room_talk", pos: [15.0, 0, -10.65], look: [14.3, -10.5], at: 7 },
  // the sitting room: a couple by the window, she talks, he has a glass
  { id: "gilded_f", pos: [15.5, 0, -0.85], look: [16.15, -0.7], at: 9 },
  { id: "gilded_m", pos: [16.15, 0, -0.7], look: [15.5, -0.85], at: 2, acts: SIP("m") },
].map((p) => ({ env: "b", ...p }));

export const RESIDENT_URLS = RESIDENTS.map((p) => `/gallery/people/${p.id}.glb`);
