import { Component } from "react";

const TOP_BAR_PX = 64;

interface HoldScrollProps {
  /** Changing it replaces the rows, so there is no place to keep. */
  filter: string;
  /** The first day shown. Moving it earlier holds even at the top of the page. */
  start: string;
  onHeld: () => void;
  children: React.ReactNode;
}

interface Place {
  id: string;
  top: number;
}

/** Keeps the day row being read where it is while the agenda around it changes. */
export class HoldScroll extends Component<HoldScrollProps> {
  // A class, because only this reads the DOM just before an update changes it.
  getSnapshotBeforeUpdate(previous: HoldScrollProps): Place | null {
    const { filter, start } = this.props;
    if (filter !== previous.filter) return null;
    // Someone at the very top expects to see what is newly above.
    if (window.scrollY <= 0 && start >= previous.start) return null;

    for (const row of document.querySelectorAll('[id^="day-"]')) {
      const { top, bottom } = row.getBoundingClientRect();
      if (bottom > TOP_BAR_PX) return { id: row.id, top };
    }
    return null;
  }

  componentDidUpdate(_props: unknown, _state: unknown, place: Place | null) {
    const row = place && document.getElementById(place.id);
    if (!row) return;
    const moved = row.getBoundingClientRect().top - place.top;
    if (!moved) return;
    window.scrollBy(0, moved);
    this.props.onHeld();
  }

  render() {
    return this.props.children;
  }
}
