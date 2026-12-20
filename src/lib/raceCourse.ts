export type CoursePoint = { x:number; y:number };

/** Schematic course: ordered stages, not time, fitness, or course elevation. */
export function raceCourse(count:number):CoursePoint[] {
  return Array.from({length:count},(_,i)=>({
    x:count===1?50:11+78*i/(count-1),
    y:i%2===0 ? 34 : 68,
  }));
}
