import type { PagePart } from '../reader-page.ts';
import { diffView } from '../views/diff.ts';

const nextHop: PagePart = (page) => {
  page.onBoxClick(({ id, pageFunction: { mark } }) => {
    if (page.currentView() !== diffView) return;
    if (mark === undefined || mark === 'neighbour')
      void page.show([id, ...page.data.review.nextHopOf(id)], id);
  });
};

export default nextHop;
