import type { PagePart } from '../reader-page.ts';

const hostSelection: PagePart = ({ host, open }) => {
  host?.onMessage(({ id }) => {
    void open(id);
  });
  host?.post({ kind: 'page-ready' });
};

export default hostSelection;
