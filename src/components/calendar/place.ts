const TOP_BAR_PX = 64;

/** Where the day rows on screen are, first first. */
export type Place = { id: string; top: number }[];

export function notePlace(): Place {
  return [...document.querySelectorAll('[id^="day-"]')].flatMap((row) => {
    const { top, bottom } = row.getBoundingClientRect();
    const onScreen = bottom > TOP_BAR_PX && top < window.innerHeight;
    return onScreen ? [{ id: row.id, top }] : [];
  });
}

/** Puts back the first of those rows still there. True if the page scrolled. */
export function restorePlace(place: Place): boolean {
  for (const { id, top } of place) {
    const row = document.getElementById(id);
    if (!row) continue;
    const moved = row.getBoundingClientRect().top - top;
    if (moved) window.scrollBy(0, moved);
    return moved !== 0;
  }
  return false;
}
