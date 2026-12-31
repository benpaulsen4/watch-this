import { useState } from "react";

/**
 * State that can be set here, and takes `value` again whenever that changes.
 * A render with the same `value` leaves it alone.
 */
export function useFollowedState<T>(value: T) {
  const [state, setState] = useState(value);
  const [followed, setFollowed] = useState(value);
  if (value !== followed) {
    setFollowed(value);
    setState(value);
  }
  return [state, setState] as const;
}
