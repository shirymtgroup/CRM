// Leaving the app for another address (the OAuth client's redirect). A module of its own so tests can replace it.
export function leaveTo(address: string): void {
  window.location.assign(address);
}
