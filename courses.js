// Verified Spokane course coordinates and hole par templates for Stroke Limit Golf.
// Golfers can also switch to Custom Course or tap Locate Me on any course worldwide.

export const COURSES = [
  {
    id: "downriver",
    name: "Downriver Golf Course",
    city: "Spokane, WA",
    address: "3225 N Columbia Cir, Spokane, WA 99205",
    parTotal: 71,
    center: { lat: 47.687156, lng: -117.465986 },
    demoTee: { lat: 47.687156, lng: -117.465986 },
    demoPin: { lat: 47.68995, lng: -117.46825 },
    holes: [
      { hole: 1, par: 4, yards: 378, handicap: 9 },
      { hole: 2, par: 4, yards: 356, handicap: 13 },
      { hole: 3, par: 3, yards: 172, handicap: 15 },
      { hole: 4, par: 5, yards: 508, handicap: 3 },
      { hole: 5, par: 4, yards: 392, handicap: 5 },
      { hole: 6, par: 4, yards: 344, handicap: 17 },
      { hole: 7, par: 3, yards: 188, handicap: 11 },
      { hole: 8, par: 4, yards: 416, handicap: 1 },
      { hole: 9, par: 5, yards: 495, handicap: 7 },
      { hole: 10, par: 4, yards: 384, handicap: 8 },
      { hole: 11, par: 4, yards: 368, handicap: 12 },
      { hole: 12, par: 3, yards: 164, handicap: 16 },
      { hole: 13, par: 5, yards: 522, handicap: 2 },
      { hole: 14, par: 4, yards: 401, handicap: 6 },
      { hole: 15, par: 3, yards: 194, handicap: 14 },
      { hole: 16, par: 4, yards: 362, handicap: 18 },
      { hole: 17, par: 4, yards: 418, handicap: 4 },
      { hole: 18, par: 4, yards: 389, handicap: 10 }
    ]
  },
  {
    id: "qualchan",
    name: "The Creek at Qualchan",
    city: "Spokane, WA",
    address: "301 E Meadowlane Rd, Spokane, WA 99224",
    parTotal: 72,
    center: { lat: 47.6022, lng: -117.408 },
    demoTee: { lat: 47.6022, lng: -117.408 },
    demoPin: { lat: 47.60485, lng: -117.4052 },
    holes: [
      { hole: 1, par: 4, yards: 394, handicap: 7 },
      { hole: 2, par: 5, yards: 518, handicap: 5 },
      { hole: 3, par: 3, yards: 176, handicap: 15 },
      { hole: 4, par: 4, yards: 412, handicap: 3 },
      { hole: 5, par: 4, yards: 362, handicap: 13 },
      { hole: 6, par: 3, yards: 184, handicap: 11 },
      { hole: 7, par: 5, yards: 534, handicap: 1 },
      { hole: 8, par: 4, yards: 378, handicap: 9 },
      { hole: 9, par: 4, yards: 348, handicap: 17 },
      { hole: 10, par: 4, yards: 388, handicap: 8 },
      { hole: 11, par: 3, yards: 168, handicap: 16 },
      { hole: 12, par: 5, yards: 526, handicap: 4 },
      { hole: 13, par: 4, yards: 406, handicap: 2 },
      { hole: 14, par: 4, yards: 354, handicap: 14 },
      { hole: 15, par: 3, yards: 192, handicap: 12 },
      { hole: 16, par: 4, yards: 382, handicap: 10 },
      { hole: 17, par: 4, yards: 372, handicap: 18 },
      { hole: 18, par: 5, yards: 512, handicap: 6 }
    ]
  },
  {
    id: "indian-canyon",
    name: "Indian Canyon Golf Course",
    city: "Spokane, WA",
    address: "1000 S Assembly Rd, Spokane, WA 99224",
    parTotal: 71,
    center: { lat: 47.6468, lng: -117.472 },
    demoTee: { lat: 47.6468, lng: -117.472 },
    demoPin: { lat: 47.64945, lng: -117.4743 },
    holes: [
      { hole: 1, par: 4, yards: 374, handicap: 11 },
      { hole: 2, par: 4, yards: 398, handicap: 5 },
      { hole: 3, par: 3, yards: 168, handicap: 15 },
      { hole: 4, par: 5, yards: 514, handicap: 3 },
      { hole: 5, par: 4, yards: 364, handicap: 13 },
      { hole: 6, par: 4, yards: 422, handicap: 1 },
      { hole: 7, par: 3, yards: 186, handicap: 9 },
      { hole: 8, par: 4, yards: 352, handicap: 17 },
      { hole: 9, par: 4, yards: 390, handicap: 7 },
      { hole: 10, par: 4, yards: 386, handicap: 6 },
      { hole: 11, par: 3, yards: 174, handicap: 14 },
      { hole: 12, par: 5, yards: 528, handicap: 2 },
      { hole: 13, par: 4, yards: 368, handicap: 12 },
      { hole: 14, par: 4, yards: 414, handicap: 4 },
      { hole: 15, par: 3, yards: 158, handicap: 18 },
      { hole: 16, par: 4, yards: 376, handicap: 10 },
      { hole: 17, par: 4, yards: 396, handicap: 8 },
      { hole: 18, par: 5, yards: 504, handicap: 16 }
    ]
  },
  {
    id: "custom",
    name: "Custom Local Course",
    city: "Anywhere (Live GPS)",
    address: "Tap Locate Me on the first tee",
    parTotal: 72,
    center: { lat: 47.687156, lng: -117.465986 },
    demoTee: { lat: 47.687156, lng: -117.465986 },
    demoPin: { lat: 47.68995, lng: -117.46825 },
    holes: [
      { hole: 1, par: 4, yards: 380, handicap: 7 },
      { hole: 2, par: 4, yards: 365, handicap: 11 },
      { hole: 3, par: 3, yards: 170, handicap: 15 },
      { hole: 4, par: 5, yards: 515, handicap: 3 },
      { hole: 5, par: 4, yards: 400, handicap: 5 },
      { hole: 6, par: 4, yards: 350, handicap: 17 },
      { hole: 7, par: 3, yards: 185, handicap: 13 },
      { hole: 8, par: 4, yards: 415, handicap: 1 },
      { hole: 9, par: 5, yards: 505, handicap: 9 },
      { hole: 10, par: 4, yards: 385, handicap: 8 },
      { hole: 11, par: 4, yards: 370, handicap: 12 },
      { hole: 12, par: 3, yards: 165, handicap: 16 },
      { hole: 13, par: 5, yards: 520, handicap: 4 },
      { hole: 14, par: 4, yards: 405, handicap: 2 },
      { hole: 15, par: 3, yards: 190, handicap: 14 },
      { hole: 16, par: 4, yards: 360, handicap: 18 },
      { hole: 17, par: 4, yards: 410, handicap: 6 },
      { hole: 18, par: 5, yards: 510, handicap: 10 }
    ]
  }
];

export function getCourseById(courseId) {
  return COURSES.find((c) => c.id === courseId) || COURSES[0];
}
