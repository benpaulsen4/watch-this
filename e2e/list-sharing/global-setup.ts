import { assertE2eServer } from "../series-finale/env/server-guard";

export default function globalSetup(): void {
  assertE2eServer();
}
