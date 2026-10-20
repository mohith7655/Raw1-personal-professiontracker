import React from 'react';
import { Linking, Platform } from 'react-native';
import { libraryRoute, type LibraryRoute } from './lib/libraryLink';

/** Keep public browsing outside the account gate; retain the chosen item through sign-in. */
export function useLibraryRoute() {
  const [route, setRoute] = React.useState<LibraryRoute | null>(() =>
    Platform.OS === 'web' ? libraryRoute(window.location.href) : null,
  );
  const [pendingItem, setPendingItem] = React.useState<string | undefined>();

  React.useEffect(() => {
    if (Platform.OS === 'web') {
      const changed = () => setRoute(libraryRoute(window.location.href));
      window.addEventListener('popstate', changed);
      return () => window.removeEventListener('popstate', changed);
    }
    let live = true;
    void Linking.getInitialURL().then((url) => {
      if (live) setRoute(libraryRoute(url));
    }).catch(() => {});
    const subscription = Linking.addEventListener('url', ({ url }) => setRoute(libraryRoute(url)));
    return () => { live = false; subscription.remove(); };
  }, []);

  const navigate = (next: LibraryRoute | null) => {
    if (Platform.OS === 'web') {
      window.history.pushState(null, '', next ? `/library${next.itemId ? `/${next.itemId}` : ''}` : '/');
    }
    setRoute(next);
  };

  return {
    route,
    pendingItem,
    browse: () => navigate({}),
    leave: () => navigate(null),
    useItem: (id: string) => { setPendingItem(id); navigate(null); },
    consumed: () => setPendingItem(undefined),
  };
}
