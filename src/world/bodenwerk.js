import { malen } from './bodenmaler.js';

// Worker: malt die Bodenkarte der Insel neben dem Spiel her (bodenkarte.js)
onmessage = ({ data }) => {
  const r = malen(data);
  postMessage(r, [r.A.buffer, r.B.buffer]);
};
