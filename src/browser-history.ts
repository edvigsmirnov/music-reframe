import type { BrowserHistory } from "./state/open-lists.ts";

export const browserHistory: BrowserHistory = {
  get address() {
    return location.href;
  },
  get state() {
    return history.state;
  },
  push: (state, address) => history.pushState(state, "", address),
  replace: (state, address) => history.replaceState(state, "", address),
  back: () => history.back(),
  forward: () => history.forward(),
};
